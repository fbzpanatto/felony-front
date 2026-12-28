import { Vehicle } from '../../../models/vehicle';
import type { PoliceContext } from '../model';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { StreetWake } from './street-wake';
import { StreetWallSight } from './street-wall-sight';

describe('the line the player drove', () => {
  function setup(line: (z: number) => number = () => 0, half = Infinity) {
    const sc = new StreetCop();
    sc.car = new Vehicle('police', 'interceptor', 0);
    sc.car.speed = 25;
    sc.car.vel.set(0, 25);
    sc.mode = 'chase';
    const player = new Vehicle('player', 'sedan', 0);
    player.vel.set(0, 30);
    const wake = new StreetWake();
    for (let z = -10; z <= 160; z++) {
      player.pos.set(line(z), z);
      wake.record(player);
    }
    const ctx: PoliceContext = { player, playerBaseTop: 40, time: 1, heat: 3 };
    const city = { isOnRoad: (x: number) => Math.abs(x) < half, collideBuildings: () => null };
    const walls = new StreetWallSight(city);
    spyOn(walls, 'blocked').and.returnValue(false);
    const nav = { paths: [], chaseCap: () => 45, railSpeed: () => 45 } as unknown as StreetNavigation;
    const aim = { x: 0, z: 0 };
    const other = (x: number, z: number, speed: number): Vehicle => {
      const v = new Vehicle('traffic', 'sedan', 0);
      v.pos.set(x, z);
      v.vel.set(0, speed);
      v.speed = Math.abs(speed);
      v.angle = speed < 0 ? Math.PI : 0;
      return v;
    };
    const drive = (...neighbors: Vehicle[]): boolean => wake.join(sc, ctx) && wake.drive(sc, ctx, nav, neighbors, walls, city, aim);
    return { sc, player, ctx, aim, other, drive, walls };
  }

  it('is followed at full speed with no lane under it', () => {
    const { sc, aim, drive } = setup();
    expect(drive()).toBeTrue();
    expect(sc.weaving).toBeTrue();
    expect(sc.want).toBe(45);
    expect(aim.x).toBeCloseTo(0, 6);
    expect(aim.z).toBeGreaterThan(5);
  });

  it('goes round slow and oncoming cars without braking for them', () => {
    for (const [z, speed] of [[26, 8], [75, -15]] as const) {
      const { sc, other, drive } = setup();
      expect(drive(other(0, z, speed))).toBeTrue();
      expect(Math.abs(sc.wakeLine)).withContext(`car at ${speed} m/s`).toBeGreaterThan(2);
      expect(sc.want).toBeGreaterThan(sc.car.speed);
    }
  });

  it('keeps its speed beside a car and closes only that side', () => {
    const { sc, other, drive } = setup();
    expect(drive(other(2.1, 0, 25))).toBeTrue();
    expect(sc.wakeLine).toBeLessThan(0.3);
    expect(sc.want).toBeGreaterThan(sc.car.speed);
  });

  it('leaves room to react behind a car it cannot pass', () => {
    const { sc, ctx, other, drive } = setup(undefined, 1);
    expect(drive(other(0, 6, 25))).toBeTrue();
    expect(sc.want).toBeLessThan(24);
    ctx.time += 0.2;
    expect(drive(other(0, 40, 25))).toBeTrue();
    expect(sc.want).toBeGreaterThan(sc.car.speed);
  });

  it('hands a blocked cruiser back to its lane, and leads one without a lane off the wall', () => {
    for (const bound of [true, false]) {
      const { sc, walls, drive } = setup();
      (walls.blocked as jasmine.Spy).and.returnValue(true);
      sc.trackingRoad = bound;
      expect(drive()).withContext(`bound ${bound}`).toBe(!bound);
      expect(sc.onRail).toBe(bound);
      expect(sc.trackingRoad).toBeFalse();
    }
  });

  it('ignores a flick of the wheel and still brakes for a corner', () => {
    const flick = setup(z => 0.8 * Math.sin(Math.min(Math.max(z - 60, 0), 14) * Math.PI / 7));
    flick.drive();
    const corner = setup(z => z < 40 ? 0 : (z - 40) * 1.7);
    corner.drive();
    expect(flick.sc.want).toBeGreaterThan(35);
    expect(corner.sc.want).toBeLessThan(28);
  });

  it('is left alone next to the player, off the line and outside a chase', () => {
    for (const change of ['near', 'away', 'search'] as const) {
      const { sc, drive } = setup();
      if (change === 'near') sc.car.pos.set(0, 150);
      else if (change === 'away') sc.car.pos.set(12, 0);
      else sc.mode = 'search';
      expect(drive()).withContext(change).toBeFalse();
    }
  });
});
