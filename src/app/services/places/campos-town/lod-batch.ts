import { STRIDE, vertexCache } from './lod-vertices';
import { foliageMaterial } from './lod-foliage';
import * as T from 'three';
import type { ForestAssets } from './forest-assets';

export interface Plant {
  key: string;
  model: number;
  origin: T.Vector3;
  tone: T.Color;
  size: number;
  yaw: number;
  distance: number;
  level: number;
  coverage?: number;
  facing?: number[][];
}

export function treeBatch(assets: ForestAssets, parent: T.Group, models: T.BufferGeometry[][]) {
  const maps = assets.models.slice(0, 3).map(m => m.material.map);
  const material = foliageMaterial(maps);
  const geometry = new T.BufferGeometry();
  const buffer = new T.InterleavedBuffer(new Float32Array(120000 * STRIDE), STRIDE).setUsage(T.DynamicDrawUsage);
  const index = new T.BufferAttribute(new Uint32Array(120000 * 3), 1).setUsage(T.DynamicDrawUsage);
  geometry.setIndex(index);
  for (const [name, n, offset] of [
    ['position', 3, 0], ['normal', 3, 3], ['uv', 2, 6], ['color', 3, 8], ['species', 1, 11], ['coverage', 1, 12]
  ] as const) geometry.setAttribute(name, new T.InterleavedBufferAttribute(buffer, n, offset));
  const mesh = new T.Mesh(geometry, material);
  mesh.frustumCulled = false;
  parent.add(mesh);
  const cached = vertexCache(models);
  return (plants: Plant[]) => {
    let count = 0, cursor = 0;
    const out = buffer.array;
    for (const plant of plants) {
      const { level, coverage, facing } = plant;
      if (level < 0) continue;
      const { layout, vertices } = cached(plant);
      const base = cursor / STRIDE;
      const faces = facing?.[level];
      const ids = faces ?? layout.indices;
      if (cursor + vertices.length > out.length || count + ids.length > index.count)
        throw Error('LOD batch overflow');
      out.set(vertices, cursor);
      cursor += vertices.length;
      if (coverage !== undefined) {
        for (let i = cursor - vertices.length + STRIDE - 1; i < cursor; i += STRIDE) out[i] = coverage;
      }
      if (faces) {
        for (let i = 0; i < faces.length; i++) index.array[count++] = base + layout.remap[faces[i]] - 1;
      } else {
        for (let i = 0; i < ids.length; i++) index.array[count++] = base + ids[i];
      }
    }
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count);
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, cursor);
    buffer.needsUpdate = true;
    index.clearUpdateRanges();
    index.addUpdateRange(0, count);
    index.needsUpdate = true;
  };
}
