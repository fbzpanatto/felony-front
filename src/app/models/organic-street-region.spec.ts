import { measure } from '../services/city/street-world';
import { STREET_HALF_EXTENT_CM, streetEdgeSamples, type StreetNetwork, type StreetNode } from './organic-street-network';
import { buildStreetLaneGraph } from '../services/traffic/street/lane-graph';
import { riverBankOfRow } from './world-rivers';
import { buildStreetRegion, buildStreetTile, mergeStreetTiles, STREET_REGION_RADIUS, streetRegionCells, streetTileContract, streetTileOrigin, streetTileSeed, type StreetTile } from './organic-street-region';

const WORLD = 'deadbeefdeadbeefdeadbeefdeadbeef';

function portalClass(network: StreetNetwork, node: StreetNode): string {
  return network.edges.find(edge => edge.from === node.id || edge.to === node.id)!.class;
}

function portalAt(tile: StreetTile, x: number, z: number): StreetNode {
  const node = tile.network.nodes.find(candidate => candidate.kind === 'portal' && candidate.x === x && candidate.z === z);
  if (!node) throw new Error(`no portal at ${x},${z} in tile ${tile.i},${tile.j}`);
  return node;
}

function tile(i: number, j: number): StreetTile {
  const built = buildStreetTile(WORLD, i, j);
  if ('status' in built) throw new Error(`tile ${i},${j}: ${built.reason}`);
  return built;
}

describe('street region border contract', () => {
  it('gives both neighbours the same crossing', () => {
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const here = streetTileContract(WORLD, i, j);
      expect(streetTileContract(WORLD, i + 1, j).west).toBe(here.east);
      expect(streetTileContract(WORLD, i, j + 1).north).toBe(here.south);
      expect(streetTileContract(WORLD, i + 1, j).locals!.west).toEqual(here.locals!.east);
      expect(streetTileContract(WORLD, i, j + 1).locals!.north).toEqual(here.locals!.south);
    }
  });

  it('spaces local portals away from the arterial and the corners', () => {
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      const { west, east, north, south, locals } = streetTileContract(WORLD, i, j);
      for (const [list, arterial, half] of [[locals!.west, west, hz], [locals!.east, east, hz], [locals!.north, north, hx], [locals!.south, south, hx]] as const) {
        if (list.length === 0) {
          const bank = riverBankOfRow(WORLD, j);
          expect((list === locals!.north && bank === 1) || (list === locals!.south && bank === -1)).withContext(`empty locals at ${i},${j}`).toBeTrue();
          continue;
        }
        for (const at of list) {
          expect(Number.isInteger(at)).toBeTrue();
          expect(Math.abs(at - arterial)).toBeGreaterThanOrEqual(6000);
          expect(Math.abs(at)).toBeLessThanOrEqual(half - 5000);
        }
        for (let k = 1; k < list.length; k++) expect(list[k]! - list[k - 1]!).toBeGreaterThanOrEqual(10000);
      }
    }
  });

  it('derives stable 32-hex tile seeds per attempt', () => {
    const seed = streetTileSeed(WORLD, -2, 5, 3);
    expect(seed).toMatch(/^[0-9a-f]{32}$/);
    expect(streetTileSeed(WORLD, -2, 5, 3)).toBe(seed);
    expect(streetTileSeed(WORLD, -2, 5, 4)).not.toBe(seed);
  });
});

