import * as T from 'three';
import type { Vehicle } from '../../../models/vehicle';
import type { RealRoad } from '../../places/real-road/real-road';
import { heading, sheds } from './leaf-blades';
import { mountainRoute } from './campos-route';
import { loadTrack } from './mountain-tracks';
import { roadLeaves } from './road-leaves';
import { serraLeaves } from './serra-leaves';

const DT = 1 / 60;

function pass(route: RealRoad, start: number) {
  const field = roadLeaves(sheds.haruna!, route), { sections } = route;
  const car = {
    pos: new T.Vector2(), vel: new T.Vector2(), angle: 0, roadY: 0, halfLen: 2.25, spec: { len: 4.5, wid: 1.85, hgt: 1.3 },
  } as unknown as Vehicle;
  let meters = start;
  function drive(speed: number, slip: number, seconds: number) {
    let lifted = 0, widest = 0, highest = 0;
    for (let k = 0; k < Math.max(1, seconds / DT); k++) {
      meters += speed * DT;
      const { p, tx, tz } = sections[sections.findIndex(s => s.meters > meters)];
      car.pos.set(p.x, p.z);
      car.vel.set(tx * speed, tz * speed);
      car.angle = Math.atan2(tx, tz) + slip;
      car.roadY = p.y;
      heading.value.set(Math.sin(car.angle), Math.cos(car.angle));
      field.advance(DT, car);
      const air = field.leaves.filter(leaf => !leaf.hidden && leaf.y - leaf.ground > .3);
      lifted = Math.max(lifted, air.length);
      for (const leaf of air) {
        widest = Math.max(widest, route.surfaceSample(leaf.x, leaf.z).offset);
        highest = Math.max(highest, leaf.y - leaf.ground);
      }
    }
    return { lifted, widest, highest };
  }
  return { field, drive };
}

describe('Leaves on the road', () => {
  let route: RealRoad;
  beforeAll(async () => {
    await loadTrack('haruna');
    route = mountainRoute('haruna', 'down');
  });

  it('cover every stretch of the road and lie on it', () => {
    for (const start of [100, 2000, 5000]) {
      const { field, drive } = pass(route, start);
      drive(0, 0, 0);
      const stretches = new Array(9).fill(0);
      for (const leaf of field.leaves) {
        const road = route.surfaceSample(leaf.x, leaf.z);
        expect(Math.abs(leaf.y - road.height)).toBeLessThan(.05);
        const band = Math.floor((road.along - start + 20) / 10);
        if (band in stretches) stretches[band]++;
      }
      expect(Math.min(...stretches)).toBeGreaterThan(60);
    }
  });

  it('stay down around a parked car', () => {
    expect(pass(route, 300).drive(0, 0, 1).lifted).toBe(0);
  });

  it('fly in greater number and farther in a slide, then all come back to the ground', () => {
    const { field, drive } = pass(route, 300);
    const straight = pass(route, 300).drive(18, 0, 2), slide = drive(18, .65, 2);
    expect(straight.lifted).toBeGreaterThan(20);
    expect(slide.lifted).toBeGreaterThan(1.3 * straight.lifted);
    expect(slide.widest).toBeGreaterThan(straight.widest);
    expect(slide.highest).toBeLessThan(4);
    expect(drive(0, 0, 4).lifted).toBeGreaterThan(0);
    expect(field.leaves.every(leaf => leaf.hidden || leaf.y - leaf.ground < .05)).toBeTrue();
  });

  it('belong to Haruna and Rastro only', () => {
    expect(serraLeaves('rastro', route)).toBeDefined();
    expect(serraLeaves('sp123', route)).toBeUndefined();
    expect(serraLeaves('fafe', route)).toBeUndefined();
  });
});
