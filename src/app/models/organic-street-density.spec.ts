import { measure } from '../services/city/street-world';
import { buildStreetLaneGraph } from '../services/traffic/street/lane-graph';
import { districtRectangle, intersectDistrictPolygons } from './organic-junction-layout';
import { densifyStreetRegion, landmarkRing, streetDensityCulprits } from './organic-street-density';
import { generateStreetNetwork, STREET_HALF_EXTENT_CM, validateStreetNetwork } from './organic-street-network';
import { assembleStreetRegion, buildStreetTile, mergeStreetTiles, portalsHonour, STREET_REGION_RADIUS, streetRegionCells, streetTileContract, streetTileOrigin, streetTileSeed, type StreetTile } from './organic-street-region';
import type { StreetCity } from './organic-street-city';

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

const edgesWith = (edges: readonly { readonly id: string }[], prefix: string): readonly { readonly id: string }[] => edges.filter(edge => edge.id.startsWith(prefix));

describe('street density', () => {
  const tiles: StreetTile[] = [];
  let city: StreetCity;

  beforeAll(() => {
    for (const { i, j } of streetRegionCells(STREET_REGION_RADIUS)) {
      const built = buildStreetTile(WORLD, i, j);
      if ('status' in built) throw new Error(`tile ${i},${j}: ${built.reason}`);
      tiles.push(built);
    }
    const region = assembleStreetRegion(WORLD, tiles, measure);
    if ('status' in region) throw new Error(region.reason);
    city = region.city;
  }, 120000);

  it('plans the same streets every time', () => {
    const merged = mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS);
    const first = densifyStreetRegion(WORLD, merged, STREET_REGION_RADIUS);
    const again = densifyStreetRegion(WORLD, merged, STREET_REGION_RADIUS);
    expect(again.network.edges).toEqual(first.network.edges);
    expect(first.network.edges.some(edge => edge.id.includes('/lp'))).toBeTrue();
  });

  it('keeps the local portal streets', () => {
    const merged = mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS);
    const { network } = densifyStreetRegion(WORLD, merged, STREET_REGION_RADIUS);
    expect(network.edges.filter(edge => edge.id.includes('/lp')).length).toBeGreaterThanOrEqual(10);
  });

  it('keeps the streets of tiles not adjacent to a rebuilt tile the same', () => {
    const swapped = tiles.map(tile => tile.i === 1 && tile.j === 1 ? otherAttempt(1, 1) : tile);
    const base = densifyStreetRegion(WORLD, mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS), STREET_REGION_RADIUS);
    const moved = densifyStreetRegion(WORLD, mergeStreetTiles(WORLD, swapped, STREET_REGION_RADIUS), STREET_REGION_RADIUS);
    for (const tile of tiles.filter(candidate => Math.max(Math.abs(candidate.i - 1), Math.abs(candidate.j - 1)) > 1)) {
      const prefix = `t${tile.i}_${tile.j}/`;
      expect(edgesWith(moved.network.edges, prefix)).withContext(prefix).toEqual(edgesWith(base.network.edges, prefix));
    }
  });

  it('keeps the planned streets and landmarks in the built city', () => {
    expect(city.network.edges.some(edge => edge.id.includes('/lp'))).toBeTrue();
    expect(city.landmarks.length).toBeGreaterThan(0);
  });

  it('keeps only the arterial portals on the merged frame', () => {
    const merged = mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS);
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    const arterial = new Set(tiles.flatMap(tile => {
      const origin = streetTileOrigin(tile.i, tile.j), { west, east, north, south, river } = tile.contract;
      return [{ x: -hx, z: west }, { x: hx, z: east }, { x: north, z: -hz }, { x: south, z: hz }, ...(river ? [river.marginal[0]!, river.marginal.at(-1)!] : [])].map(p => `n:${p.x + origin.x}:${p.z + origin.z}`);
    }));
    const portals = merged.nodes.filter(node => node.kind === 'portal');
    expect(portals.length).toBe(12 + 4);
    for (const node of portals) expect(arterial.has(node.id)).withContext(node.id).toBeTrue();
    const degree = new Map<string, number>();
    for (const edge of merged.edges) for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
    for (const node of merged.nodes.filter(candidate => candidate.kind !== 'portal')) expect(degree.get(node.id) ?? 0).withContext(node.id).toBeGreaterThanOrEqual(2);
  });

  it('leaves no dead ends', () => {
    const incident = new Map<string, number>();
    for (const edge of city.network.edges) for (const id of [edge.from, edge.to]) incident.set(id, (incident.get(id) ?? 0) + 1);
    for (const node of city.network.nodes.filter(candidate => candidate.kind !== 'portal')) {
      expect(incident.get(node.id) ?? 0).withContext(node.id).toBeGreaterThanOrEqual(2);
    }
    const lanes = buildStreetLaneGraph(city.network, city.geometry);
    expect(lanes.paths.filter(path => path.succ.length === 0 && !path.portalBound).length).toBe(0);
  });

  it('keeps every landmark inside its tile and clear of lots and road surfaces', () => {
    const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
    for (const landmark of city.landmarks) {
      const tile = tiles.find(candidate => candidate.i === landmark.ci && candidate.j === landmark.cj)!;
      const origin = streetTileOrigin(tile.i, tile.j);
      const half = landmark.sizeCm / 2;
      expect(Math.abs(landmark.xCm - origin.x) + half).withContext(landmark.id).toBeLessThanOrEqual(hx);
      expect(Math.abs(landmark.zCm - origin.z) + half).withContext(landmark.id).toBeLessThanOrEqual(hz);
      const ring = landmarkRing(landmark);
      const box = { minX: landmark.xCm - half, maxX: landmark.xCm + half, minZ: landmark.zCm - half, maxZ: landmark.zCm + half };
      const rect = districtRectangle(box);
      const near = (points: readonly { readonly x: number; readonly z: number }[]): boolean =>
        points.some(p => p.x >= box.minX - 5000 && p.x <= box.maxX + 5000 && p.z >= box.minZ - 5000 && p.z <= box.maxZ + 5000);
      for (const lot of city.parcels.lots.filter(candidate => near(candidate.outer))) {
        expect(intersectDistrictPolygons(lot.outer, ring).length).withContext(`${landmark.id} ${lot.id}`).toBe(0);
      }
      for (const surface of city.geometry.surfaces.filter(candidate => near(candidate.outer))) {
        expect(intersectDistrictPolygons(surface.outer, rect).length).withContext(`${landmark.id} ${surface.id}`).toBe(0);
      }
    }
  });

  it('points a failure back at the superblock that owns the nearest new node', () => {
    const owners = new Map([['sb0_0/s0:0', '0,0'], ['n:100:200', '0,0'], ['n:50000:0', '1,0']]);
    expect(streetDensityCulprits(owners, ['fillet-unfit near n:150:260'])).toEqual(new Set(['0,0']));
    expect(streetDensityCulprits(owners, ['sb0_0/s0:0:carriageway'])).toEqual(new Set(['0,0']));
    expect(streetDensityCulprits(owners, ['frame']).size).toBe(0);
    expect(streetDensityCulprits(new Map([['lb0_0e/s0:0', 'lb0_0e']]), ['lb0_0e/s0:0:carriageway'])).toEqual(new Set(['lb0_0e']));
  });
});
