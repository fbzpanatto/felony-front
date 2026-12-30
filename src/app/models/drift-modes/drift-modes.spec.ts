import { Vector2 } from 'three';
import { factorySpec } from '../../services/api/vehicle-spec';
import { CONFIG } from '../constants';
import type { VehicleSpec, VehicleType } from '../types';
import { wrapAngle } from '../utils';
import { Vehicle } from '../vehicle';

const dt = CONFIG.FIXED_DT, DEG = 180 / Math.PI;

class Drive {
  offroad = 0;
  readonly car: Vehicle;
  readonly angles: number[] = [];
  readonly turns: number[] = [];
  readonly shoves: number[] = [];
  spun = false;
  private stick = 0;

  constructor(type: VehicleType, kmh: number, role: 'player' | 'police' = 'player', parts: Partial<VehicleSpec> = {}) {
    this.car = new Vehicle(role, type, 0, { customSpec: { ...factorySpec(type, CONFIG.VEHICLES[type]), ...parts } });
    this.car.speed = kmh / 3.6;
    this.car.vel.set(0, this.car.speed);
  }

  tick(steer: number, throttle: number, handbrake = false, brake = 0): void {
    const { car } = this, heading = car.angle, { x, y } = car.vel;
    this.stick += Math.max(-dt / 0.2, Math.min(dt / 0.2, steer - this.stick));
    car.step(dt, { steer: this.stick, throttle, brake, handbrake }, !this.offroad, 0, { offroad: this.offroad });
    this.angles.push(car.slipAngle * DEG);
    this.turns.push((car.angle - heading) / dt * DEG);
    this.shoves.push(Math.hypot(car.vel.x - x, car.vel.y - y) / dt);
    this.spun ||= car.driftSpinT > 0;
  }

  /** Turns in and holds the handbrake for `pull` seconds. */
  enter(pull = 0.35): this {
    for (let i = 0; i < 6; i++) this.tick(1, 0);
    for (let i = 0; i < pull / dt; i++) this.tick(1, 0, true);
    return this;
  }

  /** Sees the car 0.13 s late, as a person does, and steers out of the slide to keep `aim`. */
  hold(aim: number, seconds: number, throttle = 0.9): this {
    for (let i = 0; i < seconds / dt; i++) {
      const seen = this.angles[this.angles.length - 8], earlier = this.angles[this.angles.length - 14];
      this.tick(Math.max(-1, Math.min(1, -0.3 - (seen - aim) / 30 - (seen - earlier) / 16)), throttle);
    }
    return this;
  }
}

