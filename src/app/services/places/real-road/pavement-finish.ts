import * as THREE from 'three';
import { LANE_WIDTH } from './real-road';

function aggregate(): THREE.DataTexture {
  const size = 256;
  const bytes = new Uint8Array(size * size);
  let state = 7391;
  for (let i = 0; i < bytes.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    bytes[i] = state >>> 24;
  }
  const map = new THREE.DataTexture(bytes, size, size, THREE.RedFormat);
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

export const highwayFinish = `
  vec2 metres = vPavement.xy;
  float grit = texture2D(aggregateMap, metres / 6.4).r - 0.5;
  float mottling = texture2D(aggregateMap, metres / vec2(53.0, 97.0)).r - 0.5;
  float streak = texture2D(aggregateMap, metres / vec2(32.0, 743.0)).r - 0.5;
  float radius = vPavement.w;
  if (radius > 0.0) {
    float across = abs(vPavement.z);
    float dust = smoothstep(radius - 0.65, radius, across + 0.22 * mottling);
    float lane = abs(fract(metres.x / laneWidth) - 0.5) * laneWidth;
    float track = 1.0 - smoothstep(0.04, 0.48, abs(lane - 0.78 + 0.09 * streak));
    asphaltWear = (0.92 + 0.06 * track + 0.26 * grit + 0.18 * streak) * (1.0 - dust);
    float seam = 1.0 - smoothstep(0.01, 0.065, abs(fract((metres.x + 0.11) / laneWidth + 0.5) - 0.5) * laneWidth);
    diffuseColor.rgb *= 1.0 + 0.72 * grit + 0.23 * mottling + 0.13 * streak
      - track * (0.17 + 0.13 * streak) - seam * 0.16;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.118, 0.101, 0.081), dust * 0.64);
  } else if (radius < -0.5 && radius > -1.5) {
    diffuseColor.rgb *= 0.55 + 0.47 * grit + 0.31 * mottling;
  } else if (radius < -1.5) {
    float rim = smoothstep(0.58, 1.0, abs(vPavement.z));
    float wear = 0.13 + 0.44 * grit + 0.24 * mottling + 0.14 * streak + rim * (0.22 + 0.45 * grit);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06), clamp(wear, 0.0, 0.76));
  }`;

export function pavementFinish(base: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const material = base.clone();
  material.onBeforeCompile = shader => {
    shader.uniforms['aggregateMap'] = { value: aggregateMap };
    shader.uniforms['laneWidth'] = { value: LANE_WIDTH };
    shader.vertexShader = 'attribute vec4 pavement; varying vec4 vPavement;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vPavement = pavement;');
    shader.fragmentShader = 'uniform sampler2D aggregateMap; uniform float laneWidth; varying vec4 vPavement;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + highwayFinish);
    shader.fragmentShader = dryPavement(shader.fragmentShader);
  };
  return material;
}
