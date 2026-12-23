import { CONFIG } from '../../models/constants';
import type { Drivetrain } from '../../models/types';
import { Vehicle } from '../../models/vehicle';
import { TyreContact } from './tyre-contact';
import { Ground } from './tyre-grip';

const dt = CONFIG.FIXED_DT;
const full = { steer: 0, throttle: 1, brake: 0, handbrake: false };

function prepare(drivetrain: Drivetrain = 'rwd') {
  const car = new Vehicle('player', 'bavarian', 0);
  car.spec = { ...car.spec, drivetrain };
  car.pos.set(0, 0);
  car.angle = 0;
  car.speed = 16;
  car.vel.set(0, 16);
  return car;
}

describe('Normal force per tyre', () => {
  for (const finish of [Ground.Asphalt, Ground.Grass, Ground.Soil, Ground.Gravel, Ground.Paved]) {
    it('drops one rear tyre into a dip without a prior kerb on surface ' + finish, () => {
      const car = prepare();
      let drop = -.12;
      const road = new TyreContact(car, (x,z) => x > 0 && z < 0
        ? { height: drop, support: drop, finish } : { height: 0 }, { slope: false });
      const tyre = road.wheels.find(w => !w.front && w.x > 0)!;
      tyre.residue.soil = .5;
      for (let i = 0; i < 2; i++) {
        car.pos.y += .25;
        road.step(dt, CONFIG.OFFROAD_GRAVEL);
        expect(tyre.wheel.normalForce).toBe(0);
        expect(tyre.grip).toBe(0);
        expect(tyre.drag).toBe(0);
        expect(tyre.residue.soil).toBe(.5);
        expect(Number.isNaN(tyre.point.x)).toBeTrue();
        expect(road.frontGrip).toBe(1);
        expect(road.rearGrip).toBe(.5);
        expect(road.driveGrip).toBe(.5);
        expect(road.gravel).toBe(0);
        expect(road.drag).toBe(0);
        expect(road.yawRate).toBe(0);
      }
      drop = 0;
      road.step(dt, CONFIG.OFFROAD_GRAVEL);
      expect(tyre.wheel.normalForce).toBeGreaterThan(0);
      expect(tyre.grip).toBeGreaterThan(0);
      expect(tyre.residue.soil).toBe(.5);
      expect(Number.isFinite(tyre.point.x)).toBeTrue();
    });
  }

  it('reduces grip progressively with partial support and caps it at the compound limit', () => {
    const car = prepare();
    const road = new TyreContact(car, () => ({ height: 0 }));
    const tyre = road.wheels[0], wheel = tyre.wheel;
    const loads = [0, .25, .5, .75, 1, 2];
    let load = 0;
    spyOn(road.suspension, 'step').and.callFake(() => { wheel.normalForce = load * wheel.setup.staticLoad; });
    const grip = loads.map(factor => {
      load = factor;
      road.step(dt);
      expect(road.frontGrip).toBeCloseTo((1 + tyre.grip) / 2, 8);
      return tyre.grip;
    });
    expect(grip[0]).toBe(0);
    for (let i = 1; i < 5; i++) expect(grip[i]).toBeGreaterThan(grip[i - 1]);
    expect(grip[4]).toBe(1);
    expect(grip[5]).toBe(1);
  });

  for (const drive of ['fwd', 'rwd', 'awd'] as const) {
    it('uses only supported driven wheels on ' + drive, () => {
      const car = prepare(drive);
      const road = new TyreContact(car, (_,z) => ({ height: 0, support: z < 0 ? -.1 : 0 }));
      road.step(dt);
      expect(road.rearGrip).toBe(0);
      expect(road.driveGrip).toBeCloseTo(drive === 'fwd' ? 1 : drive === 'awd' ? .5 : 0, 1);
      car.step(dt, full, true, 0, { road });
      expect(car.driveForce > 0).toBe(drive !== 'rwd');
      expect(Number.isFinite(car.speed + car.angle)).toBeTrue();
    });
  }

  it('brakes only through the supported wheels and accounts for transferred weight', () => {
    const brake = (front: number, rear: number) => {
      const car = prepare();
      const road = new TyreContact(car, () => ({ height: 0 }));
      spyOn(road.suspension, 'step').and.callFake(() => {
        for (const w of road.wheels) w.wheel.normalForce = w.wheel.setup.staticLoad + (w.front ? front : rear);
      });
      road.step(dt);
      car.step(dt, { ...full, throttle: 0, brake: 1 }, true, 0, { road });
      return car.speed;
    };
    const flat = brake(0, 0);
    expect(brake(700, -700)).toBeCloseTo(flat, 8);
    expect(brake(0, -700)).toBeGreaterThan(flat);
  });

  it('cannot steer with a lifted front axle even at walking speed', () => {
    for (const speed of [1, 18]) {
      const car = prepare('fwd');
      car.speed = speed;
      car.vel.set(0, speed);
      const road = new TyreContact(car, (_,z) => ({ height: 0, support: z > 0 ? -.12 : 0 }));
      road.step(dt);
      car.step(dt, { ...full, steer: 1 }, true, 0, { road });
      expect(road.frontGrip).toBe(0);
      expect(car.angle).toBe(0);
      expect(car.driveForce).toBe(0);
    }
  });

  it('coasts with all four wheels in the air and resumes on landing', () => {
    const car = prepare();
    const road = new TyreContact(car, () => ({ height: 0 }));
    car.vel.x = car.lateral = 3;
    road.step(dt);
    road.lift(dt);
    const velocity = car.vel.clone();
    car.step(dt, { ...full, brake: 1, handbrake: true, steer: 1 }, true, 0, { road });
    expect(road.wheels.every(w => !w.grip && !w.wheel.normalForce)).toBeTrue();
    expect([road.driveGrip, road.frontGrip, road.rearGrip, road.drag, car.driveForce]).toEqual([0,0,0,0,0]);
    expect(car.vel).toEqual(velocity);
    expect(car.pos).toEqual(velocity.clone().multiplyScalar(dt));
    expect(car.angle).toBe(0);
    road.suspension.touchDown(4);
    road.step(dt);
    expect(road.driveGrip).toBeGreaterThan(0);
  });
});
