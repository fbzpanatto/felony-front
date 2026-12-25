import { finish } from '../../traffic/street/lane-graph';
import { laneAhead, sameRoad } from './lane-ahead';
import { CorridorPoint } from './pursuit-corridor';

describe('lane ahead', () => {
  const lane = (id: number, xs: number[], zs: number[], kind: 'lane' | 'uturn' = 'lane') => finish({
    kind, edgeId: 'test', junction: -1, rank: 1, speedCap: 30, ring: null, xs, zs,
    tx: xs.map((x, k) => k ? x - xs[k - 1]! : xs[1]! - x), tz: zs.map((z, k) => k ? z - zs[k - 1]! : zs[1]! - z),
  }, id, [])!;
  const first = lane(0, [0, 0, 0], [0, 20, 40]), on = lane(1, [0, 0, 2], [40, 60, 80]);

  it('carries on over the cut where the road goes on', () => {
    const road = laneAhead(first, on), at = new CorridorPoint();
    expect(road.length).toBeCloseTo(first.length + on.length);
    expect(road.xs.length).toBe(road.cum.length);
    expect(road.fx.length).toBe(road.xs.length - 1);
    at.sample(road, 50, 3);
    expect(at.z).toBeCloseTo(50);
    expect((at.z - 40) * on.fx[0]! - at.x * on.fz[0]!).toBeCloseTo(3);
    expect(laneAhead(first, on)).toBe(road);
  });

  it('stops at a corner, a turn back and a dead end', () => {
    expect(laneAhead(first, lane(2, [0, 20], [40, 40]))).toBe(first);
    expect(laneAhead(first, lane(3, [0, 0], [40, 60], 'uturn'))).toBe(first);
    expect(laneAhead(first)).toBe(first);
  });

  it('treats the next piece as the same road only when the lane leads there', () => {
    const from = { ...first, succ: Int32Array.of(1) };
    expect(sameRoad(from, on)).toBeTrue();
    expect(sameRoad(on, first)).toBeFalse();
    expect(sameRoad(undefined, first)).toBeFalse();
  });
});
