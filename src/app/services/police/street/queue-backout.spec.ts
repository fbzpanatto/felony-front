import { Vehicle } from '../../../models/vehicle';
import { backoutHeading, backoutSide, civilianAtNose, easePast } from './queue-backout';
import { StreetCop } from './street-cop';
import type { StreetPassing } from './street-passing';
import { policeShove, SHOVE_SPEED, StreetShove } from './street-shove';

describe('a cruiser nose to nose with a stopped car', () => {
  function setup(x = 0, z = 5.5) {
    const sc = new StreetCop();
    sc.car = new Vehicle('police', 'interceptor', 0);
    sc.car.pos.set(0, 0);
    sc.passAngle = 0;
    const other = new Vehicle('traffic', 'sedan', 0);
    other.pos.set(x, z);
    other.angle = Math.PI;
    return { sc, other, aim: { x: 0, z: 0 } };
  }

  const passing = (open: (side: number) => boolean): StreetPassing => ({
    laneOpen: (_c: Vehicle, _x: number, _z: number, _dx: number, _dz: number, lx: number) => open(Math.sign(lx)) ? 1 : 0,
  }) as unknown as StreetPassing;

  it('sees the car ahead, and one at its corner only with a wider look', () => {
    const { sc, other } = setup();
    expect(civilianAtNose(sc.car, [other], 2.5)).toBe(other);
    other.pos.set((sc.car.spec.wid + other.spec.wid) / 2 + 0.3, 5);
    expect(civilianAtNose(sc.car, [other], 2.5)).toBeUndefined();
    expect(civilianAtNose(sc.car, [other], 2.5, 0.6)).toBe(other);
    other.pos.set(0, 14);
    expect(civilianAtNose(sc.car, [other], 2.5)).toBeUndefined();
  });

  it('leaves by the side away from the car, keeps the side begun, and avoids a wall', () => {
    const { sc, other } = setup(0.5);
    expect(backoutSide(sc, other, passing(() => true), 0)).toBe(-1);
    expect(backoutSide(sc, other, passing(() => true), 1)).toBe(1);
    expect(backoutSide(sc, other, passing(side => side > 0), -1)).toBe(1);
  });

  it('swings the nose out only when it cannot back straight', () => {
    const { sc } = setup();
    sc.escapeSide = 1;
    expect(backoutHeading(sc, false)).toBe(0);
    expect(backoutHeading(sc, true)).toBeGreaterThan(0.5);
  });

  it('turns out at a crawl, straightens beside the car and ends past it', () => {
    const { sc, other, aim } = setup();
    sc.escapeSide = -1;
    expect(easePast(sc, other, aim)).toBe(SHOVE_SPEED);
    expect(aim.x).toBeLessThan(-3);
    other.pos.set(3, 1);
    expect(easePast(sc, other, aim)).toBeGreaterThan(SHOVE_SPEED);
    expect(aim.x).toBeCloseTo(0, 6);
    other.pos.set(3, -6);
    expect(easePast(sc, other, aim)).toBe(0);
  });

  it('may touch the car it eases past, for a limited time', () => {
    const { sc, other } = setup();
    const shove = new StreetShove();
    sc.car.pursuing = true;
    shove.ease(other);
    shove.beginFrame(sc.car, 0.1);
    expect(policeShove(sc.car, other, 1)).toBeTrue();
    for (let t = 0; t < 3; t += 0.1) shove.beginFrame(sc.car, 0.1);
    expect(shove.easing).toBeUndefined();
    expect(policeShove(sc.car, other, 1)).toBeFalse();
  });
});
