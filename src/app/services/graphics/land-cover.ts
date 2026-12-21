import { pixelCoat as pixelArt } from './pixel-coat';
import { bindSceneInk } from './anime-light';
import { pixelGround } from './pixel-ground';
import { waterSurface } from './water-surface';
import * as THREE from 'three';

let fields: THREE.DataTexture | undefined;

export function fieldMap(): THREE.DataTexture {
  if (fields) return fields;
  const size = 256;
  const pixels = new Uint8Array(size * size * 4);
  let seed = 39071;
  for (const [channel, period] of [8, 32, 128, 256].entries()) {
    const grid = new Uint8Array(period * period);
    for (let k = 0; k < grid.length; k++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      grid[k] = seed >>> 24;
    }
    const sample = (x: number, y: number) => grid[(y % period) * period + x % period];
    for (let y = 0; y < size; y++) {
      const v = y * period / size, j = Math.floor(v), dy = THREE.MathUtils.smoothstep(v - j, 0, 1);
      for (let x = 0; x < size; x++) {
        const u = x * period / size, i = Math.floor(u), dx = THREE.MathUtils.smoothstep(u - i, 0, 1);
        const top = THREE.MathUtils.lerp(sample(i,j), sample(i+1,j), dx);
        const bottom = THREE.MathUtils.lerp(sample(i,j+1), sample(i+1,j+1), dx);
        pixels[(y * size + x) * 4 + channel] = THREE.MathUtils.lerp(top, bottom, dy);
      }
    }
  }
  fields = new THREE.DataTexture(pixels, size, size);
  fields.wrapS = fields.wrapT = THREE.RepeatWrapping;
  fields.generateMipmaps = true;
  fields.minFilter = THREE.LinearMipmapLinearFilter;
  fields.magFilter = THREE.LinearFilter;
  fields.needsUpdate = true;
  return fields;
}

const meadow = `
  vec4 field = texture2D(landFields, vMapUv * 0.076);
  vec4 tufts = texture2D(landFields, vec2(-vMapUv.y, vMapUv.x) * 0.43);
  float grain = texture2D(map, vMapUv * 1.7).g - 0.25;
  float clump = dot(field, vec4(0.44, 0.31, 0.18, 0.07)) + (tufts.g - 0.5) * 0.28;
  float brush = smoothstep(0.48, 0.76, clump + grain * 0.8);
  float straw = 1.0 - smoothstep(0.22, 0.49, clump + 0.22 * (tufts.b - 0.5));
  vec3 grass = mix(vec3(0.102, 0.159, 0.056), vec3(0.036, 0.087, 0.042), brush);
  grass = mix(grass, vec3(0.225, 0.204, 0.088), straw);
  float detail = clamp(1.0 + grain * 2.3 + 0.48 * (tufts.b - 0.5) + 0.36 * (tufts.a - 0.5), 0.53, 1.57);
`;

const banks = `
  float irregular = (tufts.g - 0.5) * 0.29 + (field.b - 0.5) * 0.18 + grain;
  float grade = 1.0 - vUp;
  float earth = max(smoothstep(0.06, 0.75, vEarth + irregular), smoothstep(0.085, 0.24, grade + irregular * 0.52));
  float cliff = max(vRock, smoothstep(0.22, 0.43, grade + irregular * 0.45));
  vec3 dirt = mix(vec3(0.12, 0.062, 0.035), vec3(0.30, 0.169, 0.087), field.g);
  vec3 turf = grass * clamp(0.62 + vColor.rgb * 2.5, vec3(0.68), vec3(1.28));
  vec2 groundUv = vGround.xz + vGround.y * vec2(0.53, -0.71);
  vec4 fleck = texture2D(landFields, mat2(.078,.052,-.034,.126)*groundUv + .014*tufts.rg);
  float dry = smoothstep(.24,.76,field.g*.42 + field.r*.21 + fleck.r*.37);
  float pastureMix = smoothstep(.27,.76,tufts.r*.53 + fleck.g*.22 + field.b*.25);
  vec3 pasture = mix(turf,vec3(.078,.116,.044),.35) * mix(vec3(.65,.88,.81),vec3(1.36,1.08,.91),dry);
  pasture *= .73 + .42*pastureMix + .25*(fleck.g-.5);

  vec2 rockUv = vec2(dot(vGround,vec3(.061,.019,.043)),dot(vGround,vec3(-.033,.060,.051)));
  vec4 bedding = texture2D(landFields, rockUv + .047*field.gb + .016*tufts.rg);
  float fracture = abs(bedding.g + .16*(fleck.r-.5) - .47);
  float seam = 1. - smoothstep(.0,.06,fracture);
  float mineral = dot(bedding,vec4(.32,.27,.26,.15)) + .19*(fleck.g-.5);
  vec3 granite = mix(vec3(.075,.068,.062),vec3(.26,.235,.21),smoothstep(.13,.85,mineral));
  granite *= 1. - .13*seam;
  float exposed = smoothstep(.08,.86,cliff + .48*(bedding.r-.5) + .25*(fleck.g-.5));
  vec3 soil = mix(dirt,vec3(.134,.088,.054),.46) * (.71+.54*fleck.r);
  #ifdef CAMPOS_BANKS
    float fringe = 4.0*earth*(1.0-earth)*smoothstep(.002,.035,max(vEarth,grade));
    float litter = smoothstep(.26,.72,.53*fleck.g + .47*tufts.g);
    earth = clamp(earth + fringe*(litter-.5)*.65,0.,1.);
    pasture = mix(pasture,vec3(.19,.153,.061),fringe*(.18+.48*dry));
  #endif
  float blades = dot(fleck.ba - .5, vec2(.54,.28));
  vec3 surfaceColor = mix(mix(pasture,soil,earth),granite,exposed) * clamp(.48 + detail*.52 + blades,.54,1.48);
  float reliefHeight = mix(.024*fleck.b+.04*fleck.g, .105*mineral-.012*seam, exposed);
  ${pixelGround}
  diffuseColor.rgb *= surfaceColor;
`;

