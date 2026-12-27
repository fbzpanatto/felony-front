import { factorySpec } from '../services/api/vehicle-spec';
import { ChassisSuspension } from './suspension/chassis';
import { WheelDynamics } from './suspension/wheel-dynamics';
import { CONFIG } from './constants';
import { useBaseDrift } from './drift-modes/base-drift.fixture';
import type { VehicleRole, VehicleType } from './types';
import { Vehicle } from './vehicle';
import type { RoadForces, VehicleControls } from './vehicle-physics';

const dt = CONFIG.FIXED_DT;
const pedals = (over: Partial<VehicleControls>): VehicleControls => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, ...over });

function rolling(type: VehicleType, speed: number, role: VehicleRole = 'player'): Vehicle {
  const car = new Vehicle(role, type, 0);
  car.angle = 0;
  car.speed = speed;
  car.vel.set(0, speed);
  return car;
}

function run(car: Vehicle, input: Partial<VehicleControls>, ticks: number, road?: RoadForces): Vehicle {
  for (let i = 0; i < ticks; i++) car.step(dt, pedals(input), true, 0, { road } as never);
  return car;
}

describe('Tyre grip budget', () => {
  useBaseDrift();
  it('splits grip between braking and cornering, and leaves straight braking whole', () => {
    const turned = (brake: number) => {
      const car = run(rolling('bavarian', 28), { steer: 1 }, 40);
      const { angle, speed } = car;
      run(car, { steer: 1, brake }, 30);
      return { turn: Math.abs(car.angle - angle), lost: speed - car.speed };
    };
    const straight = run(rolling('bavarian', 28), {}, 40);
    const before = straight.speed;
    run(straight, { brake: 1 }, 30);
    const braking = turned(1);
    expect(braking.turn).toBeLessThan(turned(0).turn * 0.95);
    expect(braking.lost).toBeLessThan((before - straight.speed) * 0.95);
    expect(turned(0.3).turn).toBeGreaterThan(braking.turn);
  });

  it('does not add soft-ground drag on top of the brakes', () => {
    const lost = (drag: number, brake: number) => {
      const road: RoadForces = { frontGrip: 0.34, rearGrip: 0.34, driveGrip: 0.34, brakeGrip: 0.34, drag, yawRate: 0, lateral: 0 };
      return 28 - run(rolling('bavarian', 28), { brake }, 30, road).speed;
    };
    expect(lost(2, 1)).toBeCloseTo(lost(0, 1), 6);
    expect(lost(2, 0)).toBeGreaterThan(lost(0, 0) + 0.5);
  });

  it('moves the full braking weight onto the front tyres', () => {
    const car = rolling('bavarian', 20);
    const points = [[-0.7, 1.3], [0.7, 1.3], [-0.7, -1.3], [0.7, -1.3]].map(([x, z]) => ({ x, z, r: 0.33, w: 0.22, front: z > 0 }));
    const rig = new ChassisSuspension(car, points, new WheelDynamics());
    rig.longitudinal = -8;
    for (let i = 0; i < 240; i++) rig.step(dt);
    const moved = rig.corners.reduce((sum, { wheel, front }) => sum + (front ? wheel.normalForce - wheel.setup.staticLoad : 0), 0);
    expect(moved / (8 * car.spec.hgt * 0.38 * car.spec.mass * 1000 / car.wheelbase)).toBeCloseTo(1, 1);
  });

  it('keeps a braked drift alive: the brake bites less than on the straight and does not snap into a spin', () => {
    const slide = (brake: number) => {
      const car = rolling('interceptor-c5', 25);
      run(car, { throttle: 1, steer: 1, handbrake: true }, 20);
      run(car, { throttle: 1, steer: 1 }, 30);
      expect(car.drifting).toBeTrue();
      const speed = car.groundSpeed();
      let widest = 0;
      for (let i = 0; i < 30; i++) {
        run(car, { steer: 1, brake }, 1);
        widest = Math.max(widest, Math.abs(car.slipAngle));
      }
      return { widest, lost: speed - car.groundSpeed() };
    };
    const straight = rolling('interceptor-c5', 25);
    run(straight, { brake: 1 }, 30);
    const coasting = slide(0), braked = slide(1);
    expect(braked.widest).toBeLessThan(1.1);
    expect(braked.lost).toBeGreaterThan(coasting.lost);
    expect(braked.lost - coasting.lost).toBeLessThan(.8 * (25 - straight.speed));
  });

  it('lights up only the tyres the launch overwhelms, until they catch the road', () => {
    const factory = (type: VehicleType) => new Vehicle('player', type, 0, { customSpec: factorySpec(type, CONFIG.VEHICLES[type]) });
    const launch = (type: VehicleType, throttle = 1, ticks = 20) => run(factory(type), { throttle }, ticks).wheelspin;
    expect(launch('muscle')).toBeGreaterThan(.6);
    expect(launch('muscle', .5)).toBe(0);
    expect(launch('ttrs')).toBe(0);
    expect(launch('truck')).toBe(0);
    expect(launch('muscle', 1, 200)).toBe(0);
    expect(run(new Vehicle('traffic', 'muscle', 0), { throttle: 1 }, 20).wheelspin).toBe(0);
  });
});
