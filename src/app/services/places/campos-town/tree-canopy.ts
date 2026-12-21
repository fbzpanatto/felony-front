import { BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import { shapeAraucaria } from './araucaria-crown';

export const treeAlbedo = `
  vec3 pigment = diffuseColor.rgb;
  float bark = smoothstep(0., .045, pigment.r - pigment.g);
  float value = dot(pigment, vec3(.25, .60, .15));
  vec3 leaf = mix(pigment, vec3(value), .19);
  vec3 wood = vec3(value) * vec3(1.12, .98, .51);
  diffuseColor.rgb = mix(leaf, wood, bark);
`;

export const leafNoise = `
  float leafHash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float leafNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(mix(leafHash(i), leafHash(i + vec3(1, 0, 0)), f.x), mix(leafHash(i + vec3(0, 1, 0)), leafHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(leafHash(i + vec3(0, 0, 1)), leafHash(i + vec3(1, 0, 1)), f.x), mix(leafHash(i + vec3(0, 1, 1)), leafHash(i + 1.), f.x), f.y), f.z);
  }
`;

// The crowns are solid meshes: notch them where they turn edge-on and split the leaves into lit and shaded clumps.
// leafPos is in metres and fixed to the world, so the pattern never swims as the camera moves.
export const leafBreakup = `
  float foliage = 1. - bark;
  float clump = .62 * leafNoise(leafPos * 1.7) + .38 * leafNoise(leafPos * 4.6);
  vec3 toEye = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
  #ifndef LEAF_NORMAL
    #define LEAF_NORMAL vNormal
  #endif
  float rim = 1. - smoothstep(.08, .55, abs(dot(normalize(LEAF_NORMAL), toEye)));
  if (foliage > .5 && clump < (.78 - .29 * camposAnime) * rim) discard;
  float wash = mix(.58, 1.32, smoothstep(.25, .8, clump));
  float daub = .67 + .38 * smoothstep(.34,.41,clump) + .42 * smoothstep(.59,.65,clump);
  diffuseColor.rgb *= mix(1., mix(wash,daub,camposAnime), foliage);
`;

export function prepareCanopy(geometry: BufferGeometry, name: string): void {
  const start = name === 'araucaria' ? .61 : name === 'pinheiro' ? .10 : .34;
  if (name === 'araucaria') shapeAraucaria(geometry);
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const colors = geometry.getAttribute('color') ?? new BufferAttribute(new Float32Array(positions.count * 3).fill(1), 3);
  const normal = new Vector3(), outward = new Vector3();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const leaf = MathUtils.smoothstep(y, start, start + .16) * MathUtils.smoothstep(Math.hypot(x,z), .018, .09);
    if (!leaf) continue;
    const lobe = Math.sin(17*x + 11*y) * Math.cos(15*z - 7*y);
    const spread = 1 + leaf * (.13*lobe + .08*Math.sin(8*x - 6*z));
    positions.setXYZ(i, x*spread, y, z*spread);
    outward.set(x, .21 + .09*lobe, z).normalize();
    normal.fromBufferAttribute(normals, i).lerp(outward, .43*leaf).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
    const light = 1 + leaf * (.20*lobe - .25*(1-y)/(1-start));
    colors.setXYZ(i, colors.getX(i)*light, colors.getY(i)*light, colors.getZ(i)*light);
  }
  geometry.setAttribute('color', colors);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
