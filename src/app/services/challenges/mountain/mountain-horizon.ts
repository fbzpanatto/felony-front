import { MathUtils } from 'three';
import { groundHeight, mountainOrigin } from './campos-data';
import type { DriftTrack } from './mountain-tracks';

type Grid = { x: number; y: number; step: number; cols: number; rows: number; heights: number[] };

const LEVELS = [{ name: 'far', blend: 200 }, { name: 'horizon', blend: 1500 }] as const;
const horizons: Partial<Record<DriftTrack, (Grid | undefined)[]>> = {};

// The coarse levels only paint the view; a missing pack keeps the clamped inner terrain.
export function loadHorizon(track: DriftTrack): Promise<void> {
  if (horizons[track]) return Promise.resolve();
  return Promise.all(LEVELS.map(level => fetch(`/assets/places/${track}/v1/${level.name}.json`)
    .then(response => response.ok ? response.json() as Promise<Grid> : undefined)
    .catch(() => undefined))).then(grids => { horizons[track] = grids; });
}

export function horizonHeight(track: DriftTrack, anchor: number[], detail: Grid, near: (x: number, z: number) => number) {
  return (x: number, z: number): number => {
    let height = near(x, z), inner = detail;
    const east = anchor[0] + x - mountainOrigin.x, north = anchor[1] - (z - mountainOrigin.z);
    LEVELS.forEach((level, i) => {
      const grid = horizons[track]?.[i];
      if (!grid) return;
      const inside = Math.min(east - inner.x, inner.x + (inner.cols - 1) * inner.step - east,
        north - inner.y, inner.y + (inner.rows - 1) * inner.step - north);
      inner = grid;
      const weight = MathUtils.smoothstep(level.blend - inside, 0, level.blend);
      if (weight) height = MathUtils.lerp(height, groundHeight(x, z, anchor, grid), weight);
    });
    return height;
  };
}
