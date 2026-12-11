import { CONFIG } from '../../models/constants';
import { buildStreetWorld, DEFAULT_STREET_SEED } from '../city/street-world';
import type { GraphicsService } from '../graphics.service';
import { COURSES, type Course } from './course';
import { cityCourse } from './street-route';

function checkCourse(course: Course | null, paved: (x: number, z: number) => boolean): void {
  expect(course).not.toBeNull();
  if (!course) return;
  let from = course.start;
  for (const to of course.gates) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    expect(length).toBeGreaterThan(0);
    for (let m = 0; m < length; m++) {
      if (!paved(from[0] + (to[0] - from[0]) * m / length, from[1] + (to[1] - from[1]) * m / length)) {
        fail(course.name + ' crosses a non-road surface');
        return;
      }
    }
    from = to;
  }
  expect(course.cones.size).toBe(course.slalom ? 4 : 0);
}

describe('Challenge routes on the loaded road network', () => {
  it('keeps both licenses on the Organic City pavement', () => {
    const world = buildStreetWorld({} as GraphicsService, DEFAULT_STREET_SEED, true);
    const paved = (x: number, z: number) => world.ground.sample(x, z) && world.ground.isRoad;
    for (const def of COURSES) checkCourse(cityCourse(def, world, paved), paved);
  });
});
