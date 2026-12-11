import type { BlockFace, StreetSurface } from './organic-street-geometry';
import { ringsTouch, strictlyInside } from './organic-street-parcels';
import { courtyardPlots, localCourtyardStreet, streetCourtyard } from './organic-street-pockets';

describe('street courtyard', () => {
  const square = (x: number, z: number, size: number) => [
    { x, z }, { x: x + size, z }, { x: x + size, z: z + size }, { x, z: z + size },
  ];
  const outer = square(0, 0, 6000).map(({ x, z }) => ({ x, z: z * 2 }));
  const face: BlockFace = {
    id: 'block', outer, area2: 144000000,
    runs: [{ from: 0, to: 1, source: { kind: 'edge' } }],
  };
  const space = { id: 'lawn', faceId: face.id, kind: 'lawn' as const, outer, holes: [square(2500, 20, 1000)] };

  it('links opposite sides when a nearer gate would turn into the adjacent street', () => {
    const runs = outer.map((_, i) => ({ from: i, to: (i + 1) % outer.length, source: { kind: 'edge' as const } }));
    const court = streetCourtyard({ ...face, outer: square(0, 0, 6000), area2: 72000000, runs }, { ...space, holes: [square(600, 600, 100)] }, []);
    expect(court?.gates.map(g => g.z).sort((a, b) => a - b)).toEqual([0, 6000]);
  });

  it('reserves separated plots beside a passage only in large blocks', () => {
    const wide = square(0, 0, 10000);
    const block = { ...face, outer: wide, area2: 200000000 };
    const passage = { hub: { x: 5000, z: 5000 }, gates: [{ x: 5000, z: 0 }, { x: 5000, z: 10000 }] };
    const exclusion = square(5900, 2500, 1100);
    const plots = courtyardPlots(block, { ...space, outer: wide }, passage, [exclusion]);
    expect(plots.length).toBe(4);
    expect(plots.every(plot => Math.abs(plot.center.x - 5000) === 1220)).toBeTrue();
    expect(plots.some(plot => plot.center.x < 5000)).toBeTrue();
    plots.forEach(({ envelope }, index) => {
      expect(strictlyInside(envelope, wide)).toBeTrue();
      expect(ringsTouch(envelope, exclusion)).toBeFalse();
      expect(plots.slice(0, index).some(other => ringsTouch(envelope, other.envelope))).toBeFalse();
    });
    expect(courtyardPlots({ ...block, area2: 50000000 }, space, passage, [])).toEqual([]);
  });

  it('connects separate carriageways and places buildings outside the widened reserve', () => {
    const wide = square(0, 0, 10000);
    const block = { ...face, outer: wide, area2: 200000000, runs: [
      { from: 0, to: 1, source: { kind: 'edge' as const } },
      { from: 2, to: 3, source: { kind: 'edge' as const } },
    ] };
    const lawn = { ...space, outer: wide, holes: [square(500, 1000, 1200)] };
    const roads: StreetSurface[] = [-700, 10200].map((z, index) => ({
      id: String(index), ownerId: String(index), kind: 'carriageway', holes: [],
      outer: wide.map(point => ({ x: point.x, z: z + point.z / 20 })),
    }));
    const hub = { x: 5000, z: 5000 };
    const street = localCourtyardStreet(block, lawn, hub, [], roads);
    expect(street?.gates).toEqual([{ x: 5000, z: 0 }, { x: 5000, z: 10000 }]);
    expect(street?.road.some(point => point.z < 0)).toBeTrue();
    expect(street?.road.some(point => point.z > 10000)).toBeTrue();
    const plots = courtyardPlots(block, lawn, { hub, gates: [] }, [], street);
    expect(plots.length).toBe(6);
    expect(plots.every(plot => !ringsTouch(plot.envelope, street!.walk))).toBeTrue();
    expect(plots.every(plot => {
      const offset = Math.abs(plot.path.x - hub.x);
      return offset > 200 && offset < 290;
    })).toBeTrue();
    expect(localCourtyardStreet(block, lawn, hub, [square(4000, 4000, 2000)], roads)).toBeNull();
    expect(localCourtyardStreet(block, lawn, hub, [], roads.slice(0, 1))).toBeNull();
  });

  it('routes around an occupied frontage and skips an occupied center', () => {
    const courtyard = streetCourtyard(face, space, []);
    expect(courtyard?.hub).toEqual({ x: 3000, z: 6000 });
    expect(courtyard?.gates.length).toBe(1);
    expect(courtyard?.gates[0]?.x).not.toBe(3000);
    expect(streetCourtyard(face, space, [square(2700, 5700, 600)])).toBeNull();
  });
});
