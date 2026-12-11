import { planRegion, regionAtPosition, RegionPlan, sharedRegionPortal } from './regional-plan';

const SEEDS = [
  '00000000000000000000000046474734',
  '00000000000000000000000046474735',
  '00000000000000000000000046474736',
  '00000000000000000000000046474737',
];
type Edge = RegionPlan['edges'][number];
type Point = Edge['points'][number];

function reachable(edges: readonly Edge[], origin: string, reverse: boolean): Set<string> {
  const graph = new Map<string, string[]>();
  const add = (a: string, b: string) => {
    const adjacent = graph.get(a) ?? [];
    adjacent.push(b);
    graph.set(a, adjacent);
  };
  for (const { from, to, directions } of edges) {
    if (directions !== 'reverse') reverse ? add(to, from) : add(from, to);
    if (directions !== 'forward') reverse ? add(from, to) : add(to, from);
  }
  const seen = new Set([origin]);
  const queue = [origin];
  for (const node of queue) {
    for (const to of graph.get(node) ?? []) {
      if (seen.has(to)) continue;
      seen.add(to);
      queue.push(to);
    }
  }
  return seen;
}

function orient(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
}

function equal(a: Point, b: Point): boolean {
  return a.x === b.x && a.z === b.z;
}

function contains(a: Point, b: Point, p: Point): boolean {
  return orient(a, b, p) === 0
    && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x)
    && p.z >= Math.min(a.z, b.z) && p.z <= Math.max(a.z, b.z);
}

function assertIntersections(plan: RegionPlan): void {
  const nodes = new Map(plan.nodes.map(n => [n.id, n]));
  const segments = plan.edges.flatMap(edge => edge.points.slice(1).map((b, index) => ({
    edge, index, a: edge.points[index], b,
  })));
  for (const [i, { edge, index, a, b }] of segments.entries()) {
    expect(Math.hypot(b.x - a.x, b.z - a.z)).toBeGreaterThan(36);
    for (const other of segments.slice(i + 1)) {
      const { a: c, b: d } = other;
      const crossing = orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0;
      if (crossing) fail(`Roads intersect without a node: ${edge.id}, ${other.edge.id}`);
      const touching = [a, b, c, d].filter(p => contains(a, b, p) && contains(c, d, p));
      if (!touching.length) continue;
      const [p] = touching;
      expect(touching.every(q => equal(p, q))).withContext(`Coincident road overlap: ${edge.id}`).toBeTrue();
      if (edge === other.edge && other.index === index + 1) continue;
      const shared = [edge.from, edge.to].filter(node => node === other.edge.from || node === other.edge.to);
      expect(shared.some(node => equal(nodes.get(node)!, p))).withContext(`Missing junction: ${edge.id}`).toBeTrue();
    }
  }
}

