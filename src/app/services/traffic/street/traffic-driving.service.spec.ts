import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import type { WheelFinish } from '../../../models/vehicle-physics';
import { TyreContactService } from '../../challenges/tyre-contact.service';
import { finish } from './lane-graph';
import { TrafficDrivingService } from './traffic-driving.service';

const dt = CONFIG.FIXED_DT;
const path = finish({ kind: 'lane', edgeId: 'straight', junction: -1, rank: 0, speedCap: 30, ring: null,
  xs: [0,0], zs: [0,500], tx: [0,0], tz: [1,1] },0,[])!;

function simulation(finish: WheelFinish) {
  const city = { wheelSurface: () => ({ y: 0, grass: finish === 'grass', finish }) };
  const car = new Vehicle('traffic','sedan',0);
  const driver = new TrafficDrivingService();
  const { street } = new TyreContactService();
  const state = { path: 0, seg: 0, s: 0, next: -1, passing: null, yieldGoal: 0, detourGoal: 0 };
  car.pos.set(0,0);
  car.angle = 0;
  function step(speed: number, y = 0) {
    const contact = street.step(city,car,dt);
    state.s += driver.step(car,[path],state,speed,dt,contact);
    car.roadY = y;
    street.settle(car,dt);
    return contact;
  }
  return { car, state, step };
}

describe('Civilian traffic on an ordinary lane', () => {
  it('accelerates through the tyres, brakes and holds the stop', () => {
    const paved = simulation('asphalt'), loose = simulation('grass');
    for (let i = 0; i < 120; i++) {
      paved.step(25);
      loose.step(25);
    }
    expect(paved.car.speed).toBeGreaterThan(loose.car.speed);
    expect(loose.car.speed).toBeGreaterThan(0);
    expect(paved.state.s).toBeCloseTo(paved.car.pos.y,5);
    expect(loose.step(25).road.wheels.every(w => w.residue.grass > 0)).toBeTrue();
    paved.step(0);
    expect(paved.car.braking).toBeTrue();
    expect(paved.car.speed).toBeGreaterThan(0);
    for (let i = 0; i < 240; i++) paved.step(0);
    expect(paved.car.speed).toBe(0);
    expect(paved.car.vel.length()).toBe(0);
  });

  it('cannot brake or follow a turn in the air and resumes after landing', () => {
    const { car, state, step } = simulation('asphalt');
    car.speed = 18;
    car.vel.set(0,18);
    for (let i = 0; i <= 12; i++) step(18,Math.min(i,6)*.06);
    const velocity = car.vel.clone(), angle = car.angle;
    state.yieldGoal = 3;
    const { road, flight } = step(0,.36);
    expect(flight.airborne).toBeTrue();
    expect(road.brakeGrip).toBe(0);
    expect(car.vel).toEqual(velocity);
    expect(car.angle).toBe(angle);
    for (let i = 0; i < 60; i++) step(0,.36);
    expect(flight.airborne).toBeFalse();
    expect(road.brakeGrip).toBeGreaterThan(0);
    expect(car.speed).toBeLessThan(velocity.length());
  });
});
