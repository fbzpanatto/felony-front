import { buildStreetGeometry, type StreetGeometry } from '../../../models/organic-street-geometry';
import { generateStreetNetwork, streetEdgeSamples, type StreetNetwork, type StreetPointCm } from '../../../models/organic-street-network';
import type { RiverSpan } from '../../../models/world-bridges';
import { buildStreetLaneGraph, type StreetLaneGraph } from './lane-graph';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
const JOIN_TOLERANCE_M = 0.01;
const DRIVABLE_SHARE = 0.99;
const PORTAL_REACH_M = 20;
const MAX_TURN_RAD_PER_M = 0.5;
const MIN_TURN_SPAN_M = 0.5;

interface Fixture { readonly network: StreetNetwork; readonly geometry: StreetGeometry; readonly graph: StreetLaneGraph }

const fixtures = new Map<string, Fixture>();
function fixture(seed: string): Fixture {
  const cached = fixtures.get(seed);
  if (cached) return cached;
  const generated = generateStreetNetwork(seed);
  if (generated.status !== 'ok') throw new Error(`${seed}: ${generated.status}`);
  const geometry = buildStreetGeometry(generated.network);
  if ('status' in geometry) throw new Error(`${seed}: ${geometry.reason}`);
  const built = { network: generated.network, geometry, graph: buildStreetLaneGraph(generated.network, geometry) };
  fixtures.set(seed, built);
  return built;
}

