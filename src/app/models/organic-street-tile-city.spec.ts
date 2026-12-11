import { measure } from '../services/city/street-measure';
import { buildStreetCity } from './organic-street-city';
import { buildStreetStreamTile, streetTileContract, streetTileOrigin, type StreetTile } from './organic-street-region';
import { STREET_HALF_EXTENT_CM, type StreetPointCm } from './organic-street-network';
import { buildStreetTileCity, newStreetTileCityMemo, type StreetNets, type StreetTileCity, type StreetTileCityMemo } from './organic-street-tile-city';

const WORLD = 'deadbeefdeadbeefdeadbeefdeadbeef';
const TIMEOUT = 120000;

// SHA-1 of JSON.stringify(buildStreetCity(seed, measure)) measured on HEAD 43fba02 in ChromeHeadless; node differs only in parcels yaw (Math.atan2 in organic-street-parcels yawOf).
const CITY_HASHES: Readonly<Record<string, string>> = {
  '00000000000000000000000000000000': 'd1338468a8fc3c05ca73e29eb9be3e00027b2715',
  '12345678901234567890123456789012': 'cd5db52d5981fe0ae34fba0b33fb87022a3de8ae',
  'deadbeefdeadbeefdeadbeefdeadbeef': '0e42e66549747322c9094242fa6fbc00ef15dc95',
};

const bases = new Map<string, StreetTile>();

function base(i: number, j: number): StreetTile {
  const key = `${i},${j}`;
  if (!bases.has(key)) {
    const built = buildStreetStreamTile(WORLD, i, j);
    if ('status' in built) throw new Error(`tile ${key}: ${built.reason}`);
    bases.set(key, built);
  }
  return bases.get(key)!;
}

interface Provider { readonly nets: StreetNets; readonly cache: Map<string, StreetTile>; readonly asked: string[] }

function provider(prefill: readonly (readonly [number, number])[] = []): Provider {
  const cache = new Map<string, StreetTile>();
  const asked: string[] = [];
  const nets: StreetNets = (i, j) => {
    const key = `${i},${j}`;
    if (!cache.has(key)) cache.set(key, structuredClone(base(i, j)));
    asked.push(key);
    return cache.get(key)!;
  };
  for (const [i, j] of prefill) nets(i, j);
  return { nets, cache, asked };
}

function cityOf(i: number, j: number, source: Provider, memo: StreetTileCityMemo): StreetTileCity {
  const built = buildStreetTileCity(WORLD, i, j, source.nets, measure, memo);
  if ('status' in built) throw new Error(`city ${i},${j}: ${built.reason}`);
  return built;
}

function firstDifference(a: unknown, b: unknown, path = ''): string | null {
  if (JSON.stringify(a) === JSON.stringify(b)) return null;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return `${path}: ${JSON.stringify(a)?.slice(0, 60)} vs ${JSON.stringify(b)?.slice(0, 60)}`;
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const found = firstDifference((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key], `${path}/${key}`);
    if (found) return found;
  }
  return null;
}

function expectSame(label: string, a: StreetTileCity, b: StreetTileCity): void {
  expect(firstDifference(a.network.edges, b.network.edges)).withContext(`${label} roads`).toBeNull();
  expect(firstDifference(a.geometry, b.geometry)).withContext(`${label} geometry`).toBeNull();
  expect(firstDifference(a.parcels.lots, b.parcels.lots)).withContext(`${label} lots`).toBeNull();
  expect(firstDifference(a.parcels.placements, b.parcels.placements)).withContext(`${label} placements`).toBeNull();
  expect(firstDifference(a.parcels.colliders, b.parcels.colliders)).withContext(`${label} colliders`).toBeNull();
  expect(firstDifference(a, b)).withContext(label).toBeNull();
}

type Ring = readonly StreetPointCm[];

function boxOf(ring: Ring): { minX: number; maxX: number; minZ: number; maxZ: number } {
  return { minX: Math.min(...ring.map(p => p.x)), maxX: Math.max(...ring.map(p => p.x)), minZ: Math.min(...ring.map(p => p.z)), maxZ: Math.max(...ring.map(p => p.z)) };
}

function inside(p: StreetPointCm, ring: Ring): boolean {
  let hit = false;
  for (let a = 0, b = ring.length - 1; a < ring.length; b = a++) {
    const u = ring[a]!, v = ring[b]!;
    if ((u.z > p.z) !== (v.z > p.z) && p.x < (v.x - u.x) * (p.z - u.z) / (v.z - u.z) + u.x) hit = !hit;
  }
  return hit;
}