describe("the player's drift", () => {
  afterEach(() => { CONFIG.PLAYER_DRIFT = true; });

  for (const type of ['bavarian', 'tofu86', 'delta', 'sedan'] as const) it(`opens with the handbrake, holds by steering and closes with ${type}`, () => {
    const drive = new Drive(type, 65).enter().hold(30, 2.5);
    expect(drive.spun).toBeFalse();
    expect(drive.car.drifting).toBeTrue();
    expect(drive.car.slipAngle * DEG).toBeGreaterThan(10);
    for (let i = 0; i < 4 / dt; i++) drive.tick(0, 0);
    expect(drive.car.drifting).toBeFalse();
    expect(Math.abs(drive.car.slipAngle) * DEG).toBeLessThan(5);
  });

  it('changes sides without a jolt', () => {
    const drive = new Drive('bavarian', 50).enter().hold(32, 1.5), from = drive.turns.length + 12;
    for (let i = 0; i < 2.6 / dt && drive.angles[drive.angles.length - 1] > -15; i++) drive.tick(-1, 1);
    expect(drive.angles[drive.angles.length - 1]).toBeLessThan(-14);
    const turns = drive.turns.slice(from);
    expect(Math.max(...turns.slice(10).map((turn, i) => Math.abs(turn - 2 * turns[i + 5] + turns[i])))).toBeLessThan(20);
  });

  it('keeps its grip until the handbrake is really held', () => {
    for (const kmh of [45, 65, 95]) {
      const drive = new Drive('bavarian', kmh);
      for (let i = 0; i < 50; i++) drive.tick(1, 1);
      for (let i = 0; i < 40; i++) drive.tick(-1, 0);
      for (let i = 0; i < 30; i++) drive.tick(1, 0, false, 0.6);
      for (let i = 0; i < 60; i++) drive.tick(1, 1);
      expect(Math.max(...drive.angles.map(Math.abs))).toBeLessThan(8);
      const tap = new Drive('bavarian', kmh).enter(0.13);
      for (let i = 0; i < 60; i++) tap.tick(0, 0.5);
      expect(Math.max(...tap.angles)).toBeLessThan(14);
      expect(tap.car.slipAngle * DEG).toBeLessThan(8);
    }
  });

  it('never throws the car sideways from a wide angle at low speed', () => {
    const tyres = CONFIG.VEHICLES.bavarian.maxLateralG! * 9.81;
    for (const kmh of [28, 35, 45]) for (const pull of [0.4, 0.8]) for (const deep of [0, 0.6]) for (const steer of [-1, 0, 1]) for (const throttle of [0, 1]) {
      const drive = new Drive('bavarian', kmh).enter(pull);
      for (let i = 0; i < deep / dt; i++) drive.tick(1, 1);
      for (let i = 0; i < 1.8 / dt; i++) drive.tick(steer, throttle);
      expect(Math.max(...drive.shoves)).toBeLessThan(2 * tyres);
      expect(Math.max(...drive.angles.map(Math.abs))).toBeLessThan(95);
      expect(drive.spun).toBeFalse();
    }
  });

  it('leaves police cars on the base physics', () => {
    const slide = (role: 'player' | 'police') => new Drive('bavarian', 60, role).enter().hold(30, 1).car.slipAngle;
    const player = slide('player'), police = slide('police');
    CONFIG.PLAYER_DRIFT = false;
    expect(slide('police')).toBe(police);
    expect(slide('player')).not.toBe(player);
  });

  it('drives exactly like the base physics until the handbrake is pulled at speed', () => {
    const lap = () => {
      const drive = new Drive('muscle', 90);
      for (let i = 0; i < 600; i++) drive.tick(Math.sin(i / 25), i % 200 < 150 ? 1 : 0, false, i % 200 < 170 ? 0 : 1);
      return [drive.car.pos.x, drive.car.pos.y, drive.car.angle, drive.car.speed];
    };
    const own = lap();
    CONFIG.PLAYER_DRIFT = false;
    expect(own).toEqual(lap());
  });

  for (const type of ['muscle', 'pickup', 'bavarian'] as const) it(`holds a slow slide on dirt after a short pull with ${type}`, () => {
    for (const throttle of [0.6, 1]) {
      const drive = new Drive(type, 45);
      drive.offroad = 1;
      drive.enter().hold(32, 3.5, throttle);
      expect(drive.spun).toBeFalse();
      expect(Math.min(...drive.angles.slice(-60))).toBeGreaterThan(10);
    }
  });

  it('feels the drift tyre and the differential, and stays in hand with both', () => {
    const { driftGrip } = factorySpec('tofu86', CONFIG.VEHICLES.tofu86);
    const angle = (parts: Partial<VehicleSpec>) => {
      const drive = new Drive('tofu86', 70, 'player', parts).enter(0.4);
      for (let i = 0; i < 2 / dt; i++) drive.tick(-0.1, 1);
      return drive.car.slipAngle * DEG;
    };
    const stock = angle({}), loose = { driftGrip: driftGrip * 0.8 };
    expect(angle(loose)).toBeGreaterThan(stock + 1);
    expect(angle({ differentialLock: 1 })).toBeGreaterThan(stock + 1);
    expect(angle({ differentialLock: -1 })).toBeLessThan(stock - 1);
    const both = new Drive('tofu86', 70, 'player', { ...loose, differentialLock: 1 }).enter().hold(32, 4, 1);
    expect(both.car.drifting).toBeTrue();
    expect(Math.max(...both.angles)).toBeLessThan(65);
  });

  it('gives the slide up on a real hit and keeps it through a brush', () => {
    const wall = (into: number) => {
      const { car } = new Drive('bavarian', 90).enter().hold(32, 1), along = new Vector2(car.vel.x, car.vel.y).normalize();
      const normal = new Vector2(along.y, -along.x), before = car.vel.length();
      car.vel.addScaledVector(normal, -into);
      car.resolveWorldCollision(normal, dt, CONFIG.WALL_SURFACES.solid);
      const kept = car.vel.length();
      car.step(dt, { steer: 0, throttle: 1, brake: 0, handbrake: true }, true, 0, { offroad: 0 });
      return { drifting: car.drifting, gained: kept - before };
    };
    expect(wall(0.5).drifting).toBeTrue();
    const hit = wall(6);
    expect(hit.drifting).toBeFalse();
    expect(hit.gained).toBeLessThan(0);
  });

  for (const type of ['bavarian', 'muscle', 'sedan'] as const) for (const kmh of [60, 120]) {
    it(`takes its time to change sides with ${type} at ${kmh} km/h, tail included, and does not swing past the driver`, () => {
      const drive = new Drive(type, kmh).enter().hold(30, 1.5), { car } = drive, half = car.wheelbase / 2;
      const track: { front: Vector2; rear: Vector2; slip: number; line: number }[] = [];
      for (let i = 0; i < 4 / dt && car.slipAngle * DEG > -20; i++) {
        drive.hold(-30, dt);
        const nose = new Vector2(Math.sin(car.angle), Math.cos(car.angle)).multiplyScalar(half);
        track.push({ front: car.pos.clone().add(nose), rear: car.pos.clone().sub(nose), slip: car.slipAngle * DEG, line: Math.atan2(car.vel.x, car.vel.y) });
      }
      expect(track.length * dt).toBeGreaterThan(1.4);
      expect(track.length * dt).toBeLessThan(2.2);
      // Metres each end crosses, seen from a frame that keeps the line of the middle of the swing.
      const { line } = track.find(p => p.slip < 0)!, across = new Vector2(Math.cos(line), -Math.sin(line)), last = track[track.length - 1];
      const widest = track.reduce((best, p, i) => p.slip > track[best].slip ? i : best, 0), first = track.slice(widest).find(p => p.slip < 14)!;
      const crossed = (end: 'front' | 'rear') => Math.abs(last[end].clone().sub(first[end]).dot(across));
      expect(crossed('rear') / crossed('front')).toBeGreaterThan(0.35);
      const from = drive.angles.length;
      drive.hold(-28, 2);
      expect(Math.min(...drive.angles.slice(from))).toBeGreaterThan(-55);
      expect(drive.spun).toBeFalse();
    });

    it(`follows the bend with ${type} at ${kmh} km/h, and weaving on a straight costs speed`, () => {
      const alone = new Drive(type, kmh).enter(), line = ({ vel }: Vehicle) => Math.atan2(vel.x, vel.y);
      let turned = 0;
      for (let i = 0; i < 3 / dt; i++) {
        const before = line(alone.car);
        alone.tick(0, 0.9);
        turned += wrapAngle(line(alone.car) - before) * DEG;
      }
      expect(Math.abs(turned)).toBeGreaterThan(40);
      const weave = new Drive(type, kmh).enter();
      for (let i = 0, way = 1; i < 8 / dt; i++) {
        if (weave.angles[weave.angles.length - 8] * way > 24) way = -way;
        weave.tick(way, 1);
      }
      expect(weave.car.vel.length()).toBeLessThan(new Drive(type, kmh).enter().hold(30, 8, 1).car.vel.length() - 2);
    });
  }
});
