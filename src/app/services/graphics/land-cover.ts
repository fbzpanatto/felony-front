import { waterSurface } from './water-surface';
import * as THREE from 'three';

let fields: THREE.DataTexture | undefined;

function fieldMap(): THREE.DataTexture {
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
  float strata = texture2D(landFields, vec2((vGround.x + vGround.z) * 0.016, vGround.y * 0.061 + field.g * 0.04)).g;
  vec3 stone = mix(vec3(0.095, 0.084, 0.071), vec3(0.31, 0.27, 0.225), strata);
  vec3 turf = grass * clamp(0.62 + vColor.rgb * 2.5, vec3(0.68), vec3(1.28));
  diffuseColor.rgb *= mix(mix(turf, dirt, earth), stone, cliff) * detail;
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
    waterSurface(shader, bed ? 'if (vDepthToBed <= 0.025) discard; float waterDepth = smoothstep(0.0, 1.45, vDepthToBed);'
      : 'float waterDepth = 1.0;', finish);
  };
}

export function terrainCover(material: THREE.MeshStandardMaterial): void {
  material.onBeforeCompile = shader => {
    shader.uniforms['landFields'] = { value: fieldMap() };
    const varying = 'varying float vEarth; varying float vRock; varying float vUp; varying vec3 vGround;\n';
    shader.vertexShader = 'attribute float rockExposure; attribute float soilExposure;\n' + varying + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vEarth = soilExposure; vRock = rockExposure; vGround = position; vUp = normal.y;');
    shader.fragmentShader = 'uniform sampler2D landFields;\n' + varying + shader.fragmentShader
      .replace('#include <color_fragment>', '#ifdef USE_MAP\n' + meadow + banks + '\n#else\n#include <color_fragment>\n#endif')
      .replace('#include <map_fragment>', '');
  };
}
