import { Group, Mesh, MeshStandardMaterial } from 'three';
import { CONFIG, VEHICLE_SPECS } from '../../../models/constants';
import { DriftRun } from '../../challenges/drift-run';
import { mountainRoute, type MountainRoute } from '../../challenges/mountain/campos-route';
import { rallySurface } from '../../challenges/mountain/fafe-contact';
import { loadTrack, runSurface } from '../../challenges/mountain/mountain-tracks';
import { illustrateGravel, openVerges } from './rally-gravel';
import { pavementSteps } from './road-mesh';
import { drain } from '../../city/street-pacer';

describe('Fafe road relief', () => {
  let route: MountainRoute;
  beforeAll(async () => {
    await loadTrack('fafe');
    route = mountainRoute('fafe', 'down');
  });

  it('stays inside the suspension travel and leaves the tarmac, jump, start and finish graded', () => {
    const relief = route.relief!, stage = route.stage!, finish = route.sections.at(-1)!.meters;
    let low = 0, high = 0;
    for (let m = 0; m < finish; m += .7) for (let side = -5.7; side <= 5.7; side += .6) {
      const y = relief(m, side);
      low = Math.min(low, y);
      high = Math.max(high, y);
    }
    expect(low).toBeGreaterThan(-.17);
    expect(low).toBeLessThan(-.06);
    expect(high).toBeLessThan(.12);
    const graded = [0, finish, stage.jump, stage.jump - 40, (stage.vila[0] + stage.vila[1]) / 2, (stage.confurco[0] + stage.confurco[1]) / 2];
    for (const m of graded) for (const side of [-3, -.85, 0, .85, 3]) expect(relief(m, side)).toBe(0);
  });

  it('draws the ground at the height the wheels touch', () => {
    const start = route.sections.findIndex(s => s.meters > 2300), spans = Array.from({ length: 40 }, (_, i) => start + i);
    const deck = drain(pavementSteps(route, spans, openVerges, undefined, true));
    drain(illustrateGravel(new Group(), deck as Mesh, new MeshStandardMaterial(), route, spans));
    const { position, pavement } = deck.geometry.attributes, index = deck.geometry.index!;
    let worst = 0, checked = 0, uneven = 0;
    for (let k = 0; k < index.count; k += 7) {
      const v = index.getX(k), s = pavement.getY(v);
      if (pavement.getW(v) <= 0 || s < route.sections[start + 1].meters || s > route.sections[start + 38].meters) continue;
      const x = position.getX(v), z = position.getZ(v);
      worst = Math.max(worst, Math.abs(rallySurface(route, x, z).height - position.getY(v)));
      uneven = Math.max(uneven, Math.abs(route.relief!(s, pavement.getZ(v))));
      checked++;
    }
    expect(checked).toBeGreaterThan(500);
    expect(uneven).toBeGreaterThan(.03);
    expect(worst).toBeLessThan(.015);
  });

  for (const type of ['delta', 'escort'] as const) it('works the suspension of the ' + type + ' without throwing it in the air', () => {
    const run = new DriftRun(route, type, VEHICLE_SPECS[type], { linearity: 0, saturation: 100 }, undefined, runSurface('fafe'));
    const { car } = run, s = route.sections.find(section => section.meters >= 8250)!;
    car.pos.set(s.p.x, s.p.z);
    car.angle = Math.atan2(s.tx, s.tz);
    car.speed = 22;
    car.vel.set(Math.sin(car.angle) * 22, Math.cos(car.angle) * 22);
    route.support(car);
    let heave = 0, air = 0;
    for (let tick = 0; tick < 1.5 / CONFIG.FIXED_DT; tick++) {
      run.tick('A');
      heave = Math.max(heave, Math.abs(car.suspension!.heave));
      if (run.flight.airborne) air++;
    }
    expect(heave).toBeGreaterThan(.015);
    expect(air).toBe(0);
  });
});
