import {
  generateStreetNetwork, STREET_CLASS_PROFILES, STREET_NETWORK_VERSION,
  type StreetClass, type StreetNetwork, type StreetNode, type StreetPointCm,
} from './organic-street-network';
import { buildStreetGeometry, validateStreetGeometry, type StreetGeometry } from './organic-street-geometry';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
const SWEEP_SEEDS = [
  '0123456789abcdef0123456789abcdef', 'fedcba9876543210fedcba9876543210', 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  '9e3779b19e3779b19e3779b19e3779b1', '3c6ef3623c6ef3623c6ef3623c6ef362', 'daa66d13daa66d13daa66d13daa66d13',
  'b54cda26b54cda26b54cda26b54cda26', '6a99b44c6a99b44c6a99b44c6a99b44c', 'f1bbcd88f1bbcd88f1bbcd88f1bbcd88',
  '8a8042be8a8042be8a8042be8a8042be',
];
const ALL_SEEDS = [...MAIN_SEEDS, ...SWEEP_SEEDS];

interface MutableSurface { id: string; kind: string; ownerId: string; outer: { x: number; z: number }[]; holes: { x: number; z: number }[][] }
interface MutableGeometry {
  surfaces: MutableSurface[];
  faces: { id: string; outer: { x: number; z: number }[]; area2: number }[];
  junctions: { id: string; mouths: { edgeId: string; points: { x: number; z: number }[] }[] }[];
}

const networks = new Map<string, StreetNetwork>();
const geometries = new Map<string, StreetGeometry>();

function network(seed: string): StreetNetwork {
  const cached = networks.get(seed);
  if (cached) return cached;
  const result = generateStreetNetwork(seed);
  if (result.status !== 'ok') throw new Error(`${seed}: ${JSON.stringify(result)}`);
  networks.set(seed, result.network);
  return result.network;
}

function geometryOf(net: StreetNetwork): StreetGeometry {
  const cached = geometries.get(net.seed);
  if (cached) return cached;
  const result = buildStreetGeometry(net);
  if ('status' in result) throw new Error(`${net.seed}: ${result.reason}`);
  geometries.set(net.seed, result);
  return result;
}

function clone(geometry: StreetGeometry): MutableGeometry {
  return JSON.parse(JSON.stringify(geometry)) as MutableGeometry;
}

function frozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Object.isFrozen(value) && Object.values(value).every(frozen);
}

function inside(p: StreetPointCm, ring: readonly StreetPointCm[]): boolean {
  let hit = false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    if ((a.z > p.z) !== (b.z > p.z) && p.x < a.x + (p.z - a.z) / (b.z - a.z) * (b.x - a.x)) hit = !hit;
  }
  return hit;
}

type SyntheticEdge = readonly [id: string, from: string, to: string, cls: StreetClass, sagitta?: number];

function synthetic(points: Readonly<Record<string, readonly [number, number]>>, edges: readonly SyntheticEdge[]): StreetNetwork {
  const degree = (id: string): number => edges.filter(([, from, to]) => from === id || to === id).length;
  const nodes: StreetNode[] = Object.entries(points).map(([id, [x, z]]) => ({
    id, x, z, degree: degree(id),
    kind: Math.abs(x) === 24000 || Math.abs(z) === 18000 ? 'portal' : degree(id) >= 3 ? 'junction' : degree(id) === 1 ? 'dead-end' : 'bend',
  }));
  return {
    version: STREET_NETWORK_VERSION, seed: '0'.repeat(32), attempt: 0, halfExtentCm: { x: 24000, z: 18000 }, nodes,
    edges: edges.map(([id, from, to, cls, sagitta]) => {
      const a = points[from]!, b = points[to]!;
      return {
        id, from, to, class: cls, profile: STREET_CLASS_PROFILES[cls], role: 'grid', strokeId: id, sagittaCm: sagitta ?? 0,
        oneWay: false, lengthCm: Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])),
      };
    }),
    features: { roundabout: { center: { x: 0, z: 0 }, radiusCm: 2400, nodeIds: [] }, oneWayPair: ['p0', 'p1'], gridPatches: 0, collectors: 0, spineStrokeId: 'spine', avenueStrokeId: 'avenue' },
  };
}

