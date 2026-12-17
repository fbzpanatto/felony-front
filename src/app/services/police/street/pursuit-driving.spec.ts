import { Vehicle } from '../../../models/vehicle';
import { leadTurn, pressureSpeed, pursuitBrake, racingLine, slideRecovery } from './pursuit-driving';

describe('pursuit driving', () => {
  const car = () => new Vehicle('police', 'interceptor', 0);

  it('reserves more stopping distance downhill and on loose ground', () => {
    const c = car();
    const flat = pursuitBrake(c, 1);
    c.roadGrade = -0.1;
    expect(pursuitBrake(c, 1)).toBeLessThan(flat);
    expect(pursuitBrake(c, 0.8)).toBeLessThan(pursuitBrake(c, 1));
    c.roadGrade = 0.1;
    expect(pursuitBrake(c, 1)).toBe(flat);
  });

  it('closes on a stopped target within the available braking distance', () => {
    const c = car(), player = new Vehicle('player', 'sedan', 0);
    c.speed = 14;
    const contact = c.halfLen + player.halfLen;
    const dry = pressureSpeed(c, player, contact + 25, 1, 40);
    expect(dry).toBeGreaterThan(c.speed);
    expect(pressureSpeed(c, player, contact + 25, 0.5, 40)).toBeLessThan(dry);
    expect(pressureSpeed(c, player, contact + 25, 1, 8)).toBe(8);
    expect(pressureSpeed(c, player, contact + 1, 1, 40)).toBe(0);
  });

  it('opens the entry, clips the apex and unwinds on exit in both directions', () => {
    const c = car(), fast = new Vehicle('police', 'interceptor-c5', 0), heavy = new Vehicle('police', 'swat', 0);
    for (const side of [-1, 1]) {
      const curve = side * 0.05;
      expect(racingLine(c, curve, 19, 12) * side).toBeGreaterThan(0);
      expect(racingLine(c, curve, 12, 12) * side).toBeLessThan(0);
      expect(Math.abs(racingLine(c, curve, 0, 12))).toBe(0);
      expect(Math.abs(racingLine(fast, curve, 12, 12))).toBeGreaterThan(Math.abs(racingLine(c, curve, 12, 12)));
      expect(Math.abs(racingLine(heavy, curve, 12, 12))).toBeLessThan(Math.abs(racingLine(c, curve, 12, 12)));
    }
  });

  it('leads a turning player along the arc and keeps the straight prediction at low speed', () => {
    const player = new Vehicle('player', 'sedan', 0);
    player.speed = 15;
    player.vel.set(0, 15);
    for (const side of [-1, 1]) {
      player.steer = side * 0.25;
      const aim = { x: 0, z: 12 };
      leadTurn(player, 0.8, aim);
      expect(aim.x * side).toBeGreaterThan(0);
      expect(aim.z).toBeLessThan(12);
      expect(Math.hypot(aim.x, aim.z)).toBeLessThanOrEqual(12);
    }
    player.speed = 2;
    player.vel.set(0, 2);
    const aim = { x: 0, z: 1.6 };
    leadTurn(player, 0.8, aim);
    expect(aim).toEqual({ x: 0, z: 1.6 });
  });

  it('limits countersteering to substantial forward slides', () => {
    const c = car();
    c.speed = 15;
    c.lateral = -5;
    c.slipAngle = 0.32;
    expect(slideRecovery(c)).toBeGreaterThan(0);
    c.slipAngle = -0.32;
    c.lateral = 5;
    expect(slideRecovery(c)).toBeLessThan(0);
    c.speed = -5;
    expect(slideRecovery(c)).toBe(0);
    c.speed = 15;
    c.driftSpinT = 0.2;
    expect(slideRecovery(c)).toBe(0);
  });
});
