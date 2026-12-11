import { VEHICLE_SPECS } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { PART_BY_ID } from '../garage/parts-catalog';
import { Attempt } from './attempt';
import { challengeVehicleSpec } from './challenge-vehicle';
import { Course, COURSES, DRIFT_LINK_SECONDS, FIRST_C_COURSE, stars } from './course';

describe('Driving challenges', () => {
  const route = (index: number, gates: Course['gates']): Course => ({ ...COURSES[index], start: [0, 0], gates, cones: new Map() });
  const car = () => new Vehicle('player', 'tofu86', 0xffffff);
  it('requires the entire rotated car to remain stopped for half a second', () => {
    const test = new Attempt(route(0, [[0, 506]])), driver = car();
    driver.pos.set(0, 501);
    test.tick(0.5, driver);
    expect(test.result).toBeNull();
    driver.angle = Math.PI / 2;
    driver.pos.set(0, 506);
    test.tick(0.49, driver);
    expect(test.result).toBeNull();
    test.tick(0.02, driver);
    expect(test.result?.stars).toBe(3);
  });
  it('counts down along the route to the near edge and distinguishes entering from fitting inside', () => {
    const test = new Attempt(route(0, [[0, 100], [100, 100]])), driver = car();
    test.tick(0.02, driver);
    expect(test.stopMeters).toBeNull();
    driver.pos.set(0, 74);
    test.tick(0.02, driver);
    expect(test.stopMeters).toBe(120);
    driver.pos.set(0, 100);
    test.tick(0.02, driver);
    expect(test.stopMeters).toBe(94);
    driver.angle = Math.PI / 2;
    driver.pos.set(94, 100);
    test.tick(0.02, driver);
    expect(test.stopMeters).toBe(0);
    expect(test.insideStop).toBeFalse();
    driver.pos.set(100, 100);
    test.tick(0.02, driver);
    expect(test.insideStop).toBeTrue();
    const timed = new Attempt(route(1, [[100, 100]]));
    timed.tick(0.02, driver);
    expect(timed.stopMeters).toBeNull();
  });
  it('fails an overshoot or a cone strike', () => {
    const stop = new Attempt(route(0, [[0, 506]])), cone = new Attempt({ ...route(2, [[-3, 35]]), cones: new Map([[0, [0, 35]]]) }), driver = car();
    driver.pos.set(0, 512);
    stop.tick(0.02, driver);
    driver.pos.set(0, 35);
    cone.tick(0.02, driver);
    expect(stop.result?.stars).toBe(0);
    expect(cone.result?.stars).toBe(0);
  });
  it('only scores linked opposite drifts after the entry gate', () => {
    const index = COURSES.findIndex(course => course.drift === 'switch');
    const test = new Attempt(route(index, [[0, 55], [0, 100]])), driver = car();
    driver.drifting = true;
    driver.lateral = 5;
    driver.pos.set(0, 55);
    test.tick(0.5, driver);
    test.tick(0.5, driver);
    expect(test.points).toBe(0);
    driver.drifting = false;
    test.tick(DRIFT_LINK_SECONDS - 0.5, driver);
    driver.drifting = true;
    driver.lateral = -5;
    test.tick(0.5, driver);
    expect(test.points).toBe(50);
  });
  it('rates every course at the inclusive medal boundaries', () => {
    for (const course of COURSES) {
      course.targets.forEach((target, i) => expect(stars(course, target)).toBe(i + 1));
    }
  });
  it('reserves drift and temporary tuning for the prepared license', () => {
    expect(FIRST_C_COURSE).toBe(10);
    expect(COURSES.slice(0, FIRST_C_COURSE).every(course => !course.drift && !course.build)).toBeTrue();
    for (const course of COURSES.slice(FIRST_C_COURSE)) {
      const build = course.build!;
      const parts = build.parts.map(id => PART_BY_ID.get(id)!);
      expect(parts.every(Boolean)).toBeTrue();
      const base = VEHICLE_SPECS[build.type];
      const baseline = { ...base };
      const spec = challengeVehicleSpec(base, build, parts);
      expect(spec.accel).toBeGreaterThan(base.accel);
      if (course.drift) expect(spec.driftGrip).toBeLessThan(base.driftGrip);
      expect(base).toEqual(baseline);
    }
  });
});
