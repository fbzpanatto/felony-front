import * as T from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { RAIL_OFFSET, type RealRoad } from '../../places/real-road/real-road';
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

  it('line both rails along the whole stretch and leave the lanes nearly clean', () => {
    for (const start of [100, 2000, 5000]) {
      const { field, drive } = pass(route, start);
      drive(0, 0, 0);
      const stretches = new Array(12).fill(0), sides = [0, 0];
      let lanes = 0, all = 0;
      for (const leaf of field.leaves) {
        const road = route.surfaceSample(leaf.x, leaf.z);
        expect(leaf.y - road.height).toBeGreaterThan(0);
        expect(leaf.y - road.height).toBeLessThan(.12);
        expect(road.offset).toBeLessThan(road.radius + RAIL_OFFSET);
        const band = Math.floor((road.along - start + 20) / 12);
        if (!(band in stretches)) continue;
        all++;
        if (road.offset < road.radius - 1) lanes++;
        else if (road.offset > road.radius) {
          stretches[band]++;
          sides[road.side! < 0 ? 0 : 1]++;
        }
      }
      expect(lanes / all).toBeLessThan(.12);
      expect(Math.min(...stretches)).toBeGreaterThan(50);
      expect(Math.min(...sides)).toBeGreaterThan(.3 * all);
    }
  });

  it('send only the leaves that moved to the graphics card', () => {
    const { field, drive } = pass(route, 990);
    drive(0, 0, 0);
    const at = (field.root.geometry as T.BufferGeometry).getAttribute('at') as T.BufferAttribute;
    at.clearUpdateRanges();
    drive(0, 0, 0);
    const sent = at.updateRanges.reduce((sum, range) => sum + range.count, 0);
    expect(sent).toBeLessThan(.3 * at.array.length);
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
    expect(field.leaves.every(leaf => leaf.hidden || leaf.y - leaf.ground < .12)).toBeTrue();
  });

  it('belong to Haruna and Rastro only', () => {
    expect(serraLeaves('rastro', route)).toBeDefined();
    expect(serraLeaves('sp123', route)).toBeUndefined();
    expect(serraLeaves('fafe', route)).toBeUndefined();
  });
});
