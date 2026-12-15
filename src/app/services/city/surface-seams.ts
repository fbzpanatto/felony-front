import { pacer } from './street-pacer';

export interface SurfaceBatch {
  readonly vertices: number[];
  readonly normals: number[];
  readonly uv: number[];
  readonly indices: number[];
}

interface Position { x: number; y: number; z: number }
interface ColoredBatch {
  readonly vertices: number[];
  readonly indices: number[];
  readonly colors: number[];
  readonly uv?: number[];
}

const EPS = 1e-8;

// Split T-junctions before Float32 rounding bends one side of a shared edge.
export function* joinSurfaceEdges(batches: readonly SurfaceBatch[]): Generator<void, void> {
  const points: Position[] = [];
  for (const { vertices: v } of batches) {
    for (let i = 0; i < v.length; i += 3) points.push({ x: v[i], y: v[i + 1], z: v[i + 2] });
  }
  yield* splitSurfaceEdges(batches, points);
}

export function* splitSurfaceEdges(batches: readonly (SurfaceBatch | ColoredBatch)[], points: Position[]): Generator<void, void> {
  points.sort((a, b) => a.x - b.x);
  yield;
  const due = pacer();

  for (const batch of batches) {
    const { vertices: v, indices } = batch;
    for (let i = 0; i < indices.length; i += 3) {
      if (i % 96 === 0 && due()) yield;
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j], b = indices[i + (j + 1) % 3];
        const x = v[a * 3], z = v[a * 3 + 2], bx = v[b * 3], bz = v[b * 3 + 2];
        const dx = bx - x, dz = bz - z;
        if (Math.abs(dx) < EPS || Math.abs(dz) < EPS) continue;
        const min = Math.min(x, bx), max = Math.max(x, bx);
        let lo = 0, hi = points.length;
        while (lo < hi) {
          const mid = (lo + hi) >>> 1;
          if (points[mid].x <= min + EPS) lo = mid + 1;
          else hi = mid;
        }
        let split: typeof points[number] | undefined;
        for (let k = lo; k < points.length && points[k].x < max - EPS; k++) {
          const p = points[k];
          if (p.z <= Math.min(z, bz) + EPS || p.z >= Math.max(z, bz) - EPS) continue;
          if (Math.abs((p.x - x) * dz - (p.z - z) * dx) > EPS * Math.abs(dx)) continue;
          if (Math.abs(v[a * 3 + 1] + (p.x - x) / dx * (v[b * 3 + 1] - v[a * 3 + 1]) - p.y) > EPS) continue;
          split = p;
          break;
        }
        if (!split) continue;
        const t = (split.x - x) / dx, c = indices[i + (j + 2) % 3];
        const m = v.length / 3;
        const lerp = (attr: number[], stride: number, k: number) => attr[a * stride + k] + t * (attr[b * stride + k] - attr[a * stride + k]);
        v.push(split.x, lerp(v, 3, 1), split.z);
        if ('colors' in batch) {
          const { colors } = batch;
          colors.push(colors[3 * a], colors[3 * a + 1], colors[3 * a + 2]);
        } else {
          const { normals } = batch;
          normals.push(normals[3 * a], normals[3 * a + 1], normals[3 * a + 2]);
        }
        const uv = batch.uv;
        if (uv) uv.push(lerp(uv, 2, 0), lerp(uv, 2, 1));
        indices[i + (j + 1) % 3] = m;
        indices.push(m, b, c);
        i -= 3;
        break;
      }
    }
  }
}
