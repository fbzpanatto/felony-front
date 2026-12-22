import { Injector } from '@angular/core';
import { Group, Mesh, MeshBasicMaterial } from 'three';
import { desbloqueiosDoAvancado, setupPadrao } from '../models/car-setup';
import { CONFIG, VEHICLE_SPECS } from '../models/constants';
import { suspensionTuning } from '../models/suspension-tuning';
import type { VehicleType } from '../models/types';
import { Vehicle } from '../models/vehicle';
import { circuitRoute } from './challenges/circuit/circuit-track';
import { loadCircuit } from './challenges/circuit/circuit-pack';
import { DriftRun } from './challenges/drift-run';
import { mountainRoute } from './challenges/mountain/campos-route';
import { loadTrack, runSurface, tracks, type DriftTrack } from './challenges/mountain/mountain-tracks';
import { TyreContactService } from './challenges/tyre-contact.service';
import { SuspensionService } from './suspension.service';
import { attachTrailer } from './traffic/trailer';
import { FlightService } from './flight.service';
import { TerrainService } from './terrain.service';
import { TyreEffectsService } from './tyre-effects.service';
import { WheelDynamicsService } from './wheel-dynamics.service';

const dt = CONFIG.FIXED_DT;
const vehicle = (type: VehicleType = 'bavarian') => new Vehicle('player', type, 0);

