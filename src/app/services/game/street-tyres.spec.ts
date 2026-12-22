import { Injector } from '@angular/core';
import { Scene } from 'three';
import { CONFIG, VEHICLE_SPECS } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import type { WheelFinish } from '../../models/vehicle-physics';
import { DriftRun } from '../challenges/drift-run';
import { mountainRoute } from '../challenges/mountain/campos-route';
import { loadTrack } from '../challenges/mountain/mountain-tracks';
import { FlightService } from '../flight.service';
import { TerrainService } from '../terrain.service';
import { TyreEffectsService } from '../tyre-effects.service';
import { WheelDynamicsService } from '../wheel-dynamics.service';
import { SuspensionService } from '../suspension.service';
import { TyreContactService } from '../challenges/tyre-contact.service';
import { TyreEffects } from '../challenges/tyre-effects';
import { Ground, tyreSurface } from '../challenges/tyre-grip';
import type { CityService } from '../city.service';
import { PlayerDriving } from './player-driving';
import { streetSurface } from './street-tyres';

const dt = CONFIG.FIXED_DT;
const city = (at: (x: number, z: number) => WheelFinish) => ({
  wheelSurface(x: number, z: number) {
    const finish = at(x, z);
    return { y: 40, absoluteY: true, grass: finish === 'grass', finish };
  },
});

