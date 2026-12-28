import * as T from 'three';
import { valleyLight } from '../../graphics/drive-sky';
import { placeTones } from '../../graphics/serra-place';
import { animeTreeCards } from '../../places/campos-town/anime-tree-cards';
import type { Tree } from '../../places/campos-town/forest-planting';
import { canopyMap } from '../../places/campos-town/canopy-map';
import { forestHandoff } from '../../places/campos-town/forest-sector';
import { placeRelief } from '../../places/campos-town/place-relief';
import { reliefPaint } from '../../places/campos-town/valley-haze';

export const TILE = 160;
/** Detailed tiles on each side of the one under the car. */
export const REACH = 3;
/** Where the detail ends, in metres from the car. Everything has turned into the painted relief by then. */
export const rim = { value: REACH * TILE };
export const watcher = { value: new T.Vector3() };

const quad = new T.PlaneGeometry();
let cards: T.ShaderMaterial | undefined;

/** Printed crowns past the reach of the living forest. They grow in from the rim, so none of them pops up. */
export function farTrees(trees: readonly Tree[]): T.InstancedMesh | undefined {
  const crowns = trees.filter(tree => tree.model < 3 && !tree.low);
  if (!crowns.length) return;
  cards ??= animeTreeCards({ ...forestHandoff, rim });
  const mesh = cardMesh(crowns, cards);
  mesh.name = 'Serra · Mata distante';
  return mesh;
}

export function cardMesh(crowns: readonly Tree[], material: T.ShaderMaterial): T.InstancedMesh {
  const mesh = new T.InstancedMesh(quad, material, crowns.length), matrix = new T.Matrix4();
  for (const [i, tree] of crowns.entries()) {
    matrix.makeRotationY(tree.yaw).setPosition(tree.base);
    // The card shader reads atlas row, height, girth and coverage from the unused parts of the basis.
    matrix.elements[4] = 3 * tree.model;
    matrix.elements[5] = tree.height;
    matrix.elements[6] = 0;
    matrix.elements[7] = tree.girth ?? 1;
    matrix.elements[11] = 1;
    matrix.elements[13] += tree.height / 2;
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tree.tone);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

const CELL = 20;

/** Stores the slope the horizon mesh has under this tile. The finer ground would paint cliffs that vanish past the rim. */
export function farSlopes(ground: T.BufferGeometry, ix: number, iz: number, heightAt: (x: number, z: number) => number): void {
  const side = TILE / CELL + 1, slopes = new Float32Array(side * side * 2);
  const heights = new Map<number, number>();
  const height = (i: number, j: number) => {
    const key = (j + 1) * (side + 2) + i;
    let y = heights.get(key);
    if (y === undefined) heights.set(key, y = heightAt(ix * TILE + i * CELL, iz * TILE + j * CELL));
    return y;
  };
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const k = 2 * (j * side + i);
    slopes[k] = (height(i + 1, j) - height(i - 1, j)) / (2 * CELL);
    slopes[k + 1] = (height(i, j + 1) - height(i, j - 1)) / (2 * CELL);
  }
  const position = ground.getAttribute('position'), values = new Float32Array(position.count * 2);
  for (let n = 0; n < position.count; n++) {
    const u = (position.getX(n) - ix * TILE) / CELL, v = (position.getZ(n) - iz * TILE) / CELL;
    const i = T.MathUtils.clamp(Math.floor(u), 0, side - 2), j = T.MathUtils.clamp(Math.floor(v), 0, side - 2);
    const k = 2 * (j * side + i);
    for (const axis of [0, 1]) values[2 * n + axis] = T.MathUtils.lerp(
      T.MathUtils.lerp(slopes[k + axis], slopes[k + 2 + axis], u - i),
      T.MathUtils.lerp(slopes[k + 2 * side + axis], slopes[k + 2 * side + 2 + axis], u - i), v - j);
  }
  ground.setAttribute('farSlope', new T.BufferAttribute(values, 2));
}

/** The same ground, turning into the paint of the far relief before the rim. A new tile then arrives in the colour already there. */
export function farGround(near: T.MeshStandardMaterial, relief: T.ShaderMaterial): T.MeshStandardMaterial {
  const material = near.clone();
  material.defines = { ...near.defines };
  material.customProgramCacheKey = () => near.customProgramCacheKey() + ' farGround';
  material.onBeforeCompile = (shader, renderer) => {
    near.onBeforeCompile(shader, renderer);
    Object.assign(shader.uniforms, {
      valleyLight, watcher, canopy: canopyMap, stageRim: rim, stageHorizon: relief.uniforms['horizon'], stageDensity: relief.uniforms['stageDensity'],
    });
    shader.vertexShader = 'uniform vec3 watcher;\nattribute vec2 farSlope;\nvarying vec3 vFar;\nvarying vec2 cloudBank;\n'
      + shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        cloudBank = vec2(0.);
        vFar = vec3(farSlope, distance((modelMatrix * vec4(transformed, 1.)).xz, watcher.xz));
      `);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `
        uniform vec4 valleyLight;
        uniform vec3 stageHorizon;
        uniform float stageRim, stageDensity;
        varying vec3 vFar;
        #define camposAnime 1.
        ${reliefPaint}
        #undef camposAnime
        ${placeRelief.replace(placeTones, '')}
        void main() {
      `)
      .replace('#include <fog_fragment>', `
        #include <fog_fragment>
        float handoff = smoothstep(.36 * stageRim, .9 * stageRim, vFar.z);
        if (handoff > 0.) {
          vec3 slope = normalize(vec3(-vFar.x, 1., -vFar.y));
          vec4 far = vec4(placeWeight > 0. ? placeRelief(landFields, stageHorizon, slope, vGround, vViewPosition.z)
            : reliefPaint(landFields, pixelTerrain, stageHorizon, slope, vGround, vViewPosition.z, stageDensity), 1.);
          #if defined( TONE_MAPPING )
            far.rgb = toneMapping(far.rgb);
          #endif
          gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(far).rgb, handoff);
        }
      `);
  };
  return material;
}
