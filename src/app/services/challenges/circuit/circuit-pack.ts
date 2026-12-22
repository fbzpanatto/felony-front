import { Ground } from '../tyre-grip';
export { Ground } from '../tyre-grip';

// Interlagos pack from tools/places/interlagos/build.py. Local metres: x east, z south, y up from the finish line.
export type Span = { from: number; to: number; width: number };
export type Corner = { name: string; number: string | null; from: number; to: number };
export type Grid = { x: number; z: number; cell: number; cols: number; rows: number; dm: number[] };
export type Footprint = { osm?: number; height: number; y: number; ring: [number, number][] };
export type SurveyPoint = [x: number, z: number, y: number, height: number];
export interface SceneryPack {
  footbridge: [number, number][];
  trees: SurveyPoint[];
  buildings: (Footprint & { kind: 'stand' | 'block'; source?: 'lidar' })[];
  city: { blocks: SurveyPoint[]; trees: SurveyPoint[]; towers: [...SurveyPoint, osm: number][]; relief: Grid };
}

export interface TrackPack {
  length: number;
  step: number;
  finish: number;
  start: number;
  altitude: number;
  centre: [number, number][];
  y: number[];
  left: number[];
  right: number[];
  camber: number[];
  kerbs: { left: Span[]; right: Span[] };
  walls: { left: (number | null)[]; right: (number | null)[]; leftTop: number[]; rightTop: number[] };
  corners: Corner[];
  pit: { centre: [number, number][]; y: number[]; left: number[]; right: number[]; camber: number[]; entry: number; exit: number };
  stands: (Footprint & { osm: number })[];
}

export interface SurfacePack { x: number; z: number; cell: number; cols: number; rows: number; runs: number[] }

export interface CircuitPack {
  track: TrackPack;
  scenery: SceneryPack;
  terrain: { venue: Grid; area: Grid };
  surface: SurfacePack & { classes: Uint8Array };
}

const ROOT = '/assets/places/interlagos/v1/';
let installed: CircuitPack | undefined;
let pending: Promise<CircuitPack> | undefined;

export function decodeRuns(runs: readonly number[], size: number): Uint8Array {
  const out = new Uint8Array(size);
  let at = 0;
  for (let i = 0; i < runs.length; i += 2) {
    out.fill(runs[i], at, at + runs[i + 1]);
    at += runs[i + 1];
  }
  if (at !== size) throw new Error(`surface runs cover ${at} of ${size} cells`);
  return out;
}

async function json<T>(name: string): Promise<T> {
  const response = await fetch(ROOT + name);
  if (!response.ok) throw new Error(name + ' HTTP ' + response.status);
  return response.json() as Promise<T>;
}

export function loadCircuit(): Promise<CircuitPack> {
  if (installed) return Promise.resolve(installed);
  return pending ??= Promise.all([
    json<TrackPack>('track.json'), json<CircuitPack['terrain']>('terrain.json'),
    json<SurfacePack>('surface.json'), json<SceneryPack>('scenery.json'),
  ])
    .then(([track, terrain, surface, scenery]) => installed = {
      track, terrain, scenery, surface: { ...surface, classes: decodeRuns(surface.runs, surface.cols * surface.rows) },
    })
    .finally(() => pending = undefined);
}

export function circuitPack(): CircuitPack {
  if (!installed) throw new Error('Interlagos pack not loaded');
  return installed;
}

export function gridHeight(grid: Grid, x: number, z: number): number | null {
  const u = (x - grid.x) / grid.cell - .5, v = (z - grid.z) / grid.cell - .5;
  if (u < 0 || v < 0 || u > grid.cols - 1 || v > grid.rows - 1) return null;
  const i = Math.min(grid.cols - 2, Math.floor(u)), j = Math.min(grid.rows - 2, Math.floor(v));
  const fx = u - i, fz = v - j, k = j * grid.cols + i, h = grid.dm;
  const a = h[k] + fx * (h[k + 1] - h[k]);
  const b = h[k + grid.cols] + fx * (h[k + grid.cols + 1] - h[k + grid.cols]);
  return (a + fz * (b - a)) / 10;
}

/** Bare-earth LiDAR height: the 2 m venue grid, then the 8 m surroundings, then the nearest edge. */
export function terrainHeight(pack: CircuitPack, x: number, z: number): number {
  const { venue, area } = pack.terrain;
  return gridHeight(venue, x, z) ?? gridHeight(area, x, z)
    ?? gridHeight(area, Math.max(area.x + area.cell, Math.min(area.x + (area.cols - 1) * area.cell, x)),
      Math.max(area.z + area.cell, Math.min(area.z + (area.rows - 1) * area.cell, z)))!;
}

export function surfaceAt(pack: CircuitPack, x: number, z: number): Ground {
  const s = pack.surface;
  const i = Math.floor((x - s.x) / s.cell), j = Math.floor((z - s.z) / s.cell);
  return i < 0 || j < 0 || i >= s.cols || j >= s.rows ? Ground.None : s.classes[j * s.cols + i] as Ground;
}
