import { branchHeights } from './lod-models';
import type * as T from 'three';
import type { Plant } from './lod-batch';

export const STRIDE = 13;

function compact(geo: T.BufferGeometry) {
  const source = geo.index!.array;
  const remap = new Uint32Array(geo.getAttribute('position').count);
  const ids: number[] = [];
  const indices = new Uint32Array(source.length);
  for (let i = 0; i < source.length; i++) {
    const id = source[i];
    if (!remap[id]) remap[id] = ids.push(id);
    indices[i] = remap[id] - 1;
  }
  return { geo, ids, indices, remap };
}

type Layout = ReturnType<typeof compact>;

function transform(layout: Layout, plant: Plant) {
  const { origin, yaw, tone, size, model } = plant;
  const { geo, ids } = layout;
  const p = geo.getAttribute('position'), n = geo.getAttribute('normal');
  const uv = geo.getAttribute('uv'), color = geo.getAttribute('color');
  const girth = plant.girth ?? 1, width = size * girth;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const crown = plant.level === 0 && model < 2 ? branchHeights[model] : Infinity;
  const out = new Float32Array(ids.length * STRIDE);
  let cursor = 0;
  for (const id of ids) {
    out[cursor++] = origin.x + width * (p.getX(id) * c + p.getZ(id) * s);
    out[cursor++] = origin.y + size * p.getY(id);
    out[cursor++] = origin.z + width * (p.getZ(id) * c - p.getX(id) * s);
    out[cursor++] = n.getX(id) * c + n.getZ(id) * s;
    out[cursor++] = n.getY(id) * girth;
    out[cursor++] = n.getZ(id) * c - n.getX(id) * s;
    out[cursor++] = uv ? uv.getX(id) : 0;
    out[cursor++] = uv ? uv.getY(id) : 0;
    out[cursor++] = tone.r * (color ? color.getX(id) : 1);
    out[cursor++] = tone.g * (color ? color.getY(id) : 1);
    out[cursor++] = tone.b * (color ? color.getZ(id) : 1);
    // Use the upper species codes for near crowns without growing the interleaved buffer.
    out[cursor++] = model + (p.getY(id) >= crown ? 3 : 0);
    out[cursor++] = 1;
  }
  return out;
}

const MAX_VERTEX_BYTES = 8 * 1024 * 1024;

type Entry = Pick<Plant, 'origin' | 'tone' | 'size' | 'girth' | 'yaw'> & {
  layout: Layout;
  vertices: Float32Array;
};

export function vertexCache(models: T.BufferGeometry[][]) {
  const layouts = models.map(levels => levels.map(compact));
  const cache = new Map<string, Entry>();
  let bytes = 0;
  return (plant: Plant) => {
    const { origin, model, level, size, yaw, tone } = plant;
    const layout = layouts[model][level];
    const key = plant.key + '/' + level;
    const hit = cache.get(key);
    if (hit) {
      if (hit.layout === layout && hit.size === size && hit.girth === plant.girth && hit.yaw === yaw &&
          hit.origin.equals(origin) && hit.tone.equals(tone)) return hit;
      bytes -= hit.vertices.byteLength;
      cache.delete(key);
    }
    const vertices = transform(layout, plant);
    const entry = { layout, origin, size, girth: plant.girth, yaw, tone, vertices };
    if (vertices.byteLength > MAX_VERTEX_BYTES) return entry;
    bytes += vertices.byteLength;
    while (bytes > MAX_VERTEX_BYTES) {
      const first = cache.keys().next().value!;
      bytes -= cache.get(first)!.vertices.byteLength;
      cache.delete(first);
    }
    cache.set(key, entry);
    return entry;
  };
}
