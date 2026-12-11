import { BufferAttribute, type BufferGeometry } from 'three';

const compacted = new WeakMap<BufferGeometry, BufferGeometry>();

export function compactBuildingGeometry(source: BufferGeometry): BufferGeometry {
  const cached = compacted.get(source);
  if (cached) return cached;
  const geometry = compact(source);
  compacted.set(source, geometry);
  return geometry;
}

function compact(source: BufferGeometry): BufferGeometry {
  const index = source.getIndex();
  const count = source.getAttribute('position').count;
  if (!index || Object.keys(source.morphAttributes).length) return source;
  const attributes = Object.entries(source.attributes).flatMap(([name, attribute]) =>
    attribute instanceof BufferAttribute && attribute.array instanceof Float32Array && attribute.count === count
      ? [{ name, attribute, bits: new Uint32Array(attribute.array.buffer, attribute.array.byteOffset, attribute.array.length) }]
      : []);
  if (attributes.length !== Object.keys(source.attributes).length) return source;

  const remap = new Int32Array(count).fill(-1);
  const indices = index.array.slice();
  const unique = new Map<string, number>();
  const vertices: number[] = [];
  for (let i = 0; i < indices.length; i++) {
    const vertex = indices[i]!;
    if (remap[vertex]! < 0) {
      let key = '';
      for (const { attribute: { itemSize }, bits } of attributes) {
        const start = vertex * itemSize;
        for (let j = 0; j < itemSize; j++) key += bits[start + j] + '/';
      }
      let next = unique.get(key);
      if (next === undefined) {
        next = vertices.length;
        vertices.push(vertex);
        unique.set(key, next);
      }
      remap[vertex] = next;
    }
    indices[i] = remap[vertex]!;
  }
  if (vertices.length === count) return source;

  // Keep culling and spawn occlusion based on the original geometry bounds.
  if (!source.boundingBox) source.computeBoundingBox();
  if (!source.boundingSphere) source.computeBoundingSphere();
  const result = source.clone();
  result.setIndex(new BufferAttribute(indices, 1));
  for (const { name, attribute, bits } of attributes) {
    const { itemSize } = attribute;
    const values = new Uint32Array(vertices.length * itemSize);
    vertices.forEach((vertex, i) => {
      const start = vertex * itemSize;
      values.set(bits.subarray(start, start + itemSize), i * itemSize);
    });
    const packed = new BufferAttribute(new Float32Array(values.buffer), itemSize, attribute.normalized);
    packed.name = attribute.name;
    packed.setUsage(attribute.usage);
    packed.gpuType = attribute.gpuType;
    result.setAttribute(name, packed);
  }
  return result;
}
