import './mountain/campos-fixture';
import { VEHICLE_SPECS } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { PART_BY_ID } from '../garage/parts-catalog';
import { Attempt } from './attempt';
import { challengeVehicleSpec } from './challenge-vehicle';
import { Course, DRIFT_LINK_SECONDS, stars } from './course';
import { camposChallenge as course } from './mountain/campos-route';

describe('Mountain drift', () => {
  it('only scores linked opposite drifts after the entry gate', () => {
    const route: Course = { ...course, start: [0, 0], gates: [[0, 55], [0, 100]], gateWidths: [3, 3], length: 100 };
    const test = new Attempt(route);
    const driver = new Vehicle('player', course.build.type, 0xffffff);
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
  it('rates drift scores at the inclusive medal boundaries', () => {
    course.targets.forEach((target, i) => expect(stars(course, target)).toBe(i + 1));
  });
  it('applies drift tuning without modifying the base car', () => {
    const build = course.build;
    const parts = build.parts.map(id => PART_BY_ID.get(id)!);
    expect(parts.every(Boolean)).toBeTrue();
    const base = VEHICLE_SPECS[build.type];
    const baseline = { ...base };
    const spec = challengeVehicleSpec(base, build, parts);
    expect(spec.accel).toBeGreaterThan(base.accel);
    expect(spec.driftGrip).toBeLessThan(base.driftGrip);
    expect(base).toEqual(baseline);
  });
});