describe('organic street geometry', () => {
  it('builds clean geometry for every seed', () => {
    for (const seed of ALL_SEEDS) {
      const net = network(seed);
      const result = buildStreetGeometry(net);
      expect('status' in result).withContext(seed).toBeFalse();
      if ('status' in result) continue;
      expect(validateStreetGeometry(net, result)).withContext(seed).toEqual([]);
      expect(result.faces.length).withContext(seed).toBeGreaterThan(0);
    }
  });

  it('is deterministic and frozen', () => {
    for (const seed of MAIN_SEEDS) {
      const first = buildStreetGeometry(network(seed)), second = buildStreetGeometry(network(seed));
      expect(JSON.stringify(first)).withContext(seed).toBe(JSON.stringify(second));
      expect(frozen(first)).withContext(seed).toBeTrue();
    }
  });

  it('has one roundabout junction holding every ring node around its hole', () => {
    for (const seed of ALL_SEEDS) {
      const net = network(seed), geometry = geometryOf(net);
      const roundabouts = geometry.junctions.filter(junction => junction.kind === 'roundabout');
      expect(roundabouts.length).withContext(seed).toBe(1);
      const ring = roundabouts[0]!;
      for (const id of net.features.roundabout.nodeIds) expect(ring.nodeIds).withContext(seed).toContain(id);
      const surface = geometry.surfaces.find(candidate => candidate.id === ring.id)!;
      expect(surface.holes.some(hole => inside(net.features.roundabout.center, hole))).withContext(seed).toBeTrue();
    }
  });

  it('puts every junction node in exactly one junction', () => {
    for (const seed of ALL_SEEDS) {
      const net = network(seed), geometry = geometryOf(net);
      for (const node of net.nodes.filter(candidate => candidate.degree >= 3)) {
        expect(geometry.junctions.filter(junction => junction.nodeIds.includes(node.id)).length).withContext(`${seed} ${node.id}`).toBe(1);
      }
    }
  });

  it('gives every free spine edge a median strip', () => {
    for (const seed of ALL_SEEDS) {
      const net = network(seed), geometry = geometryOf(net);
      const internal = new Set(geometry.junctions.flatMap(junction => junction.internalEdgeIds));
      for (const edge of net.edges.filter(candidate => candidate.role === 'spine' && !internal.has(candidate.id))) {
        expect(geometry.surfaces.some(surface => surface.id === `${edge.id}:med` && surface.kind === 'median')).withContext(`${seed} ${edge.id}`).toBeTrue();
      }
    }
  });

  it('reports a shifted mouth point', () => {
    const net = network(MAIN_SEEDS[0]!), copy = clone(geometryOf(net));
    copy.junctions.find(junction => junction.mouths.length > 0)!.mouths[0]!.points[0]!.x += 5;
    const kinds = validateStreetGeometry(net, copy as unknown as StreetGeometry).map(violation => violation.kind);
    expect(kinds).toContain('mouth-gap');
  });

  it('reports a dropped face', () => {
    const net = network(MAIN_SEEDS[0]!), copy = clone(geometryOf(net));
    copy.faces.pop();
    expect(validateStreetGeometry(net, copy as unknown as StreetGeometry).map(violation => violation.kind)).toContain('area-mismatch');
  });

  it('reports a self-crossing face', () => {
    const net = network(MAIN_SEEDS[0]!), copy = clone(geometryOf(net));
    const outer = copy.faces[0]!.outer;
    [outer[0], outer[1]] = [outer[1]!, outer[0]!];
    expect(validateStreetGeometry(net, copy as unknown as StreetGeometry).map(violation => violation.kind)).toContain('face-not-simple');
  });

  it('reports overlapping faces', () => {
    const net = network(MAIN_SEEDS[0]!), copy = clone(geometryOf(net));
    const face = copy.faces[0]!;
    copy.faces.push({ ...face, id: `${face.id}-copy`, outer: face.outer.map(p => ({ x: p.x + 50, z: p.z + 50 })) });
    expect(validateStreetGeometry(net, copy as unknown as StreetGeometry).map(violation => violation.kind)).toContain('face-overlap');
  });

  it('reports an edge with no strip', () => {
    const net = network(MAIN_SEEDS[0]!), copy = clone(geometryOf(net));
    const owner = copy.surfaces.find(surface => surface.kind === 'carriageway')!.ownerId;
    copy.surfaces = copy.surfaces.filter(surface => surface.ownerId !== owner);
    expect(validateStreetGeometry(net, copy as unknown as StreetGeometry).map(violation => violation.kind)).toContain('unresolvable-junction');
  });

  it('reports overlapping strips', () => {
    const net = network(MAIN_SEEDS[0]!), copy = clone(geometryOf(net));
    const strips = copy.surfaces.filter(surface => surface.kind === 'carriageway');
    strips[1]!.outer = strips[0]!.outer.map(p => ({ x: p.x + 60, z: p.z + 60 }));
    expect(validateStreetGeometry(net, copy as unknown as StreetGeometry).map(violation => violation.kind)).toContain('strip-overlap');
  });

  it('reports a non-integer point', () => {
    const net = network(MAIN_SEEDS[0]!), copy = clone(geometryOf(net));
    copy.surfaces[0]!.outer[0]!.x += 0.5;
    expect(validateStreetGeometry(net, copy as unknown as StreetGeometry).map(violation => violation.kind)).toContain('non-integer');
  });

  it('reports an arc tighter than its corridor', () => {
    const net = network(MAIN_SEEDS[0]!);
    const tight = synthetic({ a: [-3000, 0], b: [-1000, 0] }, [['e0', 'a', 'b', 'P3', 1000]]);
    expect(validateStreetGeometry(tight, geometryOf(net)).map(violation => violation.kind)).toContain('offset-self-intersect');
  });

  it('fits a 30 degree junction with long trims', () => {
    const net = synthetic(
      { w: [-24000, 0], o: [0, 0], e: [24000, 0], b: [24000, 13856] },
      [['e0', 'w', 'o', 'P3'], ['e1', 'o', 'e', 'P3'], ['e2', 'o', 'b', 'P3']],
    );
    const result = buildStreetGeometry(net);
    expect('status' in result).toBeFalse();
    if ('status' in result) return;
    expect(validateStreetGeometry(net, result)).toEqual([]);
    expect(Math.max(...result.junctions.flatMap(junction => junction.mouths.map(mouth => mouth.trimCm)))).toBeGreaterThan(4000);
  });
});
