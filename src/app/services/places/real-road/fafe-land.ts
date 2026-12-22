import * as T from 'three';
import { mountainOrigin } from '../../challenges/mountain/campos-data';
import { clearingMaterial } from './serra-clearing';
import { onChunkView } from '../../graphics/chunk-view-cull';

interface Land {
  cols: number;
  rows: number;
  step: number;
  west: number;
  south: number;
  woods: string;
  walls: [number, number][][];
  stone: [number, number][];
}

let land: Land;
let trees: Uint8Array;
let pending: Promise<void> | undefined;
const cover = new T.DataTexture(new Uint8Array(1), 1, 1, T.RedFormat);
const bounds = new T.Vector4(0, 0, 1, 1);

export function loadFafeLand() {
  return pending ??= fetch('/assets/places/fafe/v1/land.json').then(response => {
    if (!response.ok) throw new Error('Fafe land HTTP ' + response.status);
    return response.json() as Promise<Land>;
  }).then(data => {
    land = data;
    const { cols, rows, step, west, south } = land;
    const packed = atob(land.woods);
    trees = new Uint8Array(cols * rows);
    for (let i = 0; i < trees.length; i++) trees[i] = packed.charCodeAt(i >> 3) & (128 >> (i % 8)) ? 255 : 0;
    bounds.set(west - step / 2, -south + step / 2, cols * step, -rows * step);
    cover.image = { data: trees, width: cols, height: rows };
    cover.minFilter = cover.magFilter = T.LinearFilter;
    cover.needsUpdate = true;
  }).catch(error => {
    pending = undefined;
    throw error;
  });
}

export function woodland(x: number, z: number): boolean {
  const i = Math.floor((x - mountainOrigin.x - bounds.x) / bounds.z * land.cols);
  const j = Math.floor((z - mountainOrigin.z - bounds.y) / bounds.w * land.rows);
  return i >= 0 && j >= 0 && i < land.cols && j < land.rows && trees[j * land.cols + i] > 0;
}

export function mappedStone() { return land; }

const meadows = new WeakMap<T.MeshStandardMaterial, T.MeshStandardMaterial>();

export function roadside(color: T.Color, _x: number, _z: number, clearance: number) {
  color.r = T.MathUtils.clamp((clearance - .6) / 4.2, 0, 1);
}

function tintMeadow(original: T.MeshStandardMaterial) {
  const cached = meadows.get(original);
  if (cached) return cached;
  const shared = clearingMaterial(original, false, mountainOrigin);
  const material = shared.clone();
  material.defines = { ...shared.defines };
  material.customProgramCacheKey = () => 'fafeMeadow';
  material.onBeforeCompile = (shader, renderer) => {
    shared.onBeforeCompile(shader,renderer);
    shader.uniforms['fafeCover'] = { value: cover };
    shader.uniforms['fafeBounds'] = { value: bounds };
    shader.fragmentShader = 'uniform sampler2D fafeCover; uniform vec4 fafeBounds;\n' + shader.fragmentShader
      .replace('diffuseColor.rgb *= surfaceColor;', `
        vec2 site = (vGround.xz - fafeBounds.xy) / fafeBounds.zw;
        float openSlope = 1. - texture2D(fafeCover,site + .00046 * (tufts.rg - .5)).r;
        float scrub = smoothstep(.33,.73,.54*field.r+.46*strokes.g+.18*wild) * openSlope;
        vec3 heath = surfaceColor * vec3(1.37,.97,.86) + vec3(.039,.024,.012);
        vec3 loam = mix(vec3(.16,.094,.05),vec3(.4,.246,.113),smoothstep(.35,.61,crease));
        surfaceColor = mix(surfaceColor,mix(heath,loam,.43*scrub),openSlope);
        float verge = 1. - smoothstep(.14,.8,vColor.r + .14*wild + .07*irregular);
        surfaceColor = mix(surfaceColor,mix(loam,vec3(.17,.22,.052),.72),verge * (.67 + .24 * wild));
        diffuseColor.rgb *= surfaceColor;
      `);
  };
  meadows.set(original,material);
  return material;
}

export function fafeMeadow(root: T.Group, ground: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>) {
  const original = ground.material;
  onChunkView(root, (_, __, ___, ____, _____, ______, view) => {
    ground.material = view.anime ? tintMeadow(original) : original;
  });
}
