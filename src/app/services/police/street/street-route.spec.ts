import { CONFIG } from '../../../models/constants';
import { buildStreetGeometry } from '../../../models/organic-street-geometry';
import { generateStreetNetwork } from '../../../models/organic-street-network';
import { buildStreetLaneGraph, type StreetLaneGraph } from '../../traffic/street/lane-graph';
import { linksOf, StreetRouteField } from './street-route';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', 'deadbeefdeadbeefdeadbeefdeadbeef'];
const TARGET_S = 5;
const EPS = 1e-6;

const graphs = new Map<string, StreetLaneGraph>();
function graphOf(seed: string): StreetLaneGraph {
  const cached = graphs.get(seed);
  if (cached) return cached;
  const generated = generateStreetNetwork(seed);
  if (generated.status !== 'ok') throw new Error(`${seed}: ${generated.status}`);
  const geometry = buildStreetGeometry(generated.network);
  if ('status' in geometry) throw new Error(`${seed}: ${geometry.reason}`);
  const built = buildStreetLaneGraph(generated.network, geometry);
  graphs.set(seed, built);
  return built;
}

function targetOf(graph: StreetLaneGraph): number {
  const { start } = linksOf(graph);
  const lanes = graph.paths.filter(p => p.kind === 'lane');
  return lanes.reduce((best, p) => start[p.id + 1]! - start[p.id]! > start[best.id + 1]! - start[best.id]! ? p : best).id;
}