const terrainNormals = `
  #include <normal_fragment_maps>
  #ifdef USE_MAP
    vec3 dxGround = dFdx(-vViewPosition), dyGround = dFdy(-vViewPosition);
    vec3 groundA = cross(dyGround,normal), groundB = cross(normal,dxGround);
    float denom = dot(dxGround,groundA);
    vec3 grad = (groundA*dFdx(reliefHeight)+groundB*dFdy(reliefHeight))*sign(denom)/max(abs(denom),.00001);
    normal = normalize(normal - clamp(grad,vec3(-.31),vec3(.31))*(1.-smoothstep(30.,135.,vViewPosition.z)));
  #endif
`;

export function cityLandCover(grass: THREE.Material, water?: THREE.Material): void {
  grass.onBeforeCompile = shader => {
    shader.uniforms['landFields'] = { value: fieldMap() };
    shader.fragmentShader = 'uniform sampler2D landFields;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', meadow + 'diffuseColor.rgb *= grass * detail;');
  };
  if (!(water instanceof THREE.MeshStandardMaterial)) return;
  riverFinish(water);
}

const lakes = new Map<string, THREE.MeshStandardMaterial>();

export function inlandWater(finish = '') {
  const cached = lakes.get(finish);
  if (cached) return cached;
  const lake = new THREE.MeshStandardMaterial({ roughness: .23 });
  riverFinish(lake, true, finish);
  lakes.set(finish, lake);
  return lake;
}

export function seaWater() {
  const material = new THREE.MeshStandardMaterial();
  material.defines = { ...material.defines, OPEN_SEA: 1 };
  riverFinish(material);
  return material;
}

function riverFinish(water: THREE.MeshStandardMaterial, bed = false, finish = '') {
  water.map = fieldMap();
  water.color.set(0xffffff);
  water.customProgramCacheKey = () => bed ? 'inland-water' + finish : 'city-river';
  water.onBeforeCompile = shader => {
    shader.uniforms['landFields'] = { value: fieldMap() };
    shader.fragmentShader = 'uniform sampler2D landFields;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', '');
    if (bed) {
      shader.vertexShader = 'attribute float bedDepth; varying float vDepthToBed;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vDepthToBed = bedDepth;');
      shader.fragmentShader = 'varying float vDepthToBed;\n' + shader.fragmentShader;
    }
    waterSurface(shader, bed ? `
      if (vDepthToBed <= .025) discard;
      float waterDepth = pixelWater ? clamp(vDepthToBed / 1.8, 0., 1.) : smoothstep(0., 1.45, vDepthToBed);`
      : 'float waterDepth = 1.0;', finish);
  };
}

export function terrainCover(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = shader => {
    bindSceneInk(shader);
    shader.uniforms['pixelTerrain'] = pixelArt;
    shader.uniforms['landFields'] = { value: fieldMap() };
    const varying = 'varying float vEarth; varying float vRock; varying float vUp; varying vec3 vGround;\n';
    shader.vertexShader = 'attribute float rockExposure; attribute float soilExposure;\n' + varying + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vEarth = soilExposure; vRock = rockExposure; vGround = position; vUp = normal.y;');
    shader.fragmentShader = 'uniform bool pixelTerrain; uniform sampler2D landFields;\n' + varying + shader.fragmentShader
      .replace('#include <color_fragment>', '#ifdef USE_MAP\n' + meadow + banks + '\n#else\n#include <color_fragment>\n#endif')
      .replace('#include <normal_fragment_maps>', terrainNormals)
      .replace('#include <map_fragment>', '');
  };
}