describe('seeded regional planning', () => {
  it('addresses centered 80 m chunk groups and rejects unsupported input', () => {
    expect(regionAtPosition(-40, -40)).toEqual({ i: 0, j: 0 });
    expect(regionAtPosition(-40.001, 599.999)).toEqual({ i: -1, j: 0 });
    expect(regionAtPosition(600, -680)).toEqual({ i: 1, j: -1 });
    expect(regionAtPosition(-680.001, -0)).toEqual({ i: -2, j: 0 });
    expect(() => regionAtPosition(Infinity, 0)).toThrowError(RangeError);
    expect(() => planRegion(SEEDS[0], { i: 0.5, j: 0 })).toThrowError(RangeError);
    expect(() => planRegion('bad seed', { i: 0, j: 0 })).toThrowError(RangeError);
  });

  it('hands identical portal and centerline tangents to both neighboring regions', () => {
    const [seed] = SEEDS;
    const region = { i: -1, j: -1 };
    const a = planRegion(seed, region);
    for (const next of [{ i: 0, j: -1 }, { i: -1, j: 0 }, { i: -2, j: -1 }, { i: -1, j: -2 }]) {
      const portal = sharedRegionPortal(seed, region, next)!;
      const b = planRegion(seed, next);
      expect(portal).toEqual(sharedRegionPortal(seed, next, region)!);
      for (const plan of [a, b]) {
        expect(plan.portals.find(p => p.id === portal.id)).toEqual(portal);
        const edge = plan.edges.find(e => e.from === portal.id)!;
        const [start, inside] = edge.points;
        const sign = plan.coord.i === portal.owner.i && plan.coord.j === portal.owner.j ? -1 : 1;
        expect(start).toEqual({ x: portal.x, z: portal.z });
        expect(inside.x - start.x).toBe(portal.tangent.x === 0 ? 0 : sign * Math.abs(inside.x - start.x));
        expect(inside.z - start.z).toBe(portal.tangent.z === 0 ? 0 : sign * Math.abs(inside.z - start.z));
        expect(Math.abs(inside.x - start.x) + Math.abs(inside.z - start.z)).toBeGreaterThan(0);
        expect(edge.profile).toBe(portal.profile);
        expect(edge.directions).toBe('both');
      }
    }
    expect(sharedRegionPortal(seed, region, { i: 0, j: 0 })).toBeNull();
    expect(sharedRegionPortal(seed, region, region)).toBeNull();
    expect(a.portals.every(p => !((p.x + 40) % 80 === 0 && (p.z + 40) % 80 === 0))).toBeTrue();
  });

  it('reproduces plans in reverse and concurrent order across an extent over 10 km in both axes', async () => {
    const [seed] = SEEDS;
    const coords = Array.from({ length: 17 }, (_, index) => ({ i: index - 8, j: index - 8 }));
    const plans = coords.map(coord => planRegion(seed, coord));
    const latest = await Promise.all([...coords].reverse().map(async coord => planRegion(seed, coord)));
    expect(plans).toEqual(latest.reverse());
    expect(plans.every(plan => plan.nodes.length <= 25 && plan.edges.length <= 32
      && plan.districts.length === 4 && plan.landmarks.length === 4)).toBeTrue();
    const far = planRegion(seed, { i: 0x7fffffff, j: -0x80000000 });
    expect(far.portals.length).toBe(2);
    expect(far.water).toBeNull();
    expect(far.nodes.every(node => Number.isSafeInteger(node.x) && Number.isSafeInteger(node.z))).toBeTrue();
  });

  it('keeps the combined arterial, district and one-way network strongly connected', () => {
    for (const seed of SEEDS) {
      const plans = Array.from({ length: 25 }, (_, k) => planRegion(seed, {
        i: k % 5 - 2, j: Math.floor(k / 5) - 2,
      }));
      const edges = plans.flatMap(plan => plan.edges);
      const nodes = new Set(plans.flatMap(plan => plan.nodes.map(n => n.id)));
      const home = plans[0].landmarks.find(landmark => landmark.kind === 'home')!;
      expect(reachable(edges, home.accessNodeId, false)).toEqual(nodes);
      expect(reachable(edges, home.accessNodeId, true)).toEqual(nodes);
      for (const plan of plans) {
        for (const poi of plan.landmarks) {
          expect(plan.districts.some(d => d.id === poi.districtId && d.accessNodeId === poi.accessNodeId)).toBeTrue();
        }
      }
    }
  });

  it('varies topology, direction, district mix and landmark attachment across benchmark seeds', () => {
    const planRows = SEEDS.map(seed => Array.from({ length: 9 }, (_, index) => (
      planRegion(seed, { i: index % 3 - 1, j: Math.floor(index / 3) - 1 })
    )));
    const structure = planRows.map(row => JSON.stringify(row.map(plan => plan.edges.map(({ from, to }) => [from, to]))));
    expect(new Set(structure).size).toBe(SEEDS.length);
    const oneWay = planRows.flat(2).flatMap(plan => plan.edges.map(e => e.directions));
    expect(oneWay).toContain('forward');
    expect(oneWay).toContain('reverse');
    expect(new Set(planRows.map(row => JSON.stringify(row.map(plan => plan.districts.map(d => d.use))))).size).toBe(SEEDS.length);
    const homes = planRows.map(row => row.map(plan => plan.landmarks.find(p => p.kind === 'home')!.accessNodeId).join());
    expect(new Set(homes).size).toBe(SEEDS.length);
    const placements = planRows.flat().map(plan => plan.landmarks.map(poi => poi.kind).join());
    expect(new Set(placements).size).toBeGreaterThan(12);
  });

  it('keeps roads planar and reserves water only with matching sides and one protected crossing', () => {
    let reservations = 0;
    for (const seed of SEEDS) {
      for (let index = -3; index <= 3; index++) {
        const plan = planRegion(seed, { i: index, j: index });
        assertIntersections(plan);
        if (!plan.water) continue;
        reservations++;
        const water = plan.water;
        const east = planRegion(seed, { i: index + 1, j: index }).water!;
        expect(east.id).toBe(water.id);
        expect(east.minZ).toBe(water.minZ);
        expect(east.maxZ).toBe(water.maxZ);
        expect(water.maxX).toBe(east.minX);
        const edgesCrossingWater = plan.edges.filter(edge => edge.points.some((a, i) => {
          const b = edge.points[i + 1];
          return b && Math.min(a.z, b.z) < water.maxZ && Math.max(a.z, b.z) > water.minZ;
        }));
        expect(edgesCrossingWater.map(edge => edge.id)).toEqual([water.crossing.roadId]);
        const [a, b] = edgesCrossingWater[0].points;
        expect(a.x).toBe(water.crossing.x);
        expect(b.x).toBe(a.x);
        expect(a.z).toBeLessThan(water.minZ);
        expect(b.z).toBeGreaterThan(water.maxZ);
      }
    }
    expect(reservations).toBeGreaterThan(0);
  });
});
