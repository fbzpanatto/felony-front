import { densifyStreetRegion, streetDensityCulprits, type StreetDensity } from './organic-street-density';
import { streetLandUse, type StreetLandUseAt } from './organic-street-landuse';
import { generateStreetNetwork, validateStreetNetwork, type StreetNetwork, type StreetNode } from './organic-street-network';
import { buildStreetTile, mergeStreetTiles, portalsHonour, STREET_REGION_RADIUS, streetRegionCells, streetTileContract, streetTileSeed, type StreetTile } from './organic-street-region';
import { rowStreets, TRUNK_T_BUDGET } from './organic-street-rows';

const WORLD = 'deadbeefdeadbeefdeadbeefdeadbeef';

function otherAttempt(i: number, j: number): StreetTile {
  const contract = streetTileContract(WORLD, i, j);
  for (let attempt = 1; attempt < 40; attempt++) {
    const seed = streetTileSeed(WORLD, i, j, attempt);
    const generated = generateStreetNetwork(seed, contract);
    if (generated.status === 'ok' && !validateStreetNetwork(generated.network).length && portalsHonour(generated.network, contract)) {
      return { i, j, seed, contract, network: generated.network };
    }
  }
  throw new Error(`no other attempt for tile ${i},${j}`);
}

const rowEdges = (network: StreetNetwork, prefix = 'rw'): StreetNetwork['edges'] => network.edges.filter(edge => edge.id.startsWith(prefix));

function planned(tiles: readonly StreetTile[], skip: ReadonlySet<string> | 'all' = new Set()): StreetDensity {
  const merged = mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS);
  return rowStreets(WORLD, densifyStreetRegion(WORLD, merged, STREET_REGION_RADIUS), streetLandUse(WORLD, tiles), STREET_REGION_RADIUS, skip);
}

describe('street rows', () => {
  const tiles: StreetTile[] = [];
  let landUse: StreetLandUseAt;
  let rows: StreetDensity;

  beforeAll(() => {
    for (const { i, j } of streetRegionCells(STREET_REGION_RADIUS)) {
      const built = buildStreetTile(WORLD, i, j);
      if ('status' in built) throw new Error(`tile ${i},${j}: ${built.reason}`);
      tiles.push(built);
    }
    landUse = streetLandUse(WORLD, tiles);
    rows = planned(tiles);
  }, 120000);

  it('plans the same rows every time and adds some', () => {
    expect(planned(tiles).network.edges).toEqual(rows.network.edges);
    expect(rowEdges(rows.network).length).toBeGreaterThan(0);
  });

  it('lays a row from a seed that only the angle sweep reaches', () => {
    expect(rowEdges(rows.network, 'rw1_1/13/').length).toBeGreaterThan(0);
  });

  it('returns the input untouched when every plan is skipped', () => {
    const base = densifyStreetRegion(WORLD, mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS), STREET_REGION_RADIUS);
    expect(rowStreets(WORLD, base, landUse, STREET_REGION_RADIUS, 'all')).toBe(base);
  });

  it('keeps the rows of tiles not adjacent to a rebuilt tile the same', () => {
    const moved = planned(tiles.map(tile => tile.i === 1 && tile.j === 1 ? otherAttempt(1, 1) : tile));
    for (const tile of tiles.filter(candidate => Math.max(Math.abs(candidate.i - 1), Math.abs(candidate.j - 1)) > 1)) {
      const prefix = `rw${tile.i}_${tile.j}/`;
      expect(rowEdges(moved.network, prefix)).withContext(prefix).toEqual(rowEdges(rows.network, prefix));
    }
  });

  it('ends on an arterial at most TRUNK_T_BUDGET times per tile and 100 m from every other junction of its stroke', () => {
    const incident = new Map<string, number>();
    for (const edge of rows.network.edges) for (const id of [edge.from, edge.to]) incident.set(id, (incident.get(id) ?? 0) + 1);
    const at = new Map<string, StreetNode>(rows.network.nodes.map(node => [node.id, node]));
    const perTile = new Map<string, Set<string>>();
    for (const edge of rowEdges(rows.network)) {
      const tile = rows.owners.get(edge.id)!.split('/')[0]!;
      for (const id of [edge.from, edge.to]) {
        const trunk = rows.network.edges.find(other => !other.id.startsWith('rw') && (other.from === id || other.to === id) && /^P[34]$/.test(other.class));
        if (!trunk) continue;
        perTile.set(tile, (perTile.get(tile) ?? new Set<string>()).add(id));
        const stroke = new Set(rows.network.edges.filter(other => other.strokeId === trunk.strokeId).flatMap(other => [other.from, other.to]));
        for (const other of stroke) {
          if (other === id || (incident.get(other) ?? 0) < 3) continue;
          expect(Math.hypot(at.get(other)!.x - at.get(id)!.x, at.get(other)!.z - at.get(id)!.z)).withContext(`${id} ${other}`).toBeGreaterThanOrEqual(10000);
        }
      }
    }
    for (const [tile, nodes] of perTile) expect(nodes.size).withContext(tile).toBeLessThanOrEqual(TRUNK_T_BUDGET);
  });

  it('keeps every row street midpoint in a residential or suburb zone', () => {
    const at = new Map<string, StreetNode>(rows.network.nodes.map(node => [node.id, node]));
    const strokes = new Map<string, StreetNode[]>();
    for (const edge of rowEdges(rows.network)) strokes.set(edge.strokeId, [...(strokes.get(edge.strokeId) ?? []), at.get(edge.from)!, at.get(edge.to)!]);
    for (const [stroke, ends] of strokes) {
      const first = ends[0]!, last = ends[ends.length - 1]!;
      expect(['residential', 'suburb']).withContext(stroke).toContain(landUse({ x: (first.x + last.x) / 2, z: (first.z + last.z) / 2 }).zone);
    }
  });

  it('points a failure back at the single row that owns it', () => {
    const edge = rowEdges(rows.network)[0]!;
    const key = rows.owners.get(edge.id)!;
    expect(key).toMatch(/^rw-?\d+_-?\d+\/\d+$/);
    expect(streetDensityCulprits(rows.owners, [`${edge.id}:carriageway`])).toEqual(new Set([key]));
    const without = planned(tiles, new Set([key]));
    expect(rowEdges(without.network).some(candidate => candidate.id.startsWith(`${key}/`))).toBeFalse();
  });
});