describe('Street and drift tyre contact', () => {
  const tyres = Injector.create({ providers: [WheelDynamicsService, SuspensionService, TerrainService, FlightService, TyreEffectsService, TyreContactService] }).get(TyreContactService);
  const street = tyres.street;
  afterEach(() => street.reset());

  it('loads and cleans only the tyres crossing the verge, even after a vehicle swap', () => {
    const scene = new Scene(), fx = new TyreEffects();
    const player = new Vehicle('player','bavarian',0);
    player.angle = 0;
    player.vel.set(0,15);
    player.speed = 15;
    const world = city(x => x > 0 ? 'grass' : 'asphalt');
    const step = (x: number, z: number) => {
      player.pos.set(x,z);
      const terrain = street.step(world,player,dt);
      fx.attach(scene,player,terrain.road,{ height: () => 40 });
      fx.step(dt,'HIGH');
      return terrain;
    };
    const { road, offroad } = step(0,0);
    expect(offroad).toBe(0);
    for (let i = 1; i <= 12; i++) step(0,i/4);
    expect(fx.trail!.tyres.filter(t => t.intensity > 0).length).toBe(2);
    expect(road.yawRate).toBeGreaterThan(0);
    for (const w of road.wheels) expect(w.residue.grass).toBeCloseTo(Number(w.x > 0),10);
    const replacement = new Vehicle('player','bavarian',0);
    expect(street.step(world,replacement,dt).road.wheels.every(w => !w.residue.grass)).toBeTrue();
    expect(step(-2,3).road).toBe(road);
    for (let i = 1; i <= 8; i++) step(-2,3+i/4);
    expect(road.wheels.filter(w => w.residue.grass > 0).length).toBe(2);
    expect(road.driveGrip).toBeLessThan(1);
    expect(scene.children.some(node => node.visible && 'geometry' in node)).toBeTrue();
    for (let i = 1; i <= 48; i++) step(-2,5+i/4);
    expect(road.driveGrip).toBeCloseTo(1,5);
    expect(road.wheels.every(w => !w.residue.grass)).toBeTrue();
    fx.reset();
    expect(scene.children.length).toBe(0);
    street.reset();
    expect(step(0,0).road).not.toBe(road);
    fx.reset();
  });

  it('uses the injected service in free driving and stops tyre sound on foot', () => {
    const player = new Vehicle('player','bavarian',0);
    player.angle = 0;
    player.pos.set(1000,1000);
    player.speed = 16;
    player.vel.set(0,16);
    const world = {
      ...city(x => x > 1000 ? 'grass' : 'asphalt'), tyres, streetWorld: {},
      isOnRoad: () => true, collideBuildings: () => null, collideSignals: () => null, smashProps: () => 0,
    } as unknown as CityService;
    const scene = new Scene();
    const tyreNoise = jasmine.createSpy('tyreNoise');
    const step = spyOn(street,'step').and.callThrough();
    const drive = new PlayerDriving({ player, state: 'PLAYING', onFoot: false, distance: 0 } as never,
      {} as never, { quality: () => 'HIGH' } as never, { scene, setNitro: () => undefined } as never,
      { tyreNoise } as never, world);
    for (let i = 0; i < 6; i++) drive.step(dt);
    expect(step).toHaveBeenCalledTimes(6);
    const { road } = step.calls.mostRecent().returnValue;
    expect(road.wheels.filter(w => w.residue.grass > 0).length).toBe(2);
    drive.tyreAudio(true);
    expect(tyreNoise.calls.mostRecent().args[1]).toBeGreaterThan(0);
    drive.tyreAudio(false);
    expect(tyreNoise).toHaveBeenCalledWith([],0);
    drive.reset();
    expect(scene.children.length).toBe(0);
  });

  it('uses the same contact, vibration, drag and deposits for each material as the replay', () => {
    const finishes: [WheelFinish, Ground][] = [
      ['grass',Ground.Grass], ['soil',Ground.Soil], ['gravel',Ground.Gravel], ['paving',Ground.Paved],
      ['kerb',Ground.Kerb], ['paint',Ground.Paint], ['runoff',Ground.Runoff], ['asphalt',Ground.Asphalt],
    ];
    for (const [finish,code] of finishes) {
      const world = city(() => finish);
      const a = new Vehicle('traffic','sedan',0), b = new Vehicle('traffic','sedan',0);
      const reference = tyres.contact(b, () => ({ height: 40, finish: code }));
      for (let i = 0; i < 10; i++) {
        for (const car of [a,b]) {
          car.pos.set(0,i*.25);
          car.angle = 0;
          car.roadY = 40;
          car.vel.set(0,15);
          car.speed = 15;
        }
        tyres.sample(reference,dt,false);
        const { road, offroad } = street.step(world,a,dt);
        expect(offroad).toBe(CONFIG.OFFROAD_GRAVEL * reference.gravel);
        expect(road.wheels[0].point.finish).toBe(code);
        expect(road.wheels[0].residue).toEqual(reference.wheels[0].residue);
        expect(road.wheels[0].wheel.roughness).toBe(reference.wheels[0].wheel.roughness);
        expect([road.driveGrip,road.brakeGrip,road.drag]).toEqual([reference.driveGrip,reference.brakeGrip,reference.drag]);
      }
    }
  });

  it('keeps paving, gutters, slopes and stacked streets distinct from grass', () => {
    const car = new Vehicle('player','sedan',0);
    const world = city(x => x > 0 ? 'paving' : 'grass');
    car.roadGrade = .12;
    car.gutterProbe = (_x, _z, hit) => hit.offset = .3;
    const gutter = streetSurface(world,car,-1,0);
    expect(gutter.finish).toBe(Ground.Asphalt);
    expect(gutter.height).toBeLessThan(40);
    car.gutterProbe = undefined;
    expect(streetSurface(world,car,1,0).finish).toBe(Ground.Paved);
    expect(street.step(world,car,dt).road.grade).toBe(car.roadGrade);
    car.deckLevel = 1;
    expect(streetSurface(world,car,-1,0).finish).toBe(Ground.Asphalt);
    car.deckLevel = 0;
    car.roadSegS = 1;
    expect(streetSurface(world,car,-1,0).finish).toBe(Ground.Asphalt);
  });

  it('normalizes grip per axle for bikes, dual tyres and three axles', () => {
    const world = city(() => 'grass');
    for (const type of ['moto','truck','semi'] as const) {
      const car = new Vehicle('player',type,0);
      for (let i = 0; i < 60; i++) street.step(world,car,dt);
      const { road } = street.step(world,car,dt);
      expect(road.frontGrip).toBeCloseTo(tyreSurface(Ground.Grass).grip,5);
      expect(road.rearGrip).toBeCloseTo(road.frontGrip,5);
      expect(tyres.skidOn(true,road)).toBeFalse();
    }
  });

  it('carries rolling drag through a reverse turn', () => {
    const speed = (finish: WheelFinish) => {
      const car = new Vehicle('player','sedan',0);
      car.speed = -9;
      car.vel.set(0,-9);
      const terrain = street.step(city(() => finish),car,dt);
      car.step(dt,{ throttle: 0, steer: 1, brake: 0, handbrake: true },true,0,terrain);
      expect(car.angle).toBeLessThan(0);
      return car.groundSpeed();
    };
    expect(speed('grass')).toBeLessThan(speed('asphalt'));
  });

  it('matches the headless drift replay on a mixed shoulder and preserves axle grade', async () => {
    await loadTrack('sp123');
    const route = mountainRoute('sp123','down');
    const s = route.sections.find(section => section.meters > 120 && section.gutters)!;
    const x = s.p.x + s.tz*(s.radius + .28), z = s.p.z - s.tx*(s.radius + .28);
    expect(route.driftSurface(x,z).finish).toBe(Ground.Asphalt);
    const runs = [tyres,undefined].map(service => {
      const run = new DriftRun(route,'bavarian',VEHICLE_SPECS.bavarian,{ linearity: 0, saturation: 100 },0,{},service);
      const car = run.car;
      car.pos.set(x,z);
      car.angle = Math.atan2(s.tx,s.tz);
      car.speed = 12;
      car.vel.set(s.tx*12,s.tz*12);
      route.support(car);
      const grade = car.roadGrade;
      run.tick('B');
      expect(run.contact!.grade).toBe(grade);
      expect(run.contact!.wheels.filter(w => tyreSurface(w.point.finish).loose).length).toBe(2);
      return run;
    });
    expect(runs[0].car.pos).toEqual(runs[1].car.pos);
    expect(runs[0].car.vel).toEqual(runs[1].car.vel);
  });
});
