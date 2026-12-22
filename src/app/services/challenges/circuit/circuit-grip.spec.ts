import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { DriftRun } from '../drift-run';
import { TyreContact } from '../tyre-contact';
import { Ground, loadCircuit } from './circuit-pack';
import { circuitRoute, type CircuitRoute } from './circuit-track';

const dt = CONFIG.FIXED_DT;
const coast = { throttle: 0, brake: 0, handbrake: false, steer: 0 };

function drive(finish: (x: number, z: number) => Ground, controls = coast) {
  const car = new Vehicle('player', 'bavarian', 0xffffff);
  car.angle = 0;
  car.pos.set(0, 0);
  car.speed = 28;
  car.vel.set(0, car.speed);
  const road = new TyreContact(car, (x, z) => ({ height: 0, rise: 0, stripe: -1, finish: finish(x, z) }));
  for (let i = 0; i < 30; i++) {
    road.step(dt);
    car.step(dt, controls, true, road.grade, { road });
  }
  return { car, road };
}

describe('Interlagos runoff', () => {
  let route: CircuitRoute;
  beforeAll(async () => { route = circuitRoute(await loadCircuit()); });

  it('uses the deck, pit and raised kerbs before the survey beneath them', () => {
    const { track, pit, surfaceSample } = route;
    for (const strip of [track, pit]) {
      for (let i = 0; i < strip.segments; i += 5) {
        expect(surfaceSample(...strip.point(i)).finish).toBe(Ground.Asphalt);
      }
    }
    expect(surfaceSample(...track.point(190, track.left[190] + .6)).finish).toBe(Ground.Kerb);
    expect(surfaceSample(...track.point(0, track.left[0] + .7)).finish).toBe(Ground.Paint);
    expect(surfaceSample(...track.point(186, track.left[186] + 3.3)).finish).toBe(Ground.Runoff);
  });

  it('loads the two tyres on the lawn beside the Senna S separately on either side', () => {
    const { track } = route;
    for (const side of ['left', 'right'] as const) {
      const run = new DriftRun(route, 'bavarian', CONFIG.VEHICLES.bavarian, { linearity: 0, saturation: 100 });
      const { car, contact } = run;
      const sign = side === 'left' ? 1 : -1;
      const i = side === 'left' ? 224 : 189;
      const [x, z] = track.point(i, sign * (track[side][i] + 1.7));
      for (let tick = 0; tick < 20; tick++) {
        car.pos.set(x, z);
        car.angle = Math.atan2(-track.nz[i], track.nx[i]);
        car.speed = 24;
        car.vel.set(Math.sin(car.angle) * car.speed, Math.cos(car.angle) * car.speed);
        route.support(car);
        run.tick('A');
      }
      expect(contact!.wheels.filter(w => w.grip < .4).length).toBe(2);
      for (const w of contact!.wheels) {
        if (w.x * sign > 0) expect(w.grip).toBeLessThan(.4);
        else expect(w.grip).toBeGreaterThan(.7);
      }
      expect(contact!.yawRate * sign).toBeGreaterThan(0);
    }
  });

  it('unloads only the tyre leaving a raised kerb and recovers after touchdown', () => {
    const { track } = route;
    const car = new Vehicle('player', 'bavarian', 0);
    const road = route.createContact(car);
    const i = 190;
    car.angle = Math.atan2(-track.nz[i], track.nx[i]) + .36;
    car.pos.set(...track.point(i, track.left[i] - .68));
    route.support(car);
    for (let tick = 0; tick < 50; tick++) road.step(dt);
    const raised = road.wheels.filter(w => w.rise > .035);
    expect(raised.length).toBe(1);
    car.pos.set(...track.point(i, 0));
    route.support(car);
    road.step(dt);
    expect(raised[0].wheel.normalForce).toBe(0);
    expect(raised[0].grip).toBe(0);
    expect(road.wheels.filter(w => w.grip > 0).length).toBe(3);
    expect(road.frontGrip).toBeCloseTo(.5, 5);
    expect(road.rearGrip).toBe(1);
    for (let tick = 0; tick < 65; tick++) road.step(dt);
    expect(raised[0].grip).toBeCloseTo(1, 5);
  });

  it('pulls towards the soft side, with less traction even while the centre stays on asphalt', () => {
    const throttle = { ...coast, throttle: 1 };
    const clean = drive(() => Ground.Asphalt, throttle);
    const lawn = drive(() => Ground.Grass, throttle);
    for (const side of [-1, 1]) {
      const { car, road } = drive(x => side * x > .5 ? Ground.Grass : Ground.Asphalt, throttle);
      expect(Math.abs(car.pos.x)).toBeLessThan(.5);
      expect(car.angle * side).toBeGreaterThan(.01);
      expect(car.speed).toBeLessThan(clean.car.speed);
      expect(car.speed).toBeGreaterThan(lawn.car.speed);
      for (const front of [true, false]) {
        const axle = road.wheels.filter(w => w.front === front);
        expect(axle.reduce((sum, w) => sum + w.surfaceGrip / 2, 0)).toBeCloseTo(.67, 2);
        const expected = axle.reduce((sum, w) => sum + w.surfaceGrip * w.wheel.gripScale / 2, 0);
        expect(front ? road.frontGrip : road.rearGrip).toBeCloseTo(expected, 6);
      }
    }
  });

  it('lengthens braking and opens the line progressively across the different surfaces', () => {
    const surfaces = [Ground.Asphalt, Ground.Paved, Ground.Runoff, Ground.Grass];
    const braking = surfaces.map(s => drive(() => s, { ...coast, brake: 1 }).car.speed);
    const turning = surfaces.map(s => drive(() => s, { ...coast, steer: 1 }).car.angle);
    for (let i = 1; i < surfaces.length; i++) {
      expect(braking[i]).toBeGreaterThan(braking[i - 1]);
      expect(turning[i]).toBeLessThan(turning[i - 1]);
    }
    expect(drive(() => Ground.Soil).car.speed).toBeLessThan(drive(() => Ground.Paved).car.speed);
  });

  it('recovers grip smoothly per axle without triggering kerb impacts', () => {
    const car = new Vehicle('player', 'bavarian', 0xffffff);
    car.pos.set(0, 0);
    car.angle = 0;
    const road = new TyreContact(car, (_x, z) => ({
      height: 0, rise: 0, stripe: -1, finish: z < 0 ? Ground.Grass : Ground.Asphalt,
    }));
    for (let i = 0; i < 30; i++) road.step(dt);
    expect(road.frontGrip).toBe(1);
    expect(road.driveGrip).toBeLessThan(.4);
    car.pos.y = 5;
    road.step(dt);
    expect(road.driveGrip).toBeGreaterThan(.4);
    expect(road.driveGrip).toBeLessThan(.9);
    for (let i = 0; i < 30; i++) road.step(dt);
    expect(road.driveGrip).toBeCloseTo(1, 5);
    expect(road.drag).toBeCloseTo(0, 5);
    expect(road.wheels.every(w => w.hit === 0)).toBeTrue();
  });
});
