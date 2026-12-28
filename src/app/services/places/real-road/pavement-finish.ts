import { pixelAsphaltSurface } from '../../graphics/pixel-surface';
import { bindSceneInk } from '../../graphics/anime-light';
import { bindPlace } from '../../graphics/serra-place';
import * as THREE from 'three';
import { LANE_WIDTH, RAIL_OFFSET } from './real-road';
import { serraAsphalt, serraShoulder } from './serra-asphalt';
import { leafLitter } from './leaf-litter';
import { rallyGravel, rallyVerge } from './rally-gravel';

function aggregate(): THREE.DataTexture {
  const size = 256;
  const bytes = new Uint8Array(size * size * 2);
  let state = 7391;
  for (let i = 0; i < bytes.length; i += 2) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    bytes[i] = state >>> 24;
  }
  // Pack seamless wear into green so existing grain samples carry both scales.
  const field = (x: number, y: number, step: number) => {
    const cells = size / step;
    const value = (u: number, v: number) => bytes[2 * ((u % cells) + (v % cells) * size + step * size)];
    const u = Math.floor(x / step), v = Math.floor(y / step);
    const fx = THREE.MathUtils.smoothstep(x % step, 0, step);
    const fy = THREE.MathUtils.smoothstep(y % step, 0, step);
    return THREE.MathUtils.lerp(
      THREE.MathUtils.lerp(value(u,v), value(u+1,v), fx),
      THREE.MathUtils.lerp(value(u,v+1), value(u+1,v+1), fx), fy);
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      bytes[(y * size + x) * 2 + 1] = Math.round(
        0.55 * field(x,y,16) + 0.3 * field(x,y,8) + 0.15 * field(x,y,4));
    }
  }
  const map = new THREE.DataTexture(bytes, size, size, THREE.RGFormat);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

export const aggregateMap = aggregate();

export function dryPavement(fragment: string): string {
  return fragment
    .replace('#include <color_fragment>', '#include <color_fragment>\nfloat asphaltWear = 0.0;')
    .replace('#include <lights_physical_fragment>', `
      vec3 roadView = isOrthographic ? vec3(0., 0., 1.) : normalize(vViewPosition);
      float grazing = 1.0 - smoothstep(0.24, 0.76, dot(normal, roadView));
      roughnessFactor *= 1.0 - 0.22 * grazing * clamp(asphaltWear, 0.0, 1.25);
      #include <lights_physical_fragment>
    `);
}

export const asphaltAge = `
  float weathering = patches.g + 0.38 * grain.g + 0.15 * mottling;
  float faded = smoothstep(0.04, 0.26, weathering);
  float rubber = 1.0 - smoothstep(-0.22, 0.12, weathering);
`;

function highwaySurface(serra: boolean, gravel = false): string {
  return `
  vec2 metres = vPavement.xy;
  vec2 grain = texture2D(aggregateMap, metres / 6.4).rg - 0.5;
  float grit = grain.r;
  vec2 patches = texture2D(aggregateMap, metres / vec2(53.0, 97.0)).rg - 0.5;
  float mottling = patches.r;
  float streak = texture2D(aggregateMap, metres / vec2(32.0, 743.0)).r - 0.5;
  float radius = vPavement.w;
  if (radius > 0.0) {
    ${serra ? 'vec3 roadBase = diffuseColor.rgb;' : ''}
    ${asphaltAge}
    float across = abs(vPavement.z);
    float dust = smoothstep(radius - 0.65, radius, across + 0.22 * mottling);
    float lane = abs(fract(metres.x / laneWidth) - 0.5) * laneWidth;
    float track = 1.0 - smoothstep(0.04, 0.54, abs(lane - 0.78 + 0.12 * streak + 0.16 * patches.g));
    asphaltWear = (0.92 + 0.06 * track + 0.26 * grit + 0.18 * streak) * (1.0 - dust);
    float seam = 1.0 - smoothstep(0.01, 0.065, abs(fract((metres.x + 0.11) / laneWidth + 0.5) - 0.5) * laneWidth);
    diffuseColor.rgb *= 1.0 + 0.72 * grit + 0.23 * mottling + 0.13 * streak
      + 0.28 * faded + 0.29 * weathering
      - track * (0.12 + 0.29 * rubber + 0.17 * streak) - seam * 0.16;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.118, 0.101, 0.081), dust * 0.64);
    ${gravel ? rallyGravel : serra ? serraAsphalt + leafLitter(`radius + ${RAIL_OFFSET.toFixed(2)} - across`) : ''}
  } else if (radius < -0.5 && radius > -1.5) {
    ${serra ? `if (inkActive) { ${gravel ? rallyVerge : serraShoulder + leafLitter(`(1. - vPavement.z) * ${RAIL_OFFSET.toFixed(2)}`)} } else` : ''}
    diffuseColor.rgb *= 0.55 + 0.47 * grit + 0.31 * mottling;
  } else if (radius < -1.5) {
    float rim = smoothstep(0.58, 1.0, abs(vPavement.z));
    float wear = 0.13 + 0.44 * grit + 0.24 * mottling + 0.14 * streak + rim * (0.22 + 0.45 * grit);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06), clamp(wear, 0.0, 0.76));
  }`;
}

export const highwayFinish = highwaySurface(false);
const mountainFinish = highwaySurface(true);
const gravelFinish = highwaySurface(true, true);

export function pavementFinish(base: THREE.MeshStandardMaterial, serra = false, gravel = false): THREE.MeshStandardMaterial {
  const material = base.clone();
  if (serra) material.customProgramCacheKey = () => gravel ? 'rallyGravel' : 'serraAsphalt';
  material.onBeforeCompile = shader => {
    if (serra) bindSceneInk(shader);
    if (serra) bindPlace(shader);
    shader.uniforms['aggregateMap'] = { value: aggregateMap };
    shader.uniforms['laneWidth'] = { value: LANE_WIDTH };
    shader.vertexShader = 'attribute vec4 pavement; varying vec4 vPavement;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPavement = pavement;');
    shader.fragmentShader = 'uniform sampler2D aggregateMap; uniform float laneWidth; varying vec4 vPavement;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (gravel ? gravelFinish : serra ? mountainFinish : highwayFinish));
    if (gravel) {
      shader.vertexShader = 'attribute float relief; varying float vRelief;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vRelief = relief;');
      shader.fragmentShader = 'varying float vRelief;\n' + shader.fragmentShader;
    }
    shader.fragmentShader = dryPavement(shader.fragmentShader);
    pixelAsphaltSurface(shader, 'vPavement.w > 0. ? 1. : 0.');
  };
  return material;
}