describe('street route field', () => {
  it('refreshes pursuit times when a streamed lane reuses a path id', () => {
    const source = graphOf(MAIN_SEEDS[0]!);
    const lane = (length: number) => ({
      ...source.paths[0]!, id: 0, length, xs: Float64Array.of(0, length),
      cum: Float64Array.of(0, length), curv: Float64Array.of(0), angle: Float64Array.of(0, 0),
      succ: Int32Array.of(1),
    });
    const target = { ...lane(10), id: 1, succ: new Int32Array(0) };
    const graph = { ...source, paths: [lane(20), target], version: 1 };
    const field = new StreetRouteField(graph, CONFIG.VEHICLES.interceptor);
    field.build(1, 0);
    const before = field.cost[0]!;
    expect(before).toBeGreaterThan(0);
    field.build(1, 0);
    expect(field.cost[0]).toBe(before);
    graph.paths[0] = lane(40);
    graph.version++;
    field.build(1, 0);
    expect(field.cost[0]).toBeCloseTo(before * 2);
    field.invalidate();
    field.build(1, 0);
    expect(field.next(0)).toBe(1);
    expect(field.cost[0]).toBeCloseTo(before * 2);
  });

  it('eases braking only after the tight part of a connector', () => {
    const graph = graphOf(MAIN_SEEDS[0]!);
    const lane = { ...graph.paths[0]!, id: 0, kind: 'connector' as const, ring: null, length: 20,
      cum: Float64Array.of(0, 15, 20), angle: Float64Array.of(0, 1.5, 1.55), curv: Float64Array.of(0.1, 0.1) };
    const field = new StreetRouteField({ ...graph, paths: [lane] }, CONFIG.VEHICLES.interceptor);
    expect(field.pursuitCurvature(lane, 0)).toBeCloseTo(0.1);
    expect(field.pursuitCurvature(lane, 1)).toBeCloseTo(0.08);
    lane.angle[2] = 2;
    expect(field.pursuitCurvature(lane, 1)).toBeCloseTo(0.1);
  });

  it('releases the bend limit on the straight portion of a lane', () => {
    const graph = graphOf(MAIN_SEEDS[0]!);
    const lane = { ...graph.paths[0]!, id: 0, kind: 'lane' as const,
      cum: Float64Array.of(0, 6, 12), angle: Float64Array.of(0, 0.6, 0.6), curv: Float64Array.of(0.1, 0.05) };
    const field = new StreetRouteField({ ...graph, paths: [lane] }, CONFIG.VEHICLES.interceptor);
    expect(field.pursuitCurvature(lane, 0)).toBeCloseTo(0.1);
    expect(field.pursuitCurvature(lane, 1)).toBe(0);
  });

  it('chooses a longer open route when a tighter shortcut costs more time', () => {
    const graph = graphOf(MAIN_SEEDS[0]!);
    const make = (id: number, length: number, curvature: number, successors: number[]) => ({
      ...graph.paths[0]!, id, length, angle: Float64Array.of(0, length * curvature), xs: Float64Array.of(0, length), cum: Float64Array.of(0, length),
      curv: Float64Array.of(curvature), succ: Int32Array.from(successors),
    });
    const fork = { ...graph, paths: [make(0, 10, 0, [1, 2]), make(1, 18, 0.13, [3]),
      make(2, 32, 0, [3]), make(3, 10, 0, [])] };
    const pursuit = new StreetRouteField(fork, CONFIG.VEHICLES.interceptor), distance = new StreetRouteField(fork);
    for (const field of [pursuit, distance]) field.build(3, 0);
    expect(distance.next(0)).toBe(1);
    expect(pursuit.next(0)).toBe(2);
  });

  for (const seed of MAIN_SEEDS) {
    describe(seed, () => {
      it('caches the predecessor links per graph', () => {
        const graph = graphOf(seed);
        expect(linksOf(graph)).toBe(linksOf(graph));
        expect(linksOf(graph).from.length).toBe(graph.paths.reduce((n, p) => n + p.succ.length, 0));
      });

      it('stores a finite curvature per segment, flat on lanes and bent on connectors', () => {
        const graph = graphOf(seed);
        const field = new StreetRouteField(graph);
        let flat = 0, bent = 0;
        for (const path of graph.paths) {
          for (let k = 0; k < path.xs.length - 1; k++) {
            const c = field.curvature(path.id, k);
            expect(Number.isFinite(c)).toBeTrue();
            if (path.kind === 'lane' && c < 1e-3) flat++;
            if (path.kind === 'connector' && c > 0.01) bent++;
          }
        }
        expect(linksOf(graph).segCurv.length).toBe(graph.paths.reduce((n, p) => n + p.xs.length - 1, 0));
        expect(flat).toBeGreaterThan(0);
        expect(bent).toBeGreaterThan(0);
      });

      it('picks a successor and keeps cost[p] = length + cost[next]', () => {
        const graph = graphOf(seed);
        const field = new StreetRouteField(graph);
        const target = targetOf(graph);
        field.build(target, TARGET_S);
        expect(field.cost[target]).toBe(TARGET_S);
        let checked = 0;
        for (const path of graph.paths) {
          if (path.id === target || !isFinite(field.cost[path.id]!)) continue;
          const next = field.next(path.id);
          expect(Array.from(path.succ)).toContain(next);
          expect(Math.abs(field.cost[path.id]! - (path.length + field.cost[next]!))).toBeLessThan(EPS);
          checked++;
        }
        expect(checked).toBeGreaterThan(graph.paths.length / 2);
      });

      it('reaches the target by following next from every reachable path', () => {
        const graph = graphOf(seed);
        const field = new StreetRouteField(graph);
        const target = targetOf(graph);
        field.build(target, TARGET_S);
        for (const path of graph.paths) {
          if (!isFinite(field.cost[path.id]!)) continue;
          let at = path.id, hops = 0;
          while (at !== target && hops++ <= graph.paths.length) at = field.next(at);
          expect(at).withContext(`from ${path.id}`).toBe(target);
        }
      });

      it('rebuilds with a new sequence number and answers -1 where nothing is reachable', () => {
        const graph = graphOf(seed);
        const field = new StreetRouteField(graph);
        const target = targetOf(graph);
        field.build(target, TARGET_S);
        const seq = field.seq;
        field.build(target, TARGET_S);
        expect(field.seq).toBe(seq + 1);
        const dead = graph.paths.find(p => !isFinite(field.cost[p.id]!) && p.succ.length > 0 && p.succ.every(q => !isFinite(field.cost[q]!)));
        if (dead) expect(field.next(dead.id)).toBe(-1);
      });
    });
  }
});
