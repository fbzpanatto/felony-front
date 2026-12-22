import * as THREE from 'three';
import { SUPERBIKE_RACE_PAINTS } from '../../../../models/vehicle-paints';

const materials = new WeakMap<THREE.MeshStandardMaterial, Map<number, THREE.MeshStandardMaterial>>();

let raceAtlas: Promise<THREE.Texture> | undefined;

export function loadRaceAtlas(): Promise<THREE.Texture> {
  return raceAtlas ??= new THREE.TextureLoader().loadAsync('assets/cars/superbike/racing.png').then(atlas => {
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.flipY = false;
    return atlas;
  });
}

// Project in the original GLB space so steering and lean cannot move the artwork.
const racePaint = `
vec4 base = texture2D(map, vMapUv);
vec3 p = racePosition;
vec2 panel = vec2(256.0 + 560.0 * p.z, 320.0 - 540.0 * p.y);
vec2 uv = (raceOffset.xy + clamp(panel, vec2(8.0), vec2(504.0, 328.0))) / 1024.0;
vec3 paint = texture2D(raceAtlas, uv).rgb;

bool nose = p.z > 0.32 && p.y > 0.36;
bool tail = p.z < -0.2;
float facing = -sign(p.x);
vec2 badge = nose ? vec2(p.x, 0.412 - p.y) / vec2(0.104, 0.064)
    : tail ? vec2(facing * (p.z + 0.320), 0.475 - p.y) / vec2(0.087, 0.047)
    : vec2(facing * (p.z - 0.058), 0.302 - p.y) / vec2(0.145, 0.098);
vec2 decalUv = (raceOffset.zw + badge * vec2(144.0, 128.0)) / 1024.0;
vec2 dx = dFdx(decalUv), dy = dFdy(decalUv);
if (all(lessThan(abs(badge), vec2(0.5)))) {
  vec4 decal = textureGrad(raceAtlas, decalUv, dx, dy);
  paint = mix(paint, decal.rgb, decal.a);
}
diffuseColor.rgb *= min(base.rgb + paint * (base.a * paintScale), vec3(1.0));`;

export function raceMaterial(src: THREE.MeshStandardMaterial, atlas: THREE.Texture, base: number, hex: number): THREE.MeshStandardMaterial | null {
  const i = SUPERBIKE_RACE_PAINTS.findIndex(color => color === hex);
  if (i < 0) return null;
  let cache = materials.get(src);
  if (!cache) {
    cache = new Map();
    materials.set(src, cache);
  }
  const cached = cache.get(hex);
  if (cached) return cached;

  const ref = new THREE.Color(base);
  const mat = src.clone();
  const offset = new THREE.Vector4(i % 2 * 512, Math.floor(i / 2) * 336, 600 + i % 3 * 168, 760 + Math.floor(i / 3) * 168);
  mat.onBeforeCompile = shader => {
    shader.uniforms['raceAtlas'] = { value: atlas };
    shader.uniforms['raceOffset'] = { value: offset };
    shader.uniforms['paintScale'] = { value: 3 / (ref.r + ref.g + ref.b) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 racePosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nracePosition = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 racePosition;
        uniform sampler2D raceAtlas;
        uniform vec4 raceOffset;
        uniform float paintScale;`)
      .replace('#include <map_fragment>', racePaint);
  };
  mat.customProgramCacheKey = () => 'superbikeRace';
  cache.set(hex, mat);
  return mat;
}
