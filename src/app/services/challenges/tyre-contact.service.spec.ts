import { provideExperimentalZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CONFIG, VEHICLE_SPECS } from '../../models/constants';
import { loadCircuit } from './circuit/circuit-pack';
import { circuitRoute, type CircuitRoute } from './circuit/circuit-track';
import { DriftRun } from './drift-run';
import { mountainRoute, type MountainRoute } from './mountain/campos-route';
import { loadTrack, runSurface } from './mountain/mountain-tracks';
import { TyreContact } from './tyre-contact';
import { TyreContactService } from './tyre-contact.service';
import { Ground } from './tyre-grip';

describe('Shared Angular tyre physics', () => {
  const throttle = { linearity: 0, saturation: 100 };
  let gp: CircuitRoute, fafe: MountainRoute;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideExperimentalZonelessChangeDetection()] });
  });
  beforeAll(async () => {
    const [pack] = await Promise.all([loadCircuit(),loadTrack('fafe')]);
    gp = circuitRoute(pack);
    fafe = mountainRoute('fafe','down');
  });

  it('uses a single injector and independent tyre sets on each car, including a restart', () => {
    const tyres = TestBed.inject(TyreContactService);
    const mount = spyOn(tyres,'mount').and.callThrough(), step = spyOn(tyres,'step').and.callThrough();
    const circuit = new DriftRun(gp,'bavarian',VEHICLE_SPECS.bavarian,throttle,undefined,{},tyres);
    const start = () => new DriftRun(fafe,'delta',VEHICLE_SPECS.delta,throttle,undefined,runSurface('fafe'),tyres);
    const rally = start();
    circuit.tick('B');
    rally.tick('B');
    expect(step).toHaveBeenCalledTimes(2);
    const a = tyres.forces(circuit)!, b = tyres.forces(rally)!;
    expect(a instanceof TyreContact).toBeTrue();
    expect(b instanceof TyreContact).toBeTrue();
    expect(a.wheels[0].point.finish).toBe(Ground.Asphalt);
    expect(b.wheels[0].point.finish).toBe(Ground.Gravel);
    expect(tyres.offroad(rally,CONFIG.OFFROAD_GRAVEL)).toBe(CONFIG.OFFROAD_GRAVEL);
    circuit.car.drifting = rally.car.drifting = true;
    expect(tyres.skid(circuit)).toBeTrue();
    expect(tyres.skid(rally)).toBeFalse();
    b.wheels[0].residue.grass = 1;
    expect(a.wheels[0].residue.grass).toBe(0);
    expect(tyres.forces(start())!.wheels[0].residue.grass).toBe(0);
    expect(mount).toHaveBeenCalledTimes(3);
    rally.flight!.airborne = true;
    tyres.step(rally, CONFIG.FIXED_DT);
    expect(tyres.forces(rally)).toBe(b);
    expect([b.frontGrip,b.rearGrip,b.driveGrip]).toEqual([0,0,0]);
    expect(tyres.offroad(rally,CONFIG.OFFROAD_GRAVEL)).toBe(0);
  });

  it('matches headless replay when only one side leaves the road', () => {
    const tyres = TestBed.inject(TyreContactService);
    const s = fafe.sections.find(s => s.meters >= 100)!;
    const runs = [tyres,undefined].map(service => {
      const run = new DriftRun(fafe,'escort',VEHICLE_SPECS.escort,throttle,undefined,runSurface('fafe'),service);
      const { car } = run;
      car.pos.set(s.p.x+s.tz*2.9,s.p.z-s.tx*2.9);
      car.angle = Math.atan2(s.tx,s.tz);
      car.speed = 18;
      car.vel.set(s.tx*18,s.tz*18);
      fafe.support(car);
      for (let i=0; i<10; i++) run.tick('B');
      return run;
    });
    const [game,replay] = runs;
    expect(game.car.vel).toEqual(replay.car.vel);
    expect(game.car.pos).toEqual(replay.car.pos);
    expect(game.car.angle).toBe(replay.car.angle);
    expect(tyres.forces(game)!.wheels.filter(w => w.residue.grass > 0).length).toBe(2);
  });
});
