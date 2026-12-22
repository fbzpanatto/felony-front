import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CONFIG, VEHICLE_SPECS } from '../models/constants';
import { Vehicle } from '../models/vehicle';
import { loadCircuit } from './challenges/circuit/circuit-pack';
import { circuitRoute } from './challenges/circuit/circuit-track';
import { DriftRun } from './challenges/drift-run';
import { mountainRoute } from './challenges/mountain/campos-route';
import { loadTrack } from './challenges/mountain/mountain-tracks';
import { TyreContactService } from './challenges/tyre-contact.service';
import { attachTrailer } from './traffic/trailer';
import { FlightService } from './flight.service';

const dt = CONFIG.FIXED_DT;
const crest = (tick: number) => Math.min(tick, 6) * .06;

describe('Shared vehicle flight', () => {
  let tyres: TyreContactService;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
    tyres = TestBed.inject(TyreContactService);
    expect(tyres.flight).toBe(TestBed.inject(FlightService));
  });

  for (const name of ['sp123','haruna','rastro','interlagos'] as const) {
    it('releases all tyres over a controlled crest and lands once on ' + name, async () => {
      if (name !== 'interlagos') await loadTrack(name);
      const route = name === 'interlagos' ? circuitRoute(await loadCircuit()) : mountainRoute(name,'down');
      let tick = 0;
      const run = new DriftRun({ ...route, support(car) {
        route.support(car);
        car.roadY = crest(tick);
      } }, 'bavarian', VEHICLE_SPECS.bavarian, { linearity: 0, saturation: 100 }, 0, {}, tyres);
      const { car, flight } = run;
      const contact = tyres.forces(run)!;
      car.speed = 18;
      car.vel.set(18 * Math.sin(car.angle),18 * Math.cos(car.angle));
      let air = 0, landings = 0;
      for (; tick < 100; tick++) {
        run.tick('B');
        if (flight.landing > 0) landings++;
        if (!flight.airborne) continue;
        air++;
        expect(car.roadY).toBeGreaterThan(crest(tick));
        expect(contact.wheels.every(w => !w.grip && !w.wheel.normalForce)).toBeTrue();
        expect([contact.driveGrip,contact.brakeGrip]).toEqual([0,0]);
      }
      expect(air).toBeGreaterThan(10);
      expect(landings).toBe(1);
      expect(contact.suspension.inFlight).toBeFalse();
      expect(contact.driveGrip).toBeGreaterThan(0);
    });
  }

  it('lets a tractor and the trailer axle cross the same crest at different times', () => {
    const { street } = tyres;
    const tractor = new Vehicle('traffic','semi',0);
    const trailer = attachTrailer(tractor);
    tractor.speed = trailer.speed = 18;
    let separate = false, later = false;
    for (let i = 0; i < 125; i++) {
      const { flight } = street.step({},tractor,dt);
      tractor.roadY = crest(i);
      street.settle(tractor,dt);
      const ground = crest(Math.max(0,i-30));
      const height = street.trailerHeight(trailer,0,0,dt,ground);
      if (flight.airborne && i < 30 && trailer.suspension!.wheels.some(w => w.normalForce > 0)) separate = true;
      if (!flight.airborne && height > ground && trailer.suspension!.wheels.every(w => !w.normalForce)) later = true;
    }
    expect(separate && later).toBeTrue();
    expect(trailer.suspension!.inFlight).toBeFalse();
  });

  it('isolates vehicles, absorbs millimetre seams and resets height on teleport', () => {
    const { street } = tyres;
    const car = new Vehicle('player','bavarian',0);
    const cop = new Vehicle('police','sedan',0);
    car.speed = cop.speed = 20;
    const city = { isOnRoad: () => true };
    for (let i = 0; i < 16; i++) {
      street.step(city,car,dt);
      street.step(city,cop,dt);
      car.roadY = crest(i);
      cop.roadY = i % 2 * .003;
      street.settle(car,dt);
      street.settle(cop,dt);
      expect(cop.suspension!.inFlight).toBeFalse();
    }
    const { flight } = street.step(city,car,dt);
    expect(flight.airborne).toBeTrue();
    car.pos.set(1040,200);
    car.roadY = -10;
    street.settle(car,dt);
    expect(flight.airborne).toBeFalse();
    expect(flight.landing).toBe(0);
    expect(street.step(city,car,dt).road.brakeGrip).toBeGreaterThan(0);
  });
});
