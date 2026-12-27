import { factorySpec } from '../services/api/vehicle-spec';
import { challengeVehicleSpec } from '../services/challenges/challenge-vehicle';
import { driftBuild, empty } from '../services/challenges/drift-build';
import { DriveControls } from '../services/game/drive-controls';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import { Vehicle } from './vehicle';

type Car = 'apex' | 'tofu86';
const dt = CONFIG.FIXED_DT;
const settings = { keyboardThrottle: () => ({ linearity: 0, steer: 0, saturation: 100 }) };

function create(type: Car, kmh: number, angle = 0): Vehicle {
  const allocation = type === 'apex' ? { ...empty, maxSpeed: 35, accel: 65 } : empty;
  const customSpec = challengeVehicleSpec(factorySpec(type, CONFIG.VEHICLES[type]), driftBuild(type, allocation));
  const car = new Vehicle('player', type, 0, { customSpec });
  car.speed = kmh / 3.6;
  car.vel.set(0, car.speed);
  car.driftThrottle = 1;
  if (!angle) return car;
  car.drifting = true;
  car.angle = car.slipAngle = angle * Math.PI / 180;
  car.lateral = -car.speed * Math.sin(car.angle);
  car.driftSide = car.driftCarry = 1;
  return car;
}

function heading(car: Vehicle): number {
  return Math.atan2(car.vel.x, car.vel.y);
}

function radius(type: Car, kmh: number, input: { pedal: number } | { heldFrames: number }): number {
  const car = create(type, kmh);
  const controls = new DriveControls();
  let start = 0;
  let distance = 0;
  for (let i = 0; i < 90; i++) {
    const KeyW = 'pedal' in input || i < 24 || (i - 24) % 18 < input.heldFrames;
    const KeyD = 'heldFrames' in input && i >= 18 && (i - 18) % 18 < 5;
    controls.read(dt, { KeyW, KeyA: i < 18, KeyD, Space: i < 12 }, false, settings, car);
    if ('pedal' in input && i >= 18) controls.input.steer = -0.1;
    if ('pedal' in input && i >= 24) controls.input.throttle = input.pedal;
    car.step(dt, controls.input, true);
    if (i === 29) start = heading(car);
    if (i >= 30) distance += car.groundSpeed() * dt;
  }
  expect(car.drifting).toBeTrue();
  return distance / (heading(car) - start);
}

for (const type of ['apex', 'tofu86'] as const) {
  describe(type + ' drift control', () => {
    useBaseDrift();
    it('tightens the radius through the upper pedal range with steady countersteer', () => {
      for (const kmh of [70, 90]) {
        let previous = radius(type, kmh, { pedal: 0.7 });
        for (const pedal of [0.8, 0.9, 1]) {
          const next = radius(type, kmh, { pedal });
          expect(next).toBeGreaterThan(0);
          expect(previous - next).withContext(kmh + ' km/h at ' + pedal).toBeGreaterThan(0.3);
          previous = next;
        }
      }
    });

    it('tightens the path with longer keyboard taps at the same countersteer cadence', () => {
      let previous = radius(type, 70, { heldFrames: 9 });
      for (const heldFrames of [12, 15, 18]) {
        const next = radius(type, 70, { heldFrames });
        expect(next).toBeGreaterThan(0);
        expect(next).withContext(heldFrames + ' frames').toBeLessThan(previous + 0.1);
        previous = next;
      }
    });

    it('turns the velocity vector in a 45 degree slide even on lift', () => {
      const car = create(type, 90, 45);
      const input = { steer: -0.2, throttle: 0, brake: 0, handbrake: false };
      for (let i = 0; i < 18; i++) car.step(dt, input, true);
      expect(heading(car) * 180 / Math.PI).toBeGreaterThan(type === 'apex' ? 8.2 : 6.8);
      expect(car.groundSpeed()).toBeLessThan(90 / 3.6);
    });

    for (const steer of [0, -0.2]) {
      it('restores grip without a lateral acceleration spike at steer ' + steer, () => {
        const car = create(type, 90, 35);
        const input = { steer, throttle: 0, brake: 0, handbrake: false };
        let previous = 0;
        let peakChange = 0;
        let exit = -1;
        let recovered = -1;
        for (let i = 0; i < 90; i++) {
          const before = heading(car);
          car.step(dt, input, true);
          const acceleration = (heading(car) - before) * car.groundSpeed() / dt;
          if (!car.drifting && exit < 0) exit = i;
          if (exit >= 0 && recovered < 0 && Math.abs(car.lateral) < 0.5) recovered = i;
          if (exit >= 0 && i < exit + 12) peakChange = Math.max(peakChange, Math.abs(acceleration - previous));
          previous = acceleration;
        }
        expect(exit).toBeGreaterThan(0);
        expect(exit).toBeLessThan(78);
        expect(peakChange).toBeLessThan(3);
        expect(recovered).toBeGreaterThan(exit);
        expect(recovered - exit).toBeLessThan(36);
      });
    }
  });
}
