import * as THREE from 'three';
import { attachTrailer, followTrailer, uncoupleTrailer } from '../services/traffic/trailer';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import { ORGANIC_FACTORY_SPECS } from './organic-vehicle-balance';
import { playerBrake } from './player-brake';
import { Vehicle } from './vehicle';

describe('Vehicle driving', () => {
  useBaseDrift();
  const reverse = { throttle: 0, brake: 1, steer: 1, handbrake: false };
  const accelerate = { throttle: 1, brake: 0, steer: 0, handbrake: false };
  const space = { ...accelerate, steer: 1, handbrake: true };

  for (const type of ['moto', 'superbike', 'bus', 'truck', 'semi', 'sedan'] as const) {
    it(`reverses on the sidewalk while steering in a ${type}`, () => {
      const vehicle = new Vehicle('player', type, 0xffffff);
      for (let i = 0; i < 180; i++) vehicle.step(CONFIG.FIXED_DT, reverse, false);
      expect(vehicle.speed).toBeLessThan(-1);
      expect(vehicle.pos.length()).toBeGreaterThan(2);
    });
  }

  it('stops the player later with a weaker brake and leaves the traffic alone', () => {
    const metres = (role: 'player' | 'traffic', share: number) => {
      const car = new Vehicle(role, 'sedan', 0xffffff), from = car.pos.clone();
      car.speed = 28;
      playerBrake.share = share;
      try {
        for (let i = 0; i < 900 && car.speed > .3; i++) car.step(CONFIG.FIXED_DT, { throttle: 0, brake: 1, steer: 0, handbrake: false }, true);
      } finally {
        playerBrake.share = 1;
      }
      return car.pos.distanceTo(from);
    };
    expect(metres('player', .7)).toBeGreaterThan(metres('player', 1) * 1.15);
    expect(metres('traffic', .7)).toBeCloseTo(metres('traffic', 1), 5);
  });

  it('adds 25% drive acceleration only when applying throttle alone while reversing', () => {
    const speedAfterStep = (speed: number, controls: typeof accelerate) => {
      const car = new Vehicle('player', 'sedan', 0xffffff);
      car.speed = speed;
      car.step(CONFIG.FIXED_DT, controls, true);
      return car.speed;
    };
    const coast = { ...accelerate, throttle: 0 };
    const forwardDrive = speedAfterStep(10, accelerate) - speedAfterStep(10, coast);
    const reverseRecovery = speedAfterStep(-10, accelerate) - speedAfterStep(-10, coast);
    const combined = { ...accelerate, brake: 1 };
    const driveAgainstReverse = speedAfterStep(-10, combined) - speedAfterStep(-10, { ...combined, throttle: 0 });

    expect(reverseRecovery).toBeCloseTo(forwardDrive * 1.25, 8);
    expect(driveAgainstReverse).toBeCloseTo(forwardDrive, 8);
  });

  for (const type of ['moto', 'superbike', 'bus', 'truck', 'semi'] as const) {
    it(`brakes a ${type} to rest with Space and holds it on a slope`, () => {
      const vehicle = new Vehicle('player', type, 0xffffff);
      vehicle.speed = 12;
      for (let i = 0; i < 240; i++) {
        vehicle.step(CONFIG.FIXED_DT, space, true, -0.1);
        expect(vehicle.braking).toBeTrue();
        expect(vehicle.drifting).toBeFalse();
        expect(vehicle.speed).toBeGreaterThanOrEqual(0);
      }
      expect(vehicle.speed).toBe(0);
    });
  }

  it('applies a weaker rear brake on the motorcycle and preserves car drift', () => {
    const rear = new Vehicle('player', 'moto', 0xffffff);
    const full = new Vehicle('player', 'moto', 0xffffff);
    const car = new Vehicle('player', 'sedan', 0xffffff);
    rear.speed = full.speed = car.speed = 15;
    rear.step(CONFIG.FIXED_DT, space, true);
    full.step(CONFIG.FIXED_DT, reverse, true);
    car.step(CONFIG.FIXED_DT, space, true);
    expect(rear.speed).toBeGreaterThan(full.speed);
    expect(rear.speed).toBeLessThan(15);
    expect(car.drifting).toBeTrue();
  });

  for (const [direction, side] of [['left', 1], ['right', -1]] as const) {
    it(`loads the outside of a ${direction} drift while countersteering`, () => {
      const car = new Vehicle('player', 'sedan', 0xffffff);
      car.speed = 20;
      car.vel.set(-side * 8, 18);
      car.step(CONFIG.FIXED_DT, { ...space, steer: side }, true);
      for (let frame = 0; frame < 12; frame++) {
        car.step(CONFIG.FIXED_DT, { ...space, steer: -side }, true);
      }
      expect(car.drifting).toBeTrue();
      expect(car.driftSide).toBe(side);
      expect(car.roll * side).toBeGreaterThan(0);
    });
  }

  it('gains speed while drifting under throttle, but slower than it would with grip', () => {
    const car = new Vehicle('player', 'tofu86', 0xffffff);
    car.speed = 14;
    car.step(CONFIG.FIXED_DT, { ...space, steer: 1 }, true);
    for (let frame = 0; frame < 17; frame++) car.step(CONFIG.FIXED_DT, { ...space, steer: 1 }, true);
    let assisted = 0;
    let biggestGain = 0;
    let prev = car.speed;
    for (let frame = 0; frame < 120; frame++) {
      const side = car.driftSide || 1;
      car.step(CONFIG.FIXED_DT, { throttle: 1, brake: 0, steer: -side, handbrake: false }, true);
      if (car.drifting && car.speed < CONFIG.DRIFT_ASSIST_SPEED) {
        assisted++;
        biggestGain = Math.max(biggestGain, car.speed - prev);
      }
      prev = car.speed;
    }
    expect(assisted).toBeGreaterThan(3);
    expect(biggestGain).toBeGreaterThan(0);

    const straight = new Vehicle('player', 'tofu86', 0xffffff);
    straight.speed = 14;
    const before = straight.speed;
    straight.step(CONFIG.FIXED_DT, { throttle: 1, brake: 0, steer: 0, handbrake: false }, true);
    expect(biggestGain).toBeLessThan(straight.speed - before);
  });

  it('lets power decide whether a held drift brake still gains speed', () => {
    const hold = (type: Vehicle['type'], drift = true): number => {
      const car = new Vehicle('player', type, 0xffffff);
      car.speed = 40 / 3.6;
      const start = car.speed;
      for (let frame = 0; frame < 180; frame++) {
        const steer = frame < 18 ? 1 : -(car.driftSide || 1);
        car.step(CONFIG.FIXED_DT, drift ? { ...space, steer } : accelerate, true);
      }
      return car.speed - start;
    };
    const gain = hold('bavarian');
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeLessThan(hold('bavarian', false));
    expect(hold('tofu86')).toBeLessThan(gain);
    expect(hold('gol')).toBeLessThan(0);
  });

  it('progressively restores drift brake drag with speed only under throttle', () => {
    const penalty = (kmh: number, throttle: number): number => {
      const step = (handbrake: boolean): number => {
        const car = new Vehicle('player', 'bavarian', 0xffffff);
        car.speed = kmh / 3.6;
        car.step(CONFIG.FIXED_DT, { ...accelerate, throttle, handbrake }, true);
        return car.speed;
      };
      return (step(false) - step(true)) / CONFIG.FIXED_DT;
    };
    expect(penalty(40, 1)).toBeCloseTo(penalty(55, 1));
    expect(penalty(60, 1) - penalty(55, 1)).toBeCloseTo(0.68);
    expect(penalty(60, 1)).toBeLessThan(penalty(80, 1));
    expect(penalty(100, 1)).toBeCloseTo(penalty(80, 1));
    expect(penalty(40, 0)).toBeCloseTo(CONFIG.DRIFT_HB_DRAG);
    expect(penalty(80, 0)).toBeCloseTo(CONFIG.DRIFT_HB_DRAG);
  });

  it('carries excess speed after nitro ends and slows over successive steps', () => {
    const car = new Vehicle('player', 'sedan', 0xffffff);
    car.speed = car.spec.maxSpeed;
    car.speedMult = CONFIG.BOOST_MULT;
    for (let frame = 0; frame < 60; frame++) car.step(CONFIG.FIXED_DT, accelerate, true);
    const boosted = car.speed;

    car.speedMult = 1;
    car.step(CONFIG.FIXED_DT, accelerate, true);
    const firstStep = car.speed;
    expect(firstStep).toBeGreaterThan(car.spec.maxSpeed);
    expect(firstStep).toBeGreaterThan(boosted * 0.99);
    expect(firstStep).toBeLessThan(boosted);
    for (let frame = 0; frame < 60; frame++) car.step(CONFIG.FIXED_DT, accelerate, true);
    expect(car.speed).toBeLessThan(firstStep);
  });

  it('softens chassis pitch under acceleration, nitro and braking', () => {
    const car = new Vehicle('player', 'sedan', 0xffffff);
    for (let frame = 0; frame < 24; frame++) car.step(CONFIG.FIXED_DT, accelerate, true);
    const accelerationPitch = car.pitch;
    expect(accelerationPitch).toBeLessThan(0);
    expect(accelerationPitch).toBeGreaterThan(-0.015);

    car.speedMult = CONFIG.BOOST_MULT;
    for (let frame = 0; frame < 24; frame++) car.step(CONFIG.FIXED_DT, accelerate, true);
    expect(car.pitch).toBeLessThan(accelerationPitch);
    expect(car.pitch).toBeGreaterThan(-0.027);

    car.speedMult = 1;
    const brake = { ...reverse, steer: 0 };
    for (let frame = 0; frame < 24; frame++) car.step(CONFIG.FIXED_DT, brake, true);
    expect(car.pitch).toBeGreaterThan(0);
    expect(car.pitch).toBeLessThan(0.021);
  });

  it('stops a motorcycle sooner with both brakes and holds it at rest', () => {
    const stop = (rearBrake: boolean) => {
      const moto = new Vehicle('player', 'moto', 0xffffff);
      moto.speed = 20;
      moto.vel.y = moto.speed;
      const input = { ...reverse, steer: 0, handbrake: rearBrake };
      let frames = 0;
      while (moto.speed > 0 && frames < 240) {
        moto.step(CONFIG.FIXED_DT, input, true);
        frames++;
      }
      expect(moto.speed).toBeLessThanOrEqual(0);
      const distance = moto.pos.y;
      if (rearBrake) {
        moto.step(CONFIG.FIXED_DT, input, true);
        expect(moto.speed).toBe(0);
      }
      return { frames, distance };
    };

    const front = stop(false);
    const combined = stop(true);
    expect(combined.frames).toBeLessThan(front.frames);
    expect(combined.distance).toBeLessThan(front.distance * 0.9);
  });

  it('adds resistance as tires reach a sidewalk while the body center is still on the road', () => {
    const speeds = [0, 1, 2].map(raised => {
      const moto = new Vehicle('player', 'moto', 0xffffff);
      moto.mesh = new THREE.Group();
      moto.body = new THREE.Group();
      moto.mesh.add(moto.body);
      for (const z of [1, -1]) {
        const wheel = new THREE.Mesh();
        wheel.position.set(0, 0.3, z);
        moto.body.add(wheel);
        moto.wheels.push(wheel);
      }
      moto.rigSuspension();
      moto.groundAt = (_x, z) => z > 1.5 - raised * 2 ? CONFIG.SIDEWALK_H : 0;
      moto.speed = 30;
      moto.step(CONFIG.FIXED_DT, accelerate, true);
      return moto.speed;
    });
    expect(speeds[1]).toBeLessThan(speeds[0]);
    expect(speeds[2]).toBeLessThan(speeds[1]);
  });

  it('adds mild rear slip only under power while the motorcycle is leaning', () => {
    const stock = new Vehicle('player', 'moto', 0xffffff);
    const planted = new Vehicle('player', 'moto', 0xffffff, { customSpec: { ...stock.spec, powerOversteer: 0 } });
    const turn = { ...accelerate, steer: 1 };
    const peakSlip = (moto: Vehicle) => {
      moto.speed = 18;
      moto.vel.y = 18;
      let peak = 0;
      for (let i = 0; i < 90; i++) {
        moto.step(CONFIG.FIXED_DT, turn, true);
        peak = Math.max(peak, Math.abs(moto.slipAngle));
        expect(moto.drifting).toBeFalse();
      }
      return peak;
    };
    const peak = peakSlip(stock);
    expect(peak).toBeGreaterThan(peakSlip(planted) + 0.015);
    expect(peak).toBeLessThan(0.12);
    for (let i = 0; i < 25; i++) {
      stock.step(CONFIG.FIXED_DT, { ...accelerate, throttle: 0 }, true);
    }
    expect(Math.abs(stock.slipAngle)).toBeLessThan(0.015);
  });

  for (const type of ['bus', 'truck', 'semi'] as const) {
    it(`lets the player pull away uphill in an Organic City ${type}`, () => {
      const customSpec = { ...CONFIG.VEHICLES[type], ...ORGANIC_FACTORY_SPECS[type] };
      const car = new Vehicle('player', type, 0xffffff, { customSpec });
      if (type === 'semi') attachTrailer(car);
      for (let frame = 0; frame < 300; frame++) car.step(CONFIG.FIXED_DT, accelerate, true, 0.08);
      expect(car.speed * 3.6).toBeGreaterThan(18);
    });
  }

  it('keeps traffic launches and high-speed bus acceleration unchanged', () => {
    const bus = new Vehicle('traffic', 'bus', 0xffffff);
    bus.step(CONFIG.FIXED_DT, accelerate, true);
    expect(bus.speed / CONFIG.FIXED_DT).toBeCloseTo(bus.spec.accel * 0.75, 8);
    const player = new Vehicle('player', 'bus', 0xffffff);
    for (const car of [bus, player]) {
      car.speed = 15;
      car.step(CONFIG.FIXED_DT, accelerate, true);
    }
    expect(player.speed).toBeCloseTo(bus.speed, 8);
  });

  it('lets the box truck climb off asphalt', () => {
    const truck = new Vehicle('player', 'truck', 0xffffff);
    for (let i = 0; i < 180; i++) truck.step(CONFIG.FIXED_DT, accelerate, false, 0.08);
    expect(truck.speed).toBeGreaterThan(3);
  });

  it('adds load while hitched and restores the tractor response after uncoupling', () => {
    const cab = new Vehicle('player', 'semi', 0xffffff);
    const combination = new Vehicle('player', 'semi', 0xffffff);
    attachTrailer(combination);
    for (let i = 0; i < 180; i++) {
      cab.step(CONFIG.FIXED_DT, accelerate, false, 0.08);
      combination.step(CONFIG.FIXED_DT, accelerate, false, 0.08);
      followTrailer(combination);
    }
    expect(combination.speed).toBeGreaterThan(1);
    expect(combination.speed).toBeLessThan(cab.speed);
    expect(combination.trailer?.speed).toBeCloseTo(combination.speed, 8);

    for (const vehicle of [cab, combination]) {
      vehicle.speed = 12;
      vehicle.vel.y = 12;
    }
    const emergencyStop = { ...space, throttle: 0, steer: 0 };
    cab.step(CONFIG.FIXED_DT, emergencyStop, true);
    combination.step(CONFIG.FIXED_DT, emergencyStop, true);
    expect(combination.speed).toBeGreaterThan(cab.speed);

    uncoupleTrailer(combination);
    combination.speed = cab.speed;
    for (const vehicle of [cab, combination]) vehicle.step(CONFIG.FIXED_DT, accelerate, true);
    expect(combination.speed).toBeCloseTo(cab.speed, 8);
  });
});