describe('Independent wheel and chassis simulation', () => {
  const injector = Injector.create({ providers: [WheelDynamicsService, SuspensionService, TerrainService, FlightService, TyreEffectsService, TyreContactService] });
  const tyres = injector.get(TyreContactService);
  const chassis = injector.get(SuspensionService);
  const dynamics = injector.get(WheelDynamicsService);
  afterEach(() => tyres.street.reset());

  for (const type of Object.keys(VEHICLE_SPECS) as VehicleType[]) {
    it('balances the mass, isolates a kerb and limits landing travel for ' + type, () => {
      const car = vehicle(type), rig = chassis.mount(car);
      const [wheel, ...others] = rig.wheels;
      const mass = rig.wheels.reduce((kg, w) => kg + w.setup.sprung + w.setup.unsprung, 0);
      expect(mass).toBeCloseTo(car.spec.mass * 1000, 6);
      expect(rig.wheels.every(w => w.setup.unsprung > 0 && w.setup.sprung > 0
        && w.setup.spring > 0 && w.setup.rebound > w.setup.compression && w.setup.compression > 0)).toBeTrue();
      wheel.road = .055;
      chassis.step(car, dt);
      expect(wheel.travel).toBeGreaterThan(0);
      expect(wheel.body).toBeGreaterThan(0);
      expect(others.every(w => !w.travel && !w.body && w.normalForce === w.setup.staticLoad)).toBeTrue();
      for (let i = 0; i < 120; i++) chassis.step(car, dt);
      expect(wheel.body).toBeCloseTo(.055, 3);
      expect(wheel.hubSpeed).toBeCloseTo(0, 3);
      rig.lift(.6);
      expect(rig.wheels.every(w => !w.normalForce && w.travel < 0)).toBeTrue();
      rig.touchDown(9);
      chassis.step(car, dt);
      expect(rig.heave).toBeLessThan(0);
      let bounded = true;
      for (let i = 0; i < 180; i++) {
        chassis.step(car, dt);
        bounded &&= rig.wheels.every(w => w.normalForce >= 0 && w.travel >= -w.setup.droop - 1e-8
          && w.travel <= w.setup.bump + 1e-8 && Math.abs(w.body) < w.setup.bump + .03);
      }
      expect(bounded).toBeTrue();
      expect(rig.heave).toBeCloseTo(0, 4);
      expect(rig.wheels.every(w => Math.abs(w.normalForce - w.setup.staticLoad) < .1)).toBeTrue();
    });
  }

  it('uses the same wheel integration at 30 and 120 Hz and isolates two cars', () => {
    const a = chassis.mount(vehicle()), b = chassis.mount(vehicle());
    a.wheels[0].road = .04;
    a.step(1 / 30);
    expect(b.wheels[0].travel).toBe(0);
    b.wheels[0].road = .04;
    for (let i = 0; i < 4; i++) b.step(1 / 120);
    expect(a.wheels[0].travel).toBeCloseTo(b.wheels[0].travel, 9);
    expect(a.roll).toBeCloseTo(b.roll, 9);
  });

  it('recalibrates only the tuned axle and updates travel when changing the garage setup', () => {
    const car = vehicle(), rig = chassis.mount(car);
    const front = rig.corners.find(c => c.front)!.wheel, rear = rig.corners.find(c => !c.front)!.wheel;
    const f = front.setup, r = rear.setup;
    const unlocked = desbloqueiosDoAvancado({ suspension: 3, tire: 0, gearbox: 0, brake: 0 });
    const tuning = suspensionTuning({ ...setupPadrao(), advanced: { springFront: 2, rideHeight: 1 } }, unlocked);
    car.spec = { ...car.spec, suspensionTuning: tuning };
    chassis.step(car, dt);
    expect(front.setup.spring).toBeGreaterThan(f.spring);
    expect(rear.setup.spring).toBe(r.spring);
    expect(front.setup.bump).toBeLessThan(f.bump);
    expect(rear.setup.bump).toBeLessThan(r.bump);
  });

  it('maps reordered hubs, removes the grade and never steps twice during rendering', () => {
    const car = vehicle(), rig = chassis.mount(car);
    car.pos.set(0, 0);
    car.angle = 0;
    car.roadY = 34;
    car.onPlaceRoad = true;
    car.roadGrade = .09;
    car.mesh = new Group();
    car.body = new Group();
    car.mesh.add(car.body);
    car.wheels = [...rig.corners].reverse().map(({x, z}) => {
      const wheel = new Mesh();
      wheel.position.set(x, .33, z);
      car.body.add(wheel);
      return wheel;
    });
    car.rigSuspension();
    const advance = spyOn(dynamics, 'advance').and.callThrough();
    const { road } = tyres.street.step({
      wheelSurface: (x, z) => ({
        y: 34 + z * .09 + (x > 0 && z > 0 ? .05 : 0), absoluteY: true, finish: 'asphalt', grass: false,
      }),
    }, car, dt);
    expect(road.suspension).toBe(rig);
    const lamp = new MeshBasicMaterial();
    car.syncMesh(lamp, lamp, dt);
    car.syncMesh(lamp, lamp, dt);
    lamp.dispose();
    expect(advance).toHaveBeenCalledTimes(rig.wheels.length);
    for (const w of car.wheels) {
      if (w.position.x > 0 && w.position.z > 0) expect(w.position.y).toBeGreaterThan(.37);
      else expect(w.position.y).toBeCloseTo(.33, 7);
    }
    expect(car.chassisPivot!.rotation.z).toBeGreaterThan(0);
    expect(car.chassisPivot!.rotation.x).toBeLessThan(0);
    tyres.street.forget(car);
    expect(rig.wheels.every(w => w.travel === 0)).toBeTrue();
    expect(car.pitch).toBe(0);
    expect(car.roll).toBe(0);
  });

  it('unloads the affected axle after a sidewalk and restores grip on touchdown', () => {
    const car = vehicle();
    car.pos.set(0, 0);
    car.angle = 0;
    let height = .08;
    const world = { wheelSurface: (x: number, z: number) =>
      ({ y: x > 0 && z > 0 ? height : 0, grass: false, finish: 'asphalt' as const }) };
    for (let i = 0; i < 100; i++) tyres.street.step(world, car, dt);
    height = 0;
    const { road } = tyres.street.step(world, car, dt);
    expect(road.wheels.filter(w => !w.wheel.normalForce).length).toBe(1);
    expect(road.frontGrip).toBeCloseTo(.5, 6);
    expect(road.rearGrip).toBe(1);
    for (let i = 0; i < 60; i++) tyres.street.step(world, car, dt);
    expect(road.frontGrip).toBeCloseTo(1, 5);
  });

  it('drives suspension from the motion of traffic following a path', () => {
    const car = new Vehicle('traffic', 'sedan', 0);
    car.speed = 12;
    const position = car.pos.clone();
    for (let i = 0; i < 12; i++) tyres.street.follow({}, car, dt, 12.1, car.angle - .005);
    expect(car.pitch).toBeGreaterThan(0);
    expect(car.roll).toBeGreaterThan(0);
    expect(car.pos).toEqual(position);
  });

  it('steps the independent trailer and tractor wheel sets in free drive', () => {
    const tractor = vehicle('semi'), trailer = attachTrailer(tractor);
    const advance = spyOn(dynamics, 'advance').and.callThrough();
    tyres.street.step({}, tractor, dt);
    expect(tractor.suspension!.wheels.length).toBe(6);
    expect(trailer.suspension!.wheels.length).toBe(8);
    expect(advance).toHaveBeenCalledTimes(14);
  });

  it('uses the injected services once per physics tick on every challenge route', async () => {
    const throttle = { linearity: 0, saturation: 100 };
    const step = spyOn(chassis, 'step').and.callThrough();
    const check = (run: DriftRun) => {
      step.calls.reset();
      run.tick('B');
      expect(step).toHaveBeenCalledOnceWith(run.car, dt);
      const contact = tyres.forces(run)!;
      expect(run.car.suspension).toBe(contact.suspension);
      contact.wheels.forEach((w,i) => expect(w.wheel).toBe(run.car.suspension!.wheels[i]));
    };
    check(new DriftRun(circuitRoute(await loadCircuit()), 'bavarian', VEHICLE_SPECS.bavarian, throttle, 0, {}, tyres));
    for (const track of Object.keys(tracks) as DriftTrack[]) {
      await loadTrack(track);
      const type = track === 'fafe' ? 'delta' : 'bavarian';
      for (const direction of ['down', 'up'] as const) {
        check(new DriftRun(mountainRoute(track, direction), type, VEHICLE_SPECS[type], throttle, 0, runSurface(track), tyres));
      }
    }
  });
});
