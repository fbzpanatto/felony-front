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
  girth?: number;
  yaw: number;
  distance: number;
  level: number;
  illustrated?: boolean;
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
  const previous: { vertices: Float32Array; start: number; coverage?: number; indices?: Uint32Array; offset: number }[] = [];
  return (plants: Plant[], reuse = false) => {
    let count = 0, cursor = 0;
    const out = buffer.array;
    let slot = 0;
    let vertexStart = out.length, vertexEnd = 0;
    let indexStart = index.count, indexEnd = 0;
    for (const plant of plants) {
      const { level, coverage, facing } = plant;
      if (level < 0) continue;
      const { layout, vertices } = cached(plant);
      const base = cursor / STRIDE;
      const faces = facing?.[level];
      const ids = faces ?? layout.indices;
      if (cursor + vertices.length > out.length || count + ids.length > index.count)
        throw Error('LOD batch overflow');
      const old = previous[slot];
      const samePosition = reuse && old?.start === cursor;
      if (!samePosition || old.vertices !== vertices || old.coverage !== coverage) {
        out.set(vertices, cursor);
        vertexStart = Math.min(vertexStart, cursor);
        vertexEnd = cursor + vertices.length;
        if (coverage !== undefined) {
          for (let i = cursor + STRIDE - 1; i < vertexEnd; i += STRIDE) out[i] = coverage;
        }
      }
      const unchanged = samePosition && !faces && old.offset === count && old.indices === layout.indices;
      if (reuse) {
        const entry = previous[slot++] ??= { vertices, start: cursor, offset: count };
        entry.vertices = vertices;
        entry.start = cursor;
        entry.coverage = coverage;
        entry.indices = faces ? undefined : layout.indices;
        entry.offset = count;
      }
      cursor += vertices.length;
      if (unchanged) {
        count += ids.length;
        continue;
      }
      indexStart = Math.min(indexStart, count);
      indexEnd = count + ids.length;
      if (faces) {
        for (let i = 0; i < faces.length; i++) index.array[count++] = base + layout.remap[faces[i]] - 1;
      } else {
        for (let i = 0; i < ids.length; i++) index.array[count++] = base + ids[i];
      }
    }
    mesh.visible = count > 0;
    geometry.setDrawRange(0, count);
    previous.length = slot;
    upload(buffer, vertexStart, vertexEnd);
    upload(index, indexStart, indexEnd);
  };
}

function upload(buffer: T.InterleavedBuffer | T.BufferAttribute, start: number, end: number) {
  if (end <= start) return;
  // A culled draw can still have a pending upload from the previous frame.
  for (const range of buffer.updateRanges) {
    start = Math.min(start, range.start);
    end = Math.max(end, range.start + range.count);
  }
  buffer.clearUpdateRanges();
  buffer.addUpdateRange(start, end - start);
  buffer.needsUpdate = true;
}