function properCross(a: StreetPointCm, b: StreetPointCm, c: StreetPointCm, d: StreetPointCm): boolean {
  const side = (p: StreetPointCm, q: StreetPointCm, r: StreetPointCm): number => Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function overlap(a: Ring, b: Ring): boolean {
  const x = boxOf(a), y = boxOf(b);
  if (x.maxX < y.minX || y.maxX < x.minX || x.maxZ < y.minZ || y.maxZ < x.minZ) return false;
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (properCross(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!)) return true;
  const centre = (ring: Ring): StreetPointCm => ({ x: ring.reduce((s, p) => s + p.x, 0) / ring.length, z: ring.reduce((s, p) => s + p.z, 0) / ring.length });
  return inside(centre(a), b) || inside(centre(b), a);
}

async function sha1(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

describe('street tile city', () => {
  const first = provider();
  const firstMemo = newStreetTileCityMemo();
  const results = new Map<string, StreetTileCity>();
  const once = (key: string, build: () => StreetTileCity): StreetTileCity => {
    if (!results.has(key)) results.set(key, build());
    return results.get(key)!;
  };
  let askedByHome: string[] = [];
  const home = (): StreetTileCity => once('home', () => {
    const built = cityOf(0, 0, first, firstMemo);
    askedByHome = [...first.asked];
    return built;
  });
  const east = (): StreetTileCity => once('east-after-home', () => { home(); return cityOf(1, 0, first, firstMemo); });
  const south = (): StreetTileCity => once('south', () => { home(); return cityOf(0, 1, first, firstMemo); });

  it('only reads the 5x5 bases around its tile', () => {
    home();
    const asked = askedByHome.map(key => key.split(',').map(Number) as [number, number]);
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every(([i, j]) => Math.abs(i) <= 2 && Math.abs(j) <= 2)).toBeTrue();
  }, TIMEOUT);

  it('builds the same tile whatever order or cache state produced its inputs', () => {
    const reversed = [...Array(25).keys()].reverse().map((k): [number, number] => [(k % 5) - 2, Math.floor(k / 5) - 2]);
    const other = provider(reversed);
    const memo = newStreetTileCityMemo();
    cityOf(1, 0, other, memo);
    cityOf(-1, 1, other, memo);
    const after = cityOf(0, 0, other, memo);
    expectSame('(0,0) after (1,0) and (-1,1)', home(), after);
    expect(home().drops).toEqual([]);
    expect(home().geometry.faces.length).toBeGreaterThan(0);
    expect(home().parcels.placements.length).toBeGreaterThan(0);
  }, TIMEOUT);

  it('builds (1,0) alone as it does after (0,0)', () => {
    const alone = cityOf(1, 0, provider(), newStreetTileCityMemo());
    expectSame('(1,0) standalone', alone, east());
  }, TIMEOUT);

  it('rebuilds the same tile after its cache is dropped', () => {
    first.cache.clear();
    firstMemo.corners.clear();
    firstMemo.rows.clear();
    const reloaded = cityOf(0, 0, first, newStreetTileCityMemo());
    expectSame('(0,0) reloaded', home(), reloaded);
  }, TIMEOUT);

  it('shares seams without duplicate ids or overlapping lots', () => {
    const tiles = [home(), east(), south()];
    const owner = new Map<string, string>();
    for (const city of tiles) {
      const ids = [
        ...city.network.edges.map(edge => `edge:${edge.id}`), ...city.geometry.faces.map(face => `face:${face.id}`), ...city.geometry.surfaces.map(surface => `surface:${surface.id}`),
        ...city.geometry.junctions.map(junction => `junction:${junction.id}`), ...city.parcels.lots.map(lot => `lot:${lot.id}`), ...city.parcels.placements.map(placement => `placement:${placement.id}`),
        ...city.parcels.colliders.map(collider => `collider:${collider.id}`),
      ];
      for (const id of ids) {
        expect(owner.get(id)).withContext(`${id} owned by (${city.i},${city.j}) and ${owner.get(id)}`).toBeUndefined();
        owner.set(id, `${city.i},${city.j}`);
      }
    }
    for (let a = 0; a < tiles.length; a++) for (let b = a + 1; b < tiles.length; b++) {
      for (const lotA of tiles[a]!.parcels.lots) for (const lotB of tiles[b]!.parcels.lots) {
        if (overlap(lotA.outer, lotB.outer)) fail(`lot ${lotA.id} overlaps ${lotB.id}`);
      }
    }
  }, TIMEOUT);

  it('holds each seam road exactly once', () => {
    const { x: hx } = STREET_HALF_EXTENT_CM;
    const seam = `n:${streetTileOrigin(0, 0).x + hx}:${streetTileOrigin(0, 0).z + streetTileContract(WORLD, 0, 0).east}`;
    const [a, b] = [home(), east()];
    const touching = [...a.network.edges, ...b.network.edges].filter(edge => edge.from === seam || edge.to === seam);
    expect(touching.length).toBe(2);
    expect(new Set(touching.map(edge => edge.id)).size).toBe(2);
    expect(a.network.nodes.some(node => node.id === seam) && b.network.nodes.some(node => node.id === seam)).toBeTrue();
    const owners = [a, b].map(city => city.network.edges.filter(edge => edge.from === seam || edge.to === seam).length);
    expect(owners.reduce((sum, count) => sum + count, 0)).toBe(2);
  }, TIMEOUT);

  for (const [seed, expected] of Object.entries(CITY_HASHES)) {
    it(`keeps the single-district city of ${seed} byte for byte`, async () => {
      const built = buildStreetCity(seed, measure);
      if ('status' in built) throw new Error(built.reason);
      expect(await sha1(JSON.stringify(built))).toBe(expected);
    }, TIMEOUT);
  }
});