describe('street region tiles', () => {
  const tiles = new Map<string, StreetTile>();
  const at = (i: number, j: number): StreetTile => {
    const key = `${i},${j}`;
    if (!tiles.has(key)) tiles.set(key, tile(i, j));
    return tiles.get(key)!;
  };

  it('meets its neighbours at the same world point with the same class', () => {
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    const center = at(0, 0), east = at(1, 0), south = at(0, 1);
    const ec = streetTileOrigin(1, 0), sc = streetTileOrigin(0, 1);
    const out = portalAt(center, hx, center.contract.east);
    const back = portalAt(east, -hx, east.contract.west);
    expect(back.x + ec.x).toBe(out.x);
    expect(back.z + ec.z).toBe(out.z);
    expect(portalClass(east.network, back)).toBe(portalClass(center.network, out));
    const down = portalAt(center, center.contract.south, hz);
    const up = portalAt(south, south.contract.north, -hz);
    expect(up.x + sc.x).toBe(down.x);
    expect(up.z + sc.z).toBe(down.z);
    expect(portalClass(south.network, up)).toBe(portalClass(center.network, down));
  });

  it('crosses every border at a right angle', () => {
    const { x: hx } = STREET_HALF_EXTENT_CM;
    for (const t of [at(0, 0), at(1, 0), at(0, 1)]) {
      const { network } = t;
      for (const node of network.nodes.filter(candidate => candidate.kind === 'portal')) {
        const edge = network.edges.find(candidate => candidate.from === node.id || candidate.to === node.id)!;
        const samples = streetEdgeSamples(network, edge);
        const [p, q] = edge.from === node.id ? [samples[0]!, samples[1]!] : [samples[samples.length - 1]!, samples[samples.length - 2]!];
        const across = Math.abs(node.x) === hx ? p.z - q.z : p.x - q.x;
        expect(across).withContext(`${t.i},${t.j} ${node.id}`).toBe(0);
      }
    }
  });
});

describe('street region merge', () => {
  it('fuses inner borders and keeps portals only on the region frame', () => {
    const region = buildStreetRegion(WORLD, measure);
    if ('status' in region) throw new Error(region.reason);
    const { network, geometry } = region.city;
    const span = 2 * STREET_REGION_RADIUS + 1;
    expect(network.halfExtentCm).toEqual({ x: STREET_HALF_EXTENT_CM.x * span, z: STREET_HALF_EXTENT_CM.z * span });
    expect(network.features.roundabouts?.length).toBe(span * span);
    const { x: hx, z: hz } = network.halfExtentCm;
    expect(network.nodes.filter(node => node.kind === 'dead-end').map(node => node.id)).toEqual([]);
    const portals = network.nodes.filter(node => node.kind === 'portal');
    expect(portals.length).toBe(4 * span + 4);
    for (const node of portals) expect(Math.abs(node.x) === hx || Math.abs(node.z) === hz).withContext(node.id).toBeTrue();
    for (const tile of region.tiles) {
      const origin = streetTileOrigin(tile.i, tile.j);
      const east = network.nodes.find(node => node.x === origin.x + STREET_HALF_EXTENT_CM.x && node.z === origin.z + tile.contract.east)!;
      if (tile.i < STREET_REGION_RADIUS) expect(east.kind).withContext(`${tile.i},${tile.j}`).toBe('bend');
    }
    for (const ring of network.features.roundabouts ?? []) {
      const inside = region.city.parcels.placements.filter(p => Math.hypot(p.xCm - ring.center.x, p.zCm - ring.center.z) < ring.radiusCm);
      expect(inside.length).withContext(`ring at ${ring.center.x},${ring.center.z}`).toBe(0);
    }
    const lanes = buildStreetLaneGraph(network, geometry);
    const dangling = lanes.paths.filter(path => path.succ.length === 0 && !path.portalBound);
    expect(dangling.length).toBe(0);
  });
});

describe('street region local seam crossings', () => {
  it('pairs most inner-seam local portals after the merge', () => {
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    const tiles = streetRegionCells().map(({ i, j }) => tile(i, j));
    const merged = mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS);
    const present = new Set(merged.nodes.map(node => `${node.x}:${node.z}`));
    const wanted = tiles.flatMap(({ i, j, contract }) => {
      const origin = streetTileOrigin(i, j);
      const east = i < STREET_REGION_RADIUS ? contract.locals!.east.map(z => `${origin.x + hx}:${origin.z + z}`) : [];
      const south = j < STREET_REGION_RADIUS ? contract.locals!.south.map(x => `${origin.x + x}:${origin.z + hz}`) : [];
      return [...east, ...south];
    });
    const paired = wanted.filter(key => present.has(key));
    expect(wanted.length).toBeGreaterThan(0);
    expect(paired.length / wanted.length).toBeGreaterThanOrEqual(0.6);
  });
});
