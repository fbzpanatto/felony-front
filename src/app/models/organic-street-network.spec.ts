import { districtCellAt } from './organic-district-geometry';
import {
  generateStreetNetwork, streetEdgeOwnerCell, streetEdgeSamples, streetHalfWidthsCm, validateStreetNetwork,
  STREET_CLASS_PROFILES, STREET_NETWORK_VERSION, type StreetEdge, type StreetNetwork, type StreetNode, type StreetPointCm, type StreetViolation,
} from './organic-street-network';
import { mulberry32 } from './utils';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
const SWEEP_SEEDS = [
  '0123456789abcdef0123456789abcdef', 'fedcba9876543210fedcba9876543210', 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
  '9e3779b19e3779b19e3779b19e3779b1', '3c6ef3623c6ef3623c6ef3623c6ef362', 'daa66d13daa66d13daa66d13daa66d13',
  'b54cda26b54cda26b54cda26b54cda26', '6a99b44c6a99b44c6a99b44c6a99b44c', 'f1bbcd88f1bbcd88f1bbcd88f1bbcd88',
  '8a8042be8a8042be8a8042be8a8042be',
];
const ALL_SEEDS = [...MAIN_SEEDS, ...SWEEP_SEEDS];
const cache = new Map<string, StreetNetwork>();

function network(seed: string): StreetNetwork {
  const cached = cache.get(seed);
  if (cached) return cached;
  const result = generateStreetNetwork(seed);
  if (result.status !== 'ok') throw new Error(`${seed}: ${JSON.stringify(result)}`);
  cache.set(seed, result.network);
  return result.network;
}

function frozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Object.isFrozen(value) && Object.values(value).every(frozen);
}

function lineAngleDeg(vector: StreetPointCm): number {
  return ((Math.atan2(vector.z, vector.x) * 180 / Math.PI) % 180 + 180) % 180;
}

function lineGap(a: number, b: number): number {
  const gap = Math.abs(a - b) % 180;
  return Math.min(gap, 180 - gap);
}

function chordOf(net: StreetNetwork, edge: StreetEdge): StreetPointCm {
  const from = net.nodes.find(node => node.id === edge.from)!, to = net.nodes.find(node => node.id === edge.to)!;
  return { x: to.x - from.x, z: to.z - from.z };
}

function directionAtRing(net: StreetNetwork, strokeId: string): number {
  const ring = new Set(net.features.roundabout.nodeIds);
  const edge = net.edges.find(candidate => candidate.strokeId === strokeId && (ring.has(candidate.from) || ring.has(candidate.to)))!;
  return lineAngleDeg(chordOf(net, edge));
}

function signature(net: StreetNetwork): string {
  const roles = new Map<string, number>();
  for (const edge of net.edges) roles.set(edge.role, (roles.get(edge.role) ?? 0) + 1);
  return JSON.stringify([net.nodes.length, net.edges.length, net.nodes.map(node => node.degree).sort((a, b) => a - b),
    [...roles].sort(([a], [b]) => a < b ? -1 : 1)]);
}

