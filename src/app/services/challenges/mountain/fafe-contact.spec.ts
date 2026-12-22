import { Group, Mesh } from 'three';
import { CONFIG, VEHICLE_SPECS } from '../../../models/constants';
import { DriftRun } from '../drift-run';
import { segment } from '../course';
import { mountainRoute, type MountainRoute } from './campos-route';
import { loadTrack, runSurface } from './mountain-tracks';
import { FAFE_VERGE, panelId } from './fafe-contact';
import { rallyTile } from './fafe-event';
import { updateTape } from './fafe-tape';

describe('Fafe recovery on the grass', () => {
  const dt = CONFIG.FIXED_DT;
  let route: MountainRoute;
  beforeAll(async () => {
    await loadTrack('fafe');
    route = mountainRoute('fafe','down');
  });

  function drive(type: 'delta' | 'escort', meters: number, offset: number, yaw = 0) {
    const run = new DriftRun(route, type, VEHICLE_SPECS[type], { linearity: 0, saturation: 100 }, undefined, runSurface('fafe'));
    const { car } = run;
    const s = route.sections.find(s => s.meters >= meters)!;
    car.pos.set(s.p.x + s.tz * offset, s.p.z - s.tx * offset);
    car.angle = Math.atan2(s.tx, s.tz) + yaw;
    car.speed = 23;
    car.vel.set(Math.sin(car.angle) * car.speed, Math.cos(car.angle) * car.speed);
    route.support(car);
    return run;
  }

  for (const type of ['delta','escort'] as const) {
    for (const m of [100,4470,9160]) {
      it('slows ' + type + ' according to the tyres off the road at ' + m, () => {
        const runs = [0, 2.7, -2.7, 4.25].map(d => drive(type,m,d));
        for (const run of runs) {
          for (let i = 0; i < 6; i++) run.tick('A');
          expect(run.impact).toBe(0);
        }
        const [clean,left,right,out] = runs;
        const onRoad = clean.rally!.forces;
        expect(onRoad.wheels.every(w => w.surfaceGrip === 1)).toBeTrue();
        expect(onRoad.driveGrip).toBeGreaterThan(left.rally!.forces.driveGrip);
        expect(left.rally!.forces.yawRate).toBeGreaterThan(0);
        expect(right.rally!.forces.yawRate).toBeLessThan(0);
        expect(left.car.speed).toBeLessThan(clean.car.speed);
        expect(out.car.speed).toBeLessThan(left.car.speed);
        expect(out.rally!.forces.driveGrip).toBeLessThan(left.rally!.forces.driveGrip);
        expect(left.rally!.broken.size).toBe(0);
        expect(out.rally!.broken.size).toBeGreaterThan(0);
      });
    }

    it('loads only the front tyre that leaves the asphalt and regains grip on return for ' + type, () => {
      const { car, rally } = drive(type,4470,2.33,.27);
      const { forces } = rally!;
      for (let i=0; i<12; i++) rally!.step(dt,i,false);
      expect(forces.wheels.filter(w => w.surfaceGrip < 1).length).toBe(1);
      expect(forces.frontGrip).toBeLessThan(forces.rearGrip);
      car.pos.copy(drive(type,4470,0).car.pos);
      for (let i=12; i<40; i++) rally!.step(dt,i,false);
      expect(forces.frontGrip).toBeCloseTo(1,5);
      expect(forces.drag).toBeCloseTo(0,5);
    });

    it('breaks each panel once on the ground and retains the outer bank for ' + type, () => {
      const { car, rally } = drive(type,100,4.25);
      const f = rally!;
      f.step(dt,1,true);
      expect(f.broken.size).toBe(0);
      f.step(dt,2,false);
      expect(f.snap).toBeGreaterThan(0);
      expect(f.broken.has(panelId(100,1))).toBeTrue();
      expect(f.broken.has(panelId(100,-1))).toBeFalse();
      f.step(dt,3,false);
      expect(f.snap).toBe(0);
      expect(f.broken.get(panelId(100,1))).toBe(2);
      const from = car.pos.clone();
      const overshoot = drive(type,100,5.5).car.pos;
      car.pos.copy(overshoot);
      route.collide(car,from.x,from.y,car.angle);
      expect(car.pos.distanceTo(overshoot)).toBeGreaterThan(.3);
      expect(route.sample(car.pos.x,car.pos.y).offset + car.spec.wid/2).toBeLessThan(3.3 + FAFE_VERGE + .02);
      expect(drive(type,100,4.25).rally!.broken.size).toBe(0);
    });
  }

  it('accepts recovery across a timing gate and still rejects shortcuts', () => {
    const { course } = route, leg = segment(course,0);
    for (const d of [4.25, 6.1]) {
      const { attempt, car } = drive('delta',0,0);
      car.pos.set(leg.b[0] + leg.cos*d + leg.sin*.1,leg.b[1] - leg.sin*d + leg.cos*.1);
      attempt.tick(dt,car);
      if (d < 5) {
        expect(attempt.gate).toBe(1);
        expect(attempt.result).toBeNull();
      } else expect(attempt.result?.reason).toBe('Você perdeu o portal.');
    }
  });

  it('drops the hit tape in place and restores the cached batch on restart', () => {
    const root = new Group(), tile = new Group();
    root.add(tile);
    const start = route.sections.findIndex(s => s.meters >= 90);
    rallyTile(tile,route,Array.from({length:22},(_,i) => start+i));
    const mesh = tile.getObjectByName('Fafe · Fitas e balizas') as Mesh;
    const p = mesh.geometry.getAttribute('position'), initial = Array.from(p.array);
    const broken = new Map([[panelId(100,1),1]]);
    updateTape(root,broken,10);
    const falling = Array.from(p.array);
    expect(falling).not.toEqual(initial);
    updateTape(root,broken,40);
    expect(Array.from(p.array)).not.toEqual(falling);
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) === initial[3*i+1]) continue;
      expect(p.getY(i)).toBeLessThan(route.sample(p.getX(i),p.getZ(i)).height + .15);
    }
    updateTape(root,new Map(),0);
    expect(Array.from(p.array)).toEqual(initial);
  });
});
