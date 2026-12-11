import { measure } from '../services/city/street-measure';
import { RING_CLEARANCE_M } from '../services/city/street-signals';
import { buildStreetStreamTile, streetTileOrigin, type StreetTile } from './organic-street-region';
import { buildStreetTileCity, newStreetTileCityMemo, tileOwnsNode, type StreetTileCity } from './organic-street-tile-city';
import { STREET_HALF_EXTENT_CM, type StreetPointCm } from './organic-street-network';

const SEED = '12345678901234567890123456789012';
const AROUND_VERTEX: readonly (readonly [number, number])[] = [[-4, 1], [-3, 1], [-4, 2], [-3, 2]];
const AROUND_BORDER: readonly (readonly [number, number])[] = [[0, -1], [1, -1], [0, 0], [1, 0]];
const TIMEOUT = 300000;

const bases = new Map<string, StreetTile>();
const memo = newStreetTileCityMemo();

function nets(i: number, j: number): StreetTile {
  const key = `${i},${j}`;
  if (!bases.has(key)) {
    const built = buildStreetStreamTile(SEED, i, j);
    if ('status' in built) throw new Error(`tile ${key}: ${built.reason}`);
    bases.set(key, built);
  }
  return bases.get(key)!;
}

const cities = new Map<string, StreetTileCity>();

function cityOf(i: number, j: number): StreetTileCity {
  const key = `${i},${j}`;
  if (!cities.has(key)) {
    const built = buildStreetTileCity(SEED, i, j, nets, measure, memo);
    if ('status' in built) throw new Error(`city ${key}: ${built.reason}`);
    cities.set(key, built);
  }
  return cities.get(key)!;
}

function touches(key: string, i: number, j: number): boolean {
  const row = /^rw(-?\d+)_(-?\d+)\//.exec(key);
  if (row) return Math.abs(Number(row[1]) - i) <= 1 && Math.abs(Number(row[2]) - j) <= 1;
  const [ci, cj] = key.split(',').map(Number) as [number, number];
  return (ci === i || ci === i - 1) && (cj === j || cj === j - 1);
}

function properCross(a: StreetPointCm, b: StreetPointCm, c: StreetPointCm, d: StreetPointCm): boolean {
  const side = (p: StreetPointCm, q: StreetPointCm, r: StreetPointCm): number => Math.sign((q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x));
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

function ringsCross(a: readonly StreetPointCm[], b: readonly StreetPointCm[]): boolean {
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (properCross(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!)) return true;
  return false;
}

describe('street tile city seams', () => {
  it('drops the same density keys on every tile around a vertex', () => {
    const around = AROUND_VERTEX.map(([i, j]) => cityOf(i, j));
    for (const a of around) for (const b of around) {
      if (a === b) continue;
      for (const key of a.drops) {
        if (touches(key, b.i, b.j)) expect(b.drops).withContext(`${key} dropped by (${a.i},${a.j}) must be dropped by (${b.i},${b.j})`).toContain(key);
      }
    }
  }, TIMEOUT);

  it('keeps one owner per seam edge and the same seam nodes on both sides', () => {
    const [a, b] = [cityOf(-4, 1), cityOf(-3, 1)];
    const nodesA = new Map(a.network.nodes.map(node => [node.id, node] as const));
    const shared = b.network.nodes.filter(node => nodesA.has(node.id));
    expect(shared.length).toBeGreaterThan(0);
    for (const node of shared) expect(nodesA.get(node.id)).withContext(node.id).toEqual(node);
    const sharedIds = new Set(shared.map(node => node.id));
    const touching = [...a.network.edges, ...b.network.edges].filter(edge => sharedIds.has(edge.from) || sharedIds.has(edge.to));
    expect(new Set(touching.map(edge => edge.id)).size).withContext('seam edge owned twice').toBe(touching.length);
    for (const city of [a, b]) {
      const ids = new Set(city.network.nodes.map(node => node.id));
      for (const edge of city.network.edges) expect(ids.has(edge.from) && ids.has(edge.to)).withContext(edge.id).toBeTrue();
    }
  }, TIMEOUT);

  it('lays no lot over a lot of the tile next to it', () => {
    const around = AROUND_VERTEX.map(([i, j]) => cityOf(i, j));
    let compared = 0;
    for (let a = 0; a < around.length; a++) for (let b = a + 1; b < around.length; b++) {
      for (const lotA of around[a]!.parcels.lots) for (const lotB of around[b]!.parcels.lots) {
        compared++;
        if (ringsCross(lotA.outer, lotB.outer)) fail(`lot ${lotA.id} crosses ${lotB.id}`);
      }
    }
    expect(compared).toBeGreaterThan(0);
  }, TIMEOUT);

  it('copies the owner junction into borderJunctions and the owner edges into the seam', () => {
    const around = AROUND_BORDER.map(([i, j]) => cityOf(i, j));
    let junctions = 0, edges = 0, nodes = 0;
    for (const city of around) {
      for (const copy of city.borderJunctions) {
        const owner = around.find(other => other !== city && other.geometry.junctions.some(junction => junction.id === copy.id));
        if (!owner) continue;
        junctions++;
        expect(owner.geometry.junctions.find(junction => junction.id === copy.id)).withContext(`junction ${copy.id} of (${owner.i},${owner.j}) in (${city.i},${city.j})`).toEqual(copy);
      }
      for (const ghost of city.seam.edges) {
        const owner = around.find(other => other !== city && other.network.edges.some(edge => edge.id === ghost.id));
        if (!owner) continue;
        edges++;
        expect(owner.network.edges.find(edge => edge.id === ghost.id)).withContext(`ghost ${ghost.id} in (${city.i},${city.j})`).toEqual(ghost);
      }
      for (const far of city.seam.nodes) {
        const owner = around.find(other => other !== city && other.network.nodes.some(node => node.id === far.id));
        if (!owner) continue;
        nodes++;
        expect(owner.network.nodes.find(node => node.id === far.id)).withContext(`seam node ${far.id} in (${city.i},${city.j})`).toEqual(far);
      }
    }
    expect(junctions).withContext(around.map(c => `(${c.i},${c.j}) border ${c.borderJunctions.map(j => j.id).join('|')} owned ${c.geometry.junctions.length}`).join(' ; ')).toBeGreaterThan(0);
    expect(edges).toBeGreaterThan(0);
    expect(nodes).toBeGreaterThan(0);
  }, TIMEOUT);

  it('keeps each roundabout inside its own tile, a signal clearance away from every seam', () => {
    for (const [i, j] of [...AROUND_BORDER, ...AROUND_VERTEX]) {
      const city = cityOf(i, j);
      const ring = city.network.features.roundabout;
      const origin = streetTileOrigin(i, j);
      const inside = Math.min(STREET_HALF_EXTENT_CM.x - Math.abs(ring.center.x - origin.x), STREET_HALF_EXTENT_CM.z - Math.abs(ring.center.z - origin.z));
      expect(inside / 100).withContext(`ring of (${i},${j})`).toBeGreaterThan(ring.radiusCm / 100 + RING_CLEARANCE_M);
      for (const id of ring.nodeIds) {
        const node = city.network.nodes.find(candidate => candidate.id === id);
        expect(node).withContext(`ring node ${id} in (${i},${j})`).toBeDefined();
        expect(tileOwnsNode(i, j, node!)).withContext(`ring node ${id} owned by (${i},${j})`).toBeTrue();
      }
    }
  }, TIMEOUT);
});