function reaches(net: StreetNetwork, start: string, forward: boolean | null): Set<string> {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const id = queue.pop()!;
    for (const edge of net.edges) {
      const out = edge.from === id, into = edge.to === id;
      if (!out && !into) continue;
      const usable = forward === null || !edge.oneWay || (forward ? out : into);
      const next = out ? edge.to : edge.from;
      if (usable && !seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  return seen;
}

function cellKey(net: StreetNetwork, edge: StreetEdge): string {
  const cell = streetEdgeOwnerCell(net, edge);
  return `${cell.i},${cell.j}`;
}

function sliceByCell(seed: string, order: (cells: readonly string[]) => readonly string[]): Map<string, string[]> {
  const base = network(seed);
  const cells = [...new Set(base.edges.map(edge => cellKey(base, edge)))].sort();
  const slices = new Map<string, string[]>();
  for (const cell of order(cells)) {
    const fresh = generateStreetNetwork(seed);
    if (fresh.status !== 'ok') throw new Error(`${seed}: ${fresh.status}`);
    slices.set(cell, fresh.network.edges.filter(edge => cellKey(fresh.network, edge) === cell).map(edge => edge.id).sort());
  }
  return slices;
}

function ringNodes(net: StreetNetwork): StreetNode[] {
  return net.nodes.filter(node => node.kind === 'ring');
}

function frameGap(node: StreetPointCm): number {
  return Math.min(24000 - Math.abs(node.x), 18000 - Math.abs(node.z));
}

type TinyEdge = readonly [id: string, from: string, to: string, options?: { readonly s?: number; readonly oneWay?: boolean; readonly stroke?: string }];

function tiny(points: Readonly<Record<string, readonly [number, number]>>, edges: readonly TinyEdge[]): StreetNetwork {
  const degree = (id: string): number => edges.filter(([, from, to]) => from === id || to === id).length;
  const nodes: StreetNode[] = Object.entries(points).map(([id, [x, z]]) => ({
    id, x, z, degree: degree(id), kind: degree(id) >= 3 ? 'junction' : degree(id) === 1 ? 'dead-end' : 'bend',
  }));
  return {
    version: STREET_NETWORK_VERSION, seed: '0'.repeat(32), attempt: 0, halfExtentCm: { x: 24000, z: 18000 }, nodes,
    edges: edges.map(([id, from, to, options]) => {
      const a = points[from]!, b = points[to]!;
      return {
        id, from, to, class: 'P2', profile: STREET_CLASS_PROFILES.P2, role: 'grid', strokeId: options?.stroke ?? id,
        sagittaCm: options?.s ?? 0, oneWay: options?.oneWay ?? false, lengthCm: Math.round(Math.hypot(b[0] - a[0], b[1] - a[1])),
      };
    }),
    features: { roundabout: { center: { x: 0, z: 0 }, radiusCm: 2400, nodeIds: [] }, oneWayPair: ['p0', 'p1'], gridPatches: 0, collectors: 0, spineStrokeId: 'spine', avenueStrokeId: 'avenue' },
  };
}

function kindsOf(violations: readonly StreetViolation[]): string[] {
  return violations.map(violation => violation.kind);
}

describe('organic street network', () => {
  it('rejects malformed seeds', () => {
    for (const seed of ['', 'xyz', '0123456789ABCDEF0123456789ABCDEF', '0123456789abcdef0123456789abcde', '0123456789abcdef0123456789abcdef0'])
      expect(generateStreetNetwork(seed)).toEqual({ status: 'malformed' });
  });

  it('is deterministic, order independent and frozen', () => {
    const first = JSON.stringify(network(MAIN_SEEDS[0]!));
    generateStreetNetwork(MAIN_SEEDS[1]!);
    generateStreetNetwork(MAIN_SEEDS[2]!);
    const again = generateStreetNetwork(MAIN_SEEDS[0]!);
    expect(again.status).toBe('ok');
    if (again.status === 'ok') {
      expect(JSON.stringify(again.network)).toBe(first);
      expect(frozen(again.network)).toBeTrue();
    }
  });

  it('generates a valid network with every feature for each seed', () => {
    for (const seed of ALL_SEEDS) {
      const net = network(seed);
      expect(validateStreetNetwork(net)).withContext(seed).toEqual([]);
      expect(net.attempt).toBeLessThan(8);
      expect(net.nodes.every(node => Number.isInteger(node.x) && Number.isInteger(node.z))).withContext(seed).toBeTrue();

      const spine = net.edges.filter(edge => edge.role === 'spine');
      expect(spine.length).toBeGreaterThan(0);
      expect(spine.every(edge => edge.class === 'P4' && !edge.oneWay && edge.profile === STREET_CLASS_PROFILES.P4)).toBeTrue();
      expect(spine.some(edge => edge.sagittaCm !== 0)).withContext(seed).toBeTrue();

      const avenue = net.edges.filter(edge => edge.role === 'avenue');
      expect(avenue.length).toBeGreaterThan(0);
      expect(avenue.every(edge => edge.class === 'P3' && !edge.oneWay)).toBeTrue();
      const crossing = lineGap(directionAtRing(net, 'spine'), directionAtRing(net, 'avenue'));
      expect(crossing).withContext(seed).toBeGreaterThan(40);
      expect(crossing).withContext(seed).toBeLessThan(88);

      const ringIds = net.features.roundabout.nodeIds;
      const ringEdges = net.edges.filter(edge => edge.role === 'roundabout');
      expect(ringIds.length).withContext(seed).toBeGreaterThanOrEqual(4);
      expect(ringIds.length).withContext(seed).toBeLessThanOrEqual(6);
      expect(ringNodes(net).map(node => node.id).sort()).toEqual([...ringIds].sort());
      expect(ringEdges.length).toBe(ringIds.length);
      expect(ringEdges.every(edge => edge.oneWay && edge.class === 'P2')).toBeTrue();
      expect(new Set(ringEdges.map(edge => edge.from)).size).toBe(ringIds.length);
      expect(new Set(ringEdges.map(edge => edge.to)).size).toBe(ringIds.length);

      const [firstPair, secondPair] = net.features.oneWayPair;
      const heading = (id: string): StreetPointCm => net.edges.filter(edge => edge.strokeId === id)
        .reduce((sum, edge) => { const c = chordOf(net, edge); return { x: sum.x + c.x, z: sum.z + c.z }; }, { x: 0, z: 0 });
      const a = heading(firstPair), b = heading(secondPair);
      expect(net.edges.filter(edge => edge.role === 'one-way-pair').every(edge => edge.oneWay && edge.class === 'P1')).toBeTrue();
      expect(a.x * b.x + a.z * b.z).withContext(seed).toBeLessThan(0);

      const spineAngle = directionAtRing(net, 'spine'), avenueAngle = directionAtRing(net, 'avenue');
      const patches = new Map<string, StreetEdge[]>();
      for (const edge of net.edges.filter(candidate => candidate.role === 'grid')) {
        const key = edge.strokeId.split('-')[0]!;
        patches.set(key, [...(patches.get(key) ?? []), edge]);
      }
      const distinct = [...patches.values()].filter(edges => edges.length >= 2 && edges.every(edge => {
        const angle = lineAngleDeg(chordOf(net, edge));
        return lineGap(angle, spineAngle) >= 10 && lineGap(angle, avenueAngle) >= 10;
      }));
      expect(distinct.length).withContext(seed).toBeGreaterThanOrEqual(1);
      expect(net.features.gridPatches).toBeGreaterThanOrEqual(1);

      const collectors = net.edges.filter(edge => edge.role === 'collector');
      expect(collectors.length).toBeGreaterThan(0);
      expect(collectors.some(edge => edge.sagittaCm !== 0)).withContext(seed).toBeTrue();
      expect(net.features.collectors).toBeGreaterThanOrEqual(1);
    }
  });

  it('differs topologically between the main seeds', () => {
    const signatures = MAIN_SEEDS.map(seed => signature(network(seed)));
    expect(new Set(signatures).size).toBe(MAIN_SEEDS.length);
  });

  it('is connected, undirected and directed', () => {
    for (const seed of ALL_SEEDS) {
      const net = network(seed);
      expect(reaches(net, net.nodes[0]!.id, null).size).withContext(seed).toBe(net.nodes.length);
      for (const node of net.nodes) expect(reaches(net, node.id, true).size).withContext(`${seed} ${node.id}`).toBe(net.nodes.length);
    }
  });

  it('slices edges by owner cell identically in any cell order, regenerating between slices', () => {
    for (const seed of MAIN_SEEDS) {
      const net = network(seed);
      const shuffle = (cells: readonly string[]): string[] => {
        const rng = mulberry32(7);
        return cells.map(cell => ({ cell, key: rng() })).sort((p, q) => p.key - q.key).map(entry => entry.cell);
      };
      const sorted = sliceByCell(seed, cells => cells);
      const orders = [sliceByCell(seed, cells => [...cells].reverse()), sliceByCell(seed, shuffle)];
      const entries = (slices: Map<string, string[]>): string => JSON.stringify([...slices].sort(([a], [b]) => a < b ? -1 : 1));
      for (const other of orders) expect(entries(other)).withContext(seed).toBe(entries(sorted));
      const union = [...sorted.values()].flat();
      expect(union.length).withContext(seed).toBe(net.edges.length);
      expect([...union].sort()).withContext(seed).toEqual(net.edges.map(edge => edge.id).sort());
    }
  });

  it('owns an edge by the cell of its arc midpoint in metres', () => {
    const net = network(MAIN_SEEDS[0]!);
    const edge = net.edges.find(candidate => candidate.sagittaCm !== 0)!;
    const samples = streetEdgeSamples(net, edge, 50);
    const middle = samples[Math.floor(samples.length / 2)]!;
    const sampled = districtCellAt({ x: middle.x / 100, z: middle.z / 100 });
    const owner = streetEdgeOwnerCell(net, edge);
    expect(Math.abs(owner.i - sampled.i)).toBeLessThanOrEqual(1);
    expect(Math.abs(owner.j - sampled.j)).toBeLessThanOrEqual(1);
  });

  it('samples arcs including both endpoints within the chord limit', () => {
    const net = network(MAIN_SEEDS[1]!);
    for (const edge of net.edges) {
      const samples = streetEdgeSamples(net, edge);
      const from = net.nodes.find(node => node.id === edge.from)!, to = net.nodes.find(node => node.id === edge.to)!;
      expect(samples[0]).toEqual({ x: from.x, z: from.z });
      expect(samples[samples.length - 1]).toEqual({ x: to.x, z: to.z });
      for (let i = 1; i < samples.length; i++)
        expect(Math.hypot(samples[i]!.x - samples[i - 1]!.x, samples[i]!.z - samples[i - 1]!.z)).toBeLessThanOrEqual(200.5);
    }
  });

  it('subdivides straight edges to the requested chord limit', () => {
    const net = network(MAIN_SEEDS[0]!);
    const edge = net.edges.filter(candidate => candidate.sagittaCm === 0).sort((p, q) => q.lengthCm - p.lengthCm)[0]!;
    const samples = streetEdgeSamples(net, edge, 100);
    expect(samples.length).toBe(Math.ceil(edge.lengthCm / 100) + 1);
    const chords = samples.slice(1).map((p, i) => Math.hypot(p.x - samples[i]!.x, p.z - samples[i]!.z));
    expect(Math.max(...chords)).toBeLessThanOrEqual(100.5);
    expect(Math.max(...chords) - Math.min(...chords)).toBeLessThan(1e-6);
  });

  it('keeps a second collector in most networks', () => {
    const nets = ALL_SEEDS.map(network);
    expect(nets.every(net => net.features.collectors >= 1)).toBeTrue();
    expect(nets.filter(net => net.features.collectors >= 2).length / nets.length).toBeGreaterThanOrEqual(2 / 3);
    for (const net of nets) {
      const strokes = new Set(net.edges.filter(edge => edge.role === 'collector').map(edge => edge.strokeId));
      expect(net.features.collectors).toBe(strokes.size);
    }
  });

  it('ends frame-cut lines as portals and keeps dead-ends interior', () => {
    const nets = ALL_SEEDS.map(network);
    for (const net of nets) {
      for (const node of net.nodes) {
        if (node.kind === 'dead-end') expect(frameGap(node)).withContext(`${net.seed} ${node.id}`).toBeGreaterThan(100);
        if (node.kind === 'portal') expect(frameGap(node)).toBe(0);
      }
    }
    const lineEnds = nets.flatMap(net => net.edges.filter(edge => edge.role === 'grid' || edge.role === 'collector')
      .flatMap(edge => [edge.from, edge.to].map(id => net.nodes.find(node => node.id === id)!)).filter(node => node.degree === 1));
    expect(lineEnds.some(node => node.kind === 'portal')).toBeTrue();
  });

  it('terminates extra arms on the roundabout ring and keeps one circulation', () => {
    const nets = ALL_SEEDS.map(network);
    expect(nets.some(net => ringNodes(net).length > 4)).toBeTrue();
    for (const net of nets) {
      const ring = ringNodes(net);
      expect(ring.length).toBeLessThanOrEqual(6);
      expect(validateStreetNetwork(net)).toEqual([]);
      const next = new Map(net.edges.filter(edge => edge.role === 'roundabout').map(edge => [edge.from, edge.to] as const));
      const visited = new Set<string>();
      for (let id = ring[0]!.id; !visited.has(id); id = next.get(id)!) visited.add(id);
      expect(visited.size).withContext(net.seed).toBe(ring.length);
      expect(ring.every(node => node.degree >= 3)).withContext(net.seed).toBeTrue();
    }
  });

  it('reports a node moved next to its neighbour', () => {
    const net = network(MAIN_SEEDS[0]!);
    const edge = net.edges[0]!;
    const target = net.nodes.find(node => node.id === edge.to)!;
    const moved: StreetNetwork = {
      ...net,
      nodes: net.nodes.map(node => node.id === edge.from ? { ...node, x: target.x + 500, z: target.z } : node),
    };
    const kinds = validateStreetNetwork(moved).map(violation => violation.kind);
    expect(kinds.includes('short-segment') || kinds.includes('duplicate-node')).toBeTrue();
  });

  it('reports a non-integer sagitta', () => {
    const net = network(MAIN_SEEDS[0]!);
    const broken: StreetNetwork = { ...net, edges: net.edges.map((edge, i) => i === 0 ? { ...edge, sagittaCm: edge.sagittaCm + 0.5 } : edge) };
    expect(validateStreetNetwork(broken).map(violation => violation.kind)).toContain('non-integer');
  });

  it('reports crossing edges', () => {
    const net = tiny({ a: [-5000, 0], b: [5000, 0], c: [0, -5000], d: [0, 5000] }, [['e0', 'a', 'b'], ['e1', 'c', 'd']]);
    expect(kindsOf(validateStreetNetwork(net))).toContain('crossing');
  });

  it('reports a crossing between edges that share a node', () => {
    const net = tiny({ a: [0, 0], b: [10000, 0], c: [0, 5000] }, [['e0', 'a', 'b'], ['e1', 'a', 'c', { s: -4000 }]]);
    const clean = tiny({ a: [0, 0], b: [10000, 0], c: [0, 5000] }, [['e0', 'a', 'b'], ['e1', 'a', 'c']]);
    expect(kindsOf(validateStreetNetwork(clean))).not.toContain('crossing');
    expect(kindsOf(validateStreetNetwork(net))).toContain('crossing');
  });

  it('reports an acute angle at a shared node', () => {
    const net = tiny({ o: [0, 0], a: [8000, 0], b: [7518, 2736] }, [['e0', 'o', 'a'], ['e1', 'o', 'b']]);
    expect(kindsOf(validateStreetNetwork(net))).toContain('acute-angle');
  });

  it('reports a tight radius', () => {
    const net = tiny({ a: [0, 0], b: [6000, 0] }, [['e0', 'a', 'b', { s: 2900 }]]);
    expect(kindsOf(validateStreetNetwork(net))).toContain('tight-radius');
  });

  it('reports a kink on a bend node', () => {
    const net = tiny({ a: [-6000, 0], b: [0, 0], c: [6000, 3000] }, [['e0', 'a', 'b', { stroke: 'x' }], ['e1', 'b', 'c', { stroke: 'x' }]]);
    expect(kindsOf(validateStreetNetwork(net))).toContain('kink');
  });

  it('reports a disconnected network', () => {
    const net = tiny({ a: [0, 0], b: [6000, 0], c: [0, 9000], d: [6000, 9000] }, [['e0', 'a', 'b'], ['e1', 'c', 'd']]);
    expect(kindsOf(validateStreetNetwork(net))).toContain('disconnected');
  });

  it('reports a one-way edge that dead-ends', () => {
    const net = tiny({ a: [0, 0], b: [6000, 0] }, [['e0', 'a', 'b', { oneWay: true }]]);
    expect(kindsOf(validateStreetNetwork(net))).toContain('one-way-dead-end');
  });

  it('derives per-class half widths with the sidewalk override', () => {
    expect(streetHalfWidthsCm('P1')).toEqual({ c: 297, b: 440, m: 0 });
    expect(streetHalfWidthsCm('P2')).toEqual({ c: 450, b: 670, m: 0 });
    expect(streetHalfWidthsCm('P3')).toEqual({ c: 1380, b: 1680, m: 0 });
    expect(streetHalfWidthsCm('P4')).toEqual({ c: 1100, b: 1400, m: 200 });
  });

  it('reports parallel corridors that overlap away from a shared node', () => {
    const close = tiny({ a: [-5000, -3000], b: [5000, -3000], c: [-5000, -2000], d: [5000, -2000] }, [['e0', 'a', 'b'], ['e1', 'c', 'd']]);
    const apart = tiny({ a: [-5000, -3000], b: [5000, -3000], c: [-5000, 0], d: [5000, 0] }, [['e0', 'a', 'b'], ['e1', 'c', 'd']]);
    expect(kindsOf(validateStreetNetwork(close))).toContain('corridor-clearance');
    expect(kindsOf(validateStreetNetwork(apart))).not.toContain('corridor-clearance');
  });

  it('reports a dead-end whose cap pokes past the frame', () => {
    const near = tiny({ a: [10000, 0], b: [23500, 0] }, [['e0', 'a', 'b']]);
    const clear = tiny({ a: [10000, 0], b: [20000, 0] }, [['e0', 'a', 'b']]);
    expect(kindsOf(validateStreetNetwork(near))).toContain('corridor-clearance');
    expect(kindsOf(validateStreetNetwork(clear))).not.toContain('corridor-clearance');
  });
});
