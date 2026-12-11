import { TRAFFIC_CYCLE_TICKS, TRAFFIC_TICK, TrafficReservations, trafficFootprint } from './traffic-reservations';
import type { StreetPath, StreetTileLanes } from './lane-graph';
import { makeTrafficSlots, sampleTrafficSlot } from './traffic-timeline';

function lane(id: number, fx: number, fz: number): StreetPath {
  const angle = Math.atan2(fx, fz);
  const empty = new Int32Array();
  return {
    id, kind: 'lane', edgeId: String(id), junction: -1, rank: 0,
    xs: Float64Array.of(-30 * fx, 30 * fx), zs: Float64Array.of(-30 * fz, 30 * fz), ys: Float64Array.of(0, 0),
    cum: Float64Array.of(0, 60), fx: Float64Array.of(fx, fx), fz: Float64Array.of(fz, fz),
    angle: Float64Array.of(angle, angle), level: 0, speedLimit: 8, length: 60, ring: null,
    terminal: false, portalBound: false, deadBound: false, succ: empty, prefer: empty, conflicts: empty, rightOf: empty,
    zoneFrom: new Float64Array(), zoneTo: new Float64Array(), merge: -1, ringPrev: -1,
  };
}

describe('online street traffic', () => {
  it('reserves vehicle footprints at an intersection and allows a later passage', () => {
    const reservations = new TrafficReservations();
    const crossing = (x: number, y: number, angle: number) =>
      [trafficFootprint({ x, y, z: 0, angle }, 'sedan', 8)];
    expect(reservations.reserve(crossing(0, 0, 0), 0)).toBeTrue();
    expect(reservations.reserve(crossing(1, 0, Math.PI / 2), 0)).toBeFalse();
    expect(reservations.reserve(crossing(1, 0, Math.PI / 2), 1)).toBeTrue();
    expect(reservations.reserve(crossing(1, 5, Math.PI / 2), 0)).toBeTrue();
  });

  it('gives the browser and server the same moving cars on successive cycles', () => {
    const lanes: StreetTileLanes = {
      graph: { paths: [lane(0, 0, 1), lane(1, 1, 0)], buckets: new Map(), junctions: [] },
      flags: new Uint8Array(2),
      keys: ['0', '1'],
    };
    const first = makeTrafficSlots('crossing', 0, 0, lanes);
    const second = makeTrafficSlots('crossing', 0, 0, lanes);
    expect(first.length).toBeGreaterThan(1);
    for (const [index, slot] of first.entries()) {
      const id = '0:0:' + index;
      const seconds = slot.phase + 2;
      const pose = sampleTrafficSlot(slot, id, seconds);
      expect(pose?.speed).toBeGreaterThan(0);
      expect(pose).toEqual(sampleTrafficSlot(second[index]!, id, seconds + TRAFFIC_CYCLE_TICKS * TRAFFIC_TICK));
    }
  });
});
