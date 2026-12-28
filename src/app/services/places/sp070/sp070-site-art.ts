import { Mesh, MeshStandardMaterial, type Material, type Object3D } from 'three';
import { bindSceneInk } from '../../graphics/anime-light';
import { bindSkyReflection, captureSkyShadow } from '../../graphics/anime-reflection';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { bindHorizon } from '../../graphics/coat-horizon';
import { applyRailLights } from '../../graphics/rail-headlights';
import { GLASS, wallSurfaceAlpha } from '../../graphics/wall-surface';

const finishes = new WeakMap<MeshStandardMaterial, MeshStandardMaterial>();

const windows = `
  if (abs(vWallKind - ${wallSurfaceAlpha(GLASS).toFixed(5)}) < .01) {
    vec3 eye = isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition);
    vec3 ray = transformDirectionByInverseViewMatrix(reflect(-eye,normal),viewMatrix);
    float opening = reflectedHorizon(ray,.022).y;
    float edge = 1. - saturate(dot(normal,eye));
    float glint = smoothstep(.982,.999,dot(ray,inkSource.xyz)) * skyVisibility * inkSource.w;
    float cloud = cloudInk(ray,inkSun,inkMoon,inkNight);
    vec3 sky = mix(vec3(.006,.015,.03),vec3(.027,.06,.108),smoothstep(-.04,.25,ray.y));
    sky *= inkFill * (.64 + .36 * opening) * (1. - .88 * inkNight);
    sky += inkKey * opening * (.078 * cloud + .24 * glint);
    painted = painted * .52 + sky * (.82 + .71 * edge * edge);
  }
`;

function siteFinish(base: MeshStandardMaterial, walls: boolean): MeshStandardMaterial {
  const hit = finishes.get(base);
  if (hit) return hit;
  const finish = base.clone();
  finish.defines = { ...base.defines };
  finish.customProgramCacheKey = () => 'sp070-site-' + walls + '-' + base.customProgramCacheKey();
  finish.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile.call(finish, shader, renderer);
    bindSceneInk(shader);
    if (walls) {
      bindSkyReflection(shader);
      bindHorizon(shader);
      captureSkyShadow(shader);
    }
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (inkActive) {
        float band = smoothstep(.31,.68,inkExposure);
        vec3 light = max(outgoingLight - totalEmissiveRadiance,vec3(0.));
        vec3 tone = mix(mix(vec3(.85,.91,1.),inkFill,.36),mix(vec3(1.09,1.04,.96),inkKey,.27),band);
        vec3 painted = light * mix(tone,vec3(.89,.96,1.1),inkNight);
        painted += diffuseColor.rgb * inkFill * .036 * (1. - band);
        ${walls ? windows : ''}
        outgoingLight = painted + totalEmissiveRadiance;
      }
      #include <opaque_fragment>
    `);
    if (!shader.uniforms['beamShape']) applyRailLights(shader);
  };
  finishes.set(base, finish);
  return finish;
}

export function illustrateSite(root: Object3D, solid: Material): void {
  const surfaces: { mesh: Mesh; base: MeshStandardMaterial }[] = [];
  root.traverse(mesh => {
    if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
    if (!mesh.material.transparent) surfaces.push({ mesh, base: mesh.material });
  });
  let active = true;
  const paint = () => {
    for (const { mesh, base } of surfaces) mesh.material = active ? siteFinish(base, base === solid) : base;
  };
  // Painted before the first view, so its shaders are built while the site streams in.
  paint();
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => {
    if (active === view.anime) return;
    active = view.anime;
    paint();
  });
}
