import { buildStreetGeometry, validateStreetGeometry } from './organic-street-geometry';
import { pieceRadius, type StreetNetwork } from './organic-street-network';
import { perimeterRoad, STREET_PERIMETER_KEY, STREET_PERIMETER_STROKE } from './organic-street-perimeter';
import { buildStreetTile, mergeStreetTiles, STREET_REGION_RADIUS, streetRegionCells, type StreetTile } from './organic-street-region';

const WORLD = 'deadbeefdeadbeefdeadbeefdeadbeef';

describe('street perimeter road', () => {
  let merged: StreetNetwork;
  let network: StreetNetwork;
  let owners: ReadonlyMap<string, string>;

  beforeAll(() => {
    const tiles: StreetTile[] = [];
    for (const { i, j } of streetRegionCells(STREET_REGION_RADIUS)) {
      const built = buildStreetTile(WORLD, i, j);
      if ('status' in built) throw new Error(`tile ${i},${j}: ${built.reason}`);
      tiles.push(built);
    }
    merged = mergeStreetTiles(WORLD, tiles, STREET_REGION_RADIUS);
    const road = perimeterRoad(merged);
    if (!road) throw new Error('no perimeter');
    network = road.network;
    owners = road.owners;
  }, 120000);

  const loop = (): StreetNetwork['edges'] => network.edges.filter(edge => edge.strokeId === STREET_PERIMETER_STROKE);

  it('is a deterministic P2 loop owned by pm', () => {
    expect(perimeterRoad(merged)!.network.edges).toEqual(network.edges);
    expect(loop().length).toBeGreaterThan(8);
    for (const edge of loop()) {
      expect(edge.class).toBe('P2');
      expect(edge.oneWay).toBeFalse();
      expect(owners.get(edge.id)).toBe(STREET_PERIMETER_KEY);
    }
  });

  it('closes into a single cycle', () => {
    const next = new Map<string, string[]>();
    for (const edge of loop()) for (const [a, b] of [[edge.from, edge.to], [edge.to, edge.from]] as const) next.set(a, [...(next.get(a) ?? []), b]);
    for (const links of next.values()) expect(links.length).toBe(2);
    const start = loop()[0]!.from;
    const seen = new Set<string>([start]);
    for (let at = next.get(start)![0]!; !seen.has(at); at = next.get(at)!.find(id => !seen.has(id)) ?? start) seen.add(at);
    expect(seen.size).toBe(next.size);
  });

  it('keeps every node inside the frame, corners at least 40 m radius, and portals the only dead ends', () => {
    const { x, z } = network.halfExtentCm;
    for (const node of network.nodes) {
      expect(Math.abs(node.x)).toBeLessThanOrEqual(x);
      expect(Math.abs(node.z)).toBeLessThanOrEqual(z);
    }
    const at = new Map(network.nodes.map(node => [node.id, node] as const));
    for (const edge of loop().filter(candidate => candidate.sagittaCm !== 0)) {
      expect(pieceRadius({ a: at.get(edge.from)!, b: at.get(edge.to)!, s: edge.sagittaCm })).toBeGreaterThanOrEqual(4000);
    }
    const degree = new Map<string, number>();
    for (const edge of network.edges) for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
    for (const [id, count] of degree) if (count === 1) expect(at.get(id)!.kind).withContext(id).toBe('portal');
    for (const node of network.nodes) expect(degree.get(node.id) ?? 0).withContext(node.id).toBeGreaterThan(0);
  });

  it('crosses every arterial stub with a four-way junction and resolves in the street geometry', () => {
    const portals = merged.nodes.filter(node => node.kind === 'portal');
    const degree = new Map<string, number>();
    for (const edge of loop()) for (const id of [edge.from, edge.to]) degree.set(id, (degree.get(id) ?? 0) + 1);
    expect(network.nodes.filter(node => node.kind === 'junction' && degree.has(node.id) && node.degree === 4).length).toBe(portals.length);
    const geometry = buildStreetGeometry(network);
    expect('status' in geometry).toBeFalse();
    if (!('status' in geometry)) expect(validateStreetGeometry(network, geometry)).toEqual([]);
  });
});
