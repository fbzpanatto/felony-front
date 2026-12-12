import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ensureIndexed } from '../../graphics/corner-awning-geometry';

export type Vec = readonly [number, number, number];

export const WALL_T = 0.3;
// Walls meeting at a corner overlap in a WALL_T column; the seam keeps an end cap off the neighbour's outer face (z-fighting).
export const CORNER_SEAM = 0.004;

export const FLOOR_H = 3.2;

const geoCache = new Map<string, THREE.BufferGeometry | null>();

export function cached(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry;
export function cached(key: string, build: () => THREE.BufferGeometry | null): THREE.BufferGeometry | null;
export function cached(key: string, build: () => THREE.BufferGeometry | null): THREE.BufferGeometry | null {
  const hit = geoCache.get(key);
  if (hit !== undefined) return hit;
  const geometry = build();
  const indexed = geometry && ensureIndexed(geometry);
  geoCache.set(key, indexed);
  if (performance.now() > deadline) throw PAUSED;
  return indexed;
}

const PAUSED = new Error('building draw paused');
let deadline = Infinity;

/** Runs a draw again after a yield when first-time geometry builds overrun the slice; built geometry stays cached, so each retry advances. */
export function* pausableDraw<V>(draw: () => V, sliceMs: number): Generator<void, V, void> {
  for (;;) {
    deadline = performance.now() + sliceMs;
    try {
      return draw();
    } catch (error) {
      if (error !== PAUSED) throw error;
    } finally {
      deadline = Infinity;
    }
    yield;
  }
}

export function block(x: number, y: number, z: number, sx: number, sy: number, sz: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
}

export function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = mergeGeometries(parts);
  if (!out) throw new Error('building kit geometry merge failed');
  return out;
}

export class Faces {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];

  poly(points: readonly Vec[], uv?: readonly (readonly [number, number])[]): void {
    let nx = 0, ny = 0, nz = 0;
    points.forEach((a, i) => {
      const b = points[(i + 1) % points.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]);
      ny += (a[2] - b[2]) * (a[0] + b[0]);
      nz += (a[0] - b[0]) * (a[1] + b[1]);
    });
    const len = Math.hypot(nx, ny, nz) || 1;
    const base = this.pos.length / 3;
    for (const [i, p] of points.entries()) {
      this.pos.push(p[0], p[1], p[2]);
      this.nor.push(nx / len, ny / len, nz / len);
      this.uv.push(uv?.[i]?.[0] ?? p[0], uv?.[i]?.[1] ?? p[2]);
    }
    for (let i = 1; i < points.length - 1; i++) this.idx.push(base, base + i, base + i + 1);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return g;
  }
}
