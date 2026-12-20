import { MathUtils } from 'three';

const PACK_URL = '/assets/places/sp070/v3/';
const TILE_W = 480;
const TILE_D = 360;
const EDGE_BLEND_M = 60;

export type Sp070Carriageway = 'e' | 'w';

export interface Sp070Section {
  readonly fromIndex: number;
  readonly lanes: number;
  readonly travelLanes: number;
  readonly structure: string;
  readonly maxspeed: number;
  readonly taperMetersPerLane?: number;
}

export type Sp070KmMark = readonly [meters: number, km: number, quality?: string];

export interface Sp070Poi {
  readonly c: Sp070Carriageway;
  readonly kind: 'toll' | 'fuel';
  readonly plaza?: 'cacapava-e' | 'cacapava-w';
  readonly osm: number;
  readonly stationM: number;
  readonly chainKm: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

interface ManifestAxis {
  readonly count: number;
  readonly lengthM: number;
  readonly stepM: number;
  readonly sections: readonly Sp070Section[];
}

interface Manifest {
  readonly townLoopCm?: readonly number[][];
  readonly axes: Record<Sp070Carriageway, ManifestAxis>;
  readonly kmMarks: Record<Sp070Carriageway, readonly Sp070KmMark[]>;
  readonly pois: readonly Sp070Poi[];
  readonly terrain: { readonly cols: number; readonly rows: number; readonly stepM: number };
  readonly transform: { readonly altitudeOffsetM: number };
  readonly tiles: readonly { readonly i: number; readonly j: number }[];
}

interface TileFile {
  readonly axes: readonly { readonly c: Sp070Carriageway; readonly k0: number; readonly p: readonly number[] }[];
  readonly h: readonly number[];
  readonly minX: number;
  readonly minZ: number;
}

interface PackTile {
  readonly minX: number;
  readonly minZ: number;
  readonly h: readonly number[];
  readonly edges: readonly (readonly [number, number, number, number])[];
}

export interface Sp070Axis extends ManifestAxis {
  /** x, y, z in metres per index. */
  readonly points: Float64Array;
  readonly stations?: readonly number[];
  readonly kmMarks: readonly Sp070KmMark[];
}

export interface Sp070Pack {
  readonly townLoopCm?: readonly number[][];
  readonly axes: Record<Sp070Carriageway, Sp070Axis>;
  readonly altitudeOffsetM: number;
  readonly pois: readonly Sp070Poi[];
  hasTile(i: number, j: number): boolean;
  heightAt(x: number, z: number): number;
}

const tileKey = (i: number, j: number): number => i * 4096 + j;

async function fetchJson<T>(base: string, name: string): Promise<T> {
  const response = await fetch(base + name);
  if (!response.ok) throw new Error(`SP-070 pack: ${name} answered ${response.status}`);
  return await response.json() as T;
}

function fillAxes(manifest: Manifest, files: readonly TileFile[]): Record<Sp070Carriageway, Sp070Axis> {
  const build = (c: Sp070Carriageway): Sp070Axis => {
    const axis = manifest.axes[c];
    const points = new Float64Array(axis.count * 3);
    const filled = new Uint8Array(axis.count);
    for (const file of files) for (const piece of file.axes) {
      if (piece.c !== c) continue;
      for (let n = 0; n < piece.p.length / 3; n++) {
        const index = piece.k0 + n;
        for (let k = 0; k < 3; k++) points[index * 3 + k] = piece.p[n * 3 + k]! / 100;
        filled[index] = 1;
      }
    }
    if (filled.some(flag => !flag)) throw new Error(`SP-070 pack: axis ${c} has unfilled indices`);
    return { ...axis, points, kmMarks: manifest.kmMarks[c] };
  };
  return { e: build('e'), w: build('w') };
}

function indexTiles(manifest: Manifest, files: readonly TileFile[]): Map<number, PackTile> {
  const packed = new Set(manifest.tiles.map(({ i, j }) => tileKey(i, j)));
  const tiles = new Map<number, PackTile>();
  manifest.tiles.forEach(({ i, j }, k) => {
    const file = files[k]!;
    const edges: (readonly [number, number, number, number])[] = [];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if ((!di && !dj) || packed.has(tileKey(i + di, j + dj))) continue;
      edges.push([(i + di) * TILE_W - TILE_W / 2, (i + di) * TILE_W + TILE_W / 2, (j + dj) * TILE_D - TILE_D / 2, (j + dj) * TILE_D + TILE_D / 2]);
    }
    tiles.set(tileKey(i, j), { minX: file.minX, minZ: file.minZ, h: file.h, edges });
  });
  return tiles;
}

function makeHeightAt(manifest: Manifest, tiles: Map<number, PackTile>): (x: number, z: number) => number {
  const { cols, rows, stepM } = manifest.terrain;
  return (x, z) => {
    const tile = tiles.get(tileKey(Math.floor((x + TILE_W / 2) / TILE_W), Math.floor((z + TILE_D / 2) / TILE_D)));
    if (!tile) return 0;
    const u = MathUtils.clamp((x - tile.minX) / stepM, 0, cols - 1), v = MathUtils.clamp((z - tile.minZ) / stepM, 0, rows - 1);
    const c = Math.min(cols - 2, Math.floor(u)), r = Math.min(rows - 2, Math.floor(v)), fx = u - c, fz = v - r;
    const k = r * cols + c, h = tile.h;
    const y = (h[k]! * (1 - fx) * (1 - fz) + h[k + 1]! * fx * (1 - fz) + h[k + cols]! * (1 - fx) * fz + h[k + cols + 1]! * fx * fz) / 10;
    let edge = Infinity;
    for (const [minX, maxX, minZ, maxZ] of tile.edges) {
      edge = Math.min(edge, Math.hypot(Math.max(0, minX - x, x - maxX), Math.max(0, minZ - z, z - maxZ)));
    }
    return edge >= EDGE_BLEND_M ? y : y * MathUtils.smoothstep(edge, 0, EDGE_BLEND_M);
  };
}

export async function loadSp070(base = PACK_URL): Promise<Sp070Pack> {
  const manifest = await fetchJson<Manifest>(base, 'manifest.json');
  const files = await Promise.all(manifest.tiles.map(({ i, j }) => fetchJson<TileFile>(base, `t_${i}_${j}.json`)));
  const tiles = indexTiles(manifest, files);
  return {
    townLoopCm: manifest.townLoopCm,
    axes: fillAxes(manifest, files),
    altitudeOffsetM: manifest.transform.altitudeOffsetM,
    pois: manifest.pois,
    hasTile: (i, j) => tiles.has(tileKey(i, j)),
    heightAt: makeHeightAt(manifest, tiles),
  };
}
