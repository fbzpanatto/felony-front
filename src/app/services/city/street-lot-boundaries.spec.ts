import { Vector2 } from 'three';
import { districtCellAt } from '../../models/organic-district-geometry';
import type { StreetCity } from '../../models/organic-street-city';
import type { BlockFace } from '../../models/organic-street-geometry';
import { lotBoundaryContainsSolid, StreetLotContact, streetLotBoundaries } from './street-lot-boundaries';

function rect(minX: number, minZ: number, maxX: number, maxZ: number) {
  return [[minX, minZ], [maxX, minZ], [maxX, maxZ], [minX, maxZ]].map(([x, z]) => ({ x: x * 100, z: z * 100 }));
}

describe('street lot boundaries', () => {
  it('opens a local street across chunk seams and blocks its shoulders', () => {
    const face: BlockFace = { id: 'block', outer: rect(30, -15, 53, 15), area2: 13800000, runs: [] };
    const city = { geometry: { faces: [face] }, parcels: { lots: [] } } as unknown as Pick<StreetCity, 'geometry' | 'parcels'>;
    const build = streetLotBoundaries(city, new Map([['block', {
      road: rect(27, -2, 56, 2), walk: rect(30, -3, 53, 3), gates: [{ x: 3000, z: 0 }, { x: 5300, z: 0 }],
    }]]));
    let next = build.next();
    while (!next.done) next = build.next();
    const boundaries = next.value;
    const origin = { x: 40, z: 0 };
    expect(lotBoundaryContainsSolid(boundaries, { x: 0, z: -7, hw: 2, hd: 1, yaw: 0.7 }, origin)).toBeTrue();
    expect(lotBoundaryContainsSolid(boundaries, { x: 0, z: -4, hw: 2, hd: 8 }, origin)).toBeFalse();
    expect(lotBoundaryContainsSolid(boundaries, { x: 0, z: -4, hw: 2, hd: 1 }, origin)).toBeFalse();
    expect(lotBoundaryContainsSolid(boundaries, { x: -9, z: -7, hw: 2, hd: 1, yaw: 0.7 }, origin)).toBeFalse();

    const contact = new StreetLotContact();
    const probe = new Vector2(), normal = new Vector2();
    function collide(x: number, z: number): Vector2 | null {
      contact.reset();
      const { i, j } = districtCellAt({ x, z });
      for (const boundary of boundaries.get(`${i},${j}`) ?? []) contact.test(boundary, x, z, 0.5);
      return contact.apply(probe.set(x, z), normal);
    }

    for (const x of [29, 30, 39.9, 40.1, 53, 54]) expect(collide(x, 0)).toBeNull();
    expect(collide(39.9, 3.2)).toBe(normal);
    expect(probe.y).toBeCloseTo(2.5, 6);
    expect(normal.y).toBe(-1);
    expect(collide(40.1, -3.2)).toBe(normal);
    expect(probe.y).toBeCloseTo(-2.5, 6);
    expect(normal.y).toBe(1);
    expect(collide(29.7, 6)).toBe(normal);
    expect(probe.x).toBeCloseTo(29.5, 6);
  });
});
