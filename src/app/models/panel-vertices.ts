import { BufferGeometry, Matrix4, Vector3, Vector4 } from 'three';

const cache = new WeakMap<BufferGeometry, PanelVertices>();
const cell = .55;
const key = (x: number, z: number) => x * 1024 + z;

export function smooth(min: number, max: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

export function panelVertices(source: BufferGeometry, local: Matrix4, axle: number): PanelVertices {
  const previous = cache.get(source);
  if (previous && previous.axle === axle && local.elements.every((v, i) => Math.abs(v - previous.local.elements[i]) < 1e-6)) {
    return previous;
  }
  const result = new PanelVertices(source, local, axle);
  cache.set(source, result);
  return result;
}

class PanelVertices {
  readonly coords: Float32Array;
  private readonly cells = new Map<number, number[]>();
  private readonly indices: Uint32Array;
  private readonly seen: Uint8Array;
  count = 0;

  constructor(source: BufferGeometry, readonly local: Matrix4, readonly axle: number) {
    const rest = source.getAttribute('position');
    this.coords = new Float32Array(rest.count * 4);
    this.indices = new Uint32Array(rest.count);
    this.seen = new Uint8Array(rest.count);
    const point = new Vector3();
    for (let i = 0; i < rest.count; i++) {
      point.fromBufferAttribute(rest, i).applyMatrix4(local).toArray(this.coords, i * 4);
      if (point.y > 1.181) continue;
      const arch = 1 - smooth(.25, .65, Math.abs(Math.abs(point.z) - axle));
      this.coords[i * 4 + 3] = 1 - .84 * arch * (1 - smooth(.5, .86, point.y));
      const id = key(Math.floor(point.x / cell), Math.floor(point.z / cell));
      let bucket = this.cells.get(id);
      if (!bucket) this.cells.set(id, bucket = []);
      bucket.push(i);
    }
  }

  // Scratch indices are consumed synchronously before another car can query this mesh.
  affected(before: Vector4, after: Vector4): Uint32Array {
    for (let i = 0; i < this.count; i++) this.seen[this.indices[i]] = 0;
    this.count = 0;
    this.collect(after);
    if (before.w) this.collect(before);
    return this.indices;
  }

  private collect(hit: Vector4): void {
    const r = .54 + hit.w * 1.85;
    const xmax = Math.floor((hit.x + r) / cell), zmax = Math.floor((hit.z + r) / cell);
    for (let x = Math.floor((hit.x - r) / cell); x <= xmax; x++) {
      for (let z = Math.floor((hit.z - r) / cell); z <= zmax; z++) {
        const bucket = this.cells.get(key(x, z));
        if (!bucket) continue;
        for (const i of bucket) {
          if (this.seen[i]) continue;
          const j = 4 * i;
          const dx = this.coords[j] - hit.x, dy = this.coords[j + 1] - hit.y, dz = this.coords[j + 2] - hit.z;
          if (dx * dx + dy * dy + dz * dz >= r * r) continue;
          this.seen[i] = 1;
          this.indices[this.count++] = i;
        }
      }
    }
  }
}
