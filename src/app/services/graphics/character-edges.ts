import { BufferAttribute, type BufferGeometry, type TypedArrayConstructor } from 'three';

export type Join = readonly [vertex: number, from: number, to: number, fraction: number];

// A straight edge in bind pose can open after the knee or shoulder bends.
export function splitSkinEdges(geometry: BufferGeometry, joins: readonly Join[]): void {
  if (!geometry.index || geometry.morphAttributes.position?.length) return;
  const indices = Array.from(geometry.index.array);
  const start = geometry.getAttribute('position').count;
  const splits: Join[] = [];
  for (const join of joins) {
    const [, a, b] = join;
    for (let k = 0; k < indices.length; k++) {
      const base = k - k % 3;
      const next = base + (k + 1) % 3;
      const u = indices[k], v = indices[next];
      if (!((u === a && v === b) || (u === b && v === a))) continue;
      const middle = start + splits.length;
      indices[next] = middle;
      indices.push(middle, v, indices[base + (k + 2) % 3]);
      splits.push(join);
      break;
    }
  }
  if (!splits.length) return;
  for (const [name, field] of Object.entries(geometry.attributes)) {
    const ArrayType = field.array.constructor as TypedArrayConstructor;
    const size = field.itemSize;
    const expanded = new BufferAttribute(new ArrayType((start + splits.length) * size), size, field.normalized);
    for (let i = 0; i < start; i++) {
      for (let c = 0; c < size; c++) expanded.setComponent(i, c, field.getComponent(i, c));
    }
    splits.forEach(([vertex, a, b, t], i) => {
      for (let c = 0; c < size; c++) {
        const value = name === 'uv'
          ? field.getComponent(a, c) * (1 - t) + field.getComponent(b, c) * t
          : field.getComponent(vertex, c);
        expanded.setComponent(start + i, c, value);
      }
    });
    geometry.setAttribute(name, expanded);
  }
  geometry.setIndex(indices);
}
