import { TRAFFIC_CYCLE_TICKS, TRAFFIC_TICK, TrafficReservations, trafficFootprint } from './traffic-reservations';
import { cellKey, type StreetPath, type StreetTileLanes } from './lane-graph';
import { makeTrafficSlots, sampleTrafficSlot } from './traffic-timeline';

function lane(id: number, fx: number, fz: number): StreetPath {
  const angle = Math.atan2(fx, fz);
  const empty = new Int32Array();
  return {
    id, kind: 'lane', edgeId: String(id), junction: -1, rank: 0,
    xs: Float64Array.of(-30 * fx, -fx, 30 * fx), zs: Float64Array.of(-30 * fz, -fz, 30 * fz),
    ys: new Float64Array(3), cum: Float64Array.of(0, 29, 60),
    fx: Float64Array.of(fx, fx, fx), fz: Float64Array.of(fz, fz, fz),
    angle: Float64Array.of(angle, angle, angle), level: 0, speedLimit: 8, length: 60, ring: null,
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

  it('parks the starter vehicles by the outer lanes on their respective sides', () => {
    const paths = [3.45, 10.35, -3.45, -10.35].map((z, id): StreetPath => ({
      ...lane(id, Math.sign(z), 0), edgeId: 'arterial', zs: Float64Array.of(z, z, z),
    }));
    const lanes: StreetTileLanes = {
      graph: { paths, buckets: new Map([[cellKey(0, 0), Int32Array.of(0, 1, 2, 3)]]), junctions: [] },
      flags: new Uint8Array(4),
      keys: ['0', '1', '2', '3'],
    };
    const parked = makeTrafficSlots('arterial', 0, 0, lanes, { x: 0, z: 0, angle: -Math.PI / 2 })
      .filter(slot => slot.speed === 0);
    expect(parked.map(slot => slot.type)).toEqual(['pickup', 'truck']);
    expect(sampleTrafficSlot(parked[0]!, 'pickup', 0)?.z).toBeGreaterThan(10.35);
    expect(sampleTrafficSlot(parked[1]!, 'truck', 0)?.z).toBeLessThan(-10.35);
  });
});