function inRing(x: number, z: number, ring: readonly StreetPointCm[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

describe('street lane graph', () => {
  for (const seed of MAIN_SEEDS) {
    describe(seed, () => {
      it('carries level 0 and a deck height per vertex, lifted only under a river span', () => {
        const { network, geometry, graph } = fixture(seed);
        for (const path of graph.paths) {
          expect(path.level).toBe(0);
          expect(path.ys.length).toBe(path.xs.length);
          expect(path.ys.every(y => y === 0)).toBeTrue();
        }
        const lane = graph.paths.find(path => path.kind === 'lane' && path.length > 30)!;
        const last = lane.xs.length - 1;
        const chain = [{ x: lane.xs[0]!, z: lane.zs[0]! }, { x: lane.xs[last]!, z: lane.zs[last]! }];
        const length = Math.hypot(chain[1]!.x - chain[0]!.x, chain[1]!.z - chain[0]!.z);
        const span: RiverSpan = { chain, cum: [0, length], s0: 2, s1: length, halfWidthM: 8, crestM: 0.8, box: { minX: -1e6, maxX: 1e6, minZ: -1e6, maxZ: 1e6 } };
        const lifted = buildStreetLaneGraph(network, geometry, [span]).paths;
        expect(lifted.length).toBe(graph.paths.length);
        expect(lifted.some(path => path.ys.some(y => y > 0))).toBeTrue();
        for (const path of lifted) expect(path.ys.every(y => y >= 0 && y <= 0.8 + 1e-9)).toBeTrue();
      });

      it('joins every path to its successors within a centimetre', () => {
        const { paths } = fixture(seed).graph;
        for (const path of paths) {
          for (const next of path.succ) {
            const to = paths[next]!;
            expect(Math.hypot(to.xs[0]! - path.xs[path.xs.length - 1]!, to.zs[0]! - path.zs[path.zs.length - 1]!)).toBeLessThan(JOIN_TOLERANCE_M);
          }
        }
      });

      it('never kinks a connector tighter than a 2 m radius', () => {
        for (const path of fixture(seed).graph.paths) {
          if (path.kind !== 'connector') continue;
          for (let k = 0; k + 1 < path.angle.length; k++) {
            const span = Math.max(MIN_TURN_SPAN_M, path.cum[k + 1]! - path.cum[k]!);
            expect(Math.abs(path.angle[k + 1]! - path.angle[k]!) / span).withContext(`path ${path.id} seg ${k}`).toBeLessThan(MAX_TURN_RAD_PER_M);
          }
        }
      });

      it('only ends at map portals and always offers a way on elsewhere', () => {
        const { network, graph } = fixture(seed);
        const portals = network.nodes.filter(node => node.kind === 'portal');
        for (const path of graph.paths) {
          expect(path.terminal).toBe(path.succ.length === 0);
          expect(path.prefer.length > 0 || path.terminal).toBeTrue();
          if (!path.terminal) continue;
          const x = path.xs[path.xs.length - 1]!, z = path.zs[path.zs.length - 1]!;
          expect(portals.some(node => Math.hypot(node.x / 100 - x, node.z / 100 - z) < PORTAL_REACH_M)).toBeTrue();
        }
      });

      it('never prefers a dead-end or portal bound successor when another exists', () => {
        const { paths } = fixture(seed).graph;
        for (const path of paths) {
          const open = Array.from(path.succ).filter(id => !paths[id]!.deadBound);
          if (open.length === 0) continue;
          expect(Array.from(path.prefer).sort()).toEqual(open.sort());
        }
      });

      it('keeps two-way lanes on the driver\'s right', () => {
        const { network, graph } = fixture(seed);
        let checked = 0;
        for (const path of graph.paths) {
          const edge = network.edges.find(candidate => candidate.id === path.edgeId);
          if (path.kind !== 'lane' || !edge || edge.oneWay) continue;
          const mid = path.fx.length >> 1;
          const x = path.xs[mid]! * 100, z = path.zs[mid]! * 100;
          const centre = streetEdgeSamples(network, edge).reduce((best, point) => Math.hypot(point.x - x, point.z - z) < Math.hypot(best.x - x, best.z - z) ? point : best);
          expect(path.fx[mid]! * (z - centre.z) - path.fz[mid]! * (x - centre.x)).toBeGreaterThan(0);
          checked++;
        }
        expect(checked).toBeGreaterThan(0);
      });

      it('turns a dead end around with its U-turn only', () => {
        const { network, graph } = fixture(seed);
        for (const node of network.nodes.filter(candidate => candidate.kind === 'dead-end')) {
          const arrivals = graph.paths.filter(path => path.kind === 'lane'
            && Math.hypot(path.xs[path.xs.length - 1]! - node.x / 100, path.zs[path.zs.length - 1]! - node.z / 100) < 6);
          expect(arrivals.length).toBeGreaterThan(0);
          for (const lane of arrivals) {
            expect(lane.succ.length).toBe(1);
            expect(graph.paths[lane.succ[0]!]!.kind).toBe('uturn');
          }
        }
      });

      it('circulates the roundabout counter-clockwise seen from above with the island on the driver\'s left', () => {
        const { network, graph } = fixture(seed);
        const { center } = network.features.roundabout;
        const ring = graph.paths.filter(path => path.ring);
        expect(ring.length).toBeGreaterThan(1);
        let sweep = 0;
        for (const path of ring) {
          const mid = path.fx.length >> 1;
          expect(path.ring!.sweep).toBeLessThan(0);
          expect(path.fx[mid]! * (center.z / 100 - path.zs[mid]!) - path.fz[mid]! * (center.x / 100 - path.xs[mid]!)).toBeLessThan(0);
          expect(graph.paths[path.ringPrev]!.ring).not.toBeNull();
          sweep += path.ring!.sweep;
        }
        expect(sweep).toBeCloseTo(-Math.PI * 2, 6);
      });

      it('keeps its paths on drivable surface', () => {
        const { geometry, graph } = fixture(seed);
        const surfaces = geometry.surfaces.filter(surface => surface.kind === 'carriageway' || surface.kind === 'junction' || surface.kind === 'cap');
        let total = 0, drivable = 0;
        for (const path of graph.paths) {
          for (let k = 0; k < path.xs.length; k++) {
            const x = path.xs[k]! * 100, z = path.zs[k]! * 100;
            total++;
            if (surfaces.some(surface => inRing(x, z, surface.outer) && !surface.holes.some(hole => inRing(x, z, hole)))) drivable++;
          }
        }
        expect(drivable / total).toBeGreaterThanOrEqual(DRIVABLE_SHARE);
      });

      it('builds the same graph every time', () => {
        const { network, geometry, graph } = fixture(seed);
        const again = buildStreetLaneGraph(network, geometry);
        expect(again.paths.length).toBe(graph.paths.length);
        graph.paths.forEach((path, i) => {
          const twin = again.paths[i]!;
          expect(twin.length).toBe(path.length);
          expect(Array.from(twin.succ)).toEqual(Array.from(path.succ));
          expect(Array.from(twin.conflicts)).toEqual(Array.from(path.conflicts));
          expect(Array.from(twin.xs)).toEqual(Array.from(path.xs));
        });
      });
    });
  }
});
