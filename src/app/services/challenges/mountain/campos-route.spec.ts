import './campos-fixture';
import { Vector2 } from 'three';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { CONFIG } from '../../../models/constants';
import { Vehicle } from '../../../models/vehicle';
import { Attempt } from '../attempt';
import { segment } from '../course';
import { mountainOrigin, roadMeters } from './campos-data';
import { streetHalfWidthsCm } from '../../../models/organic-street-network';
import { EDGE_INSET } from '../../places/real-road/real-road';
import { camposRoute } from './campos-route';

describe('Campos do Jordão downhill', () => {
  it('restores the original two bends and elevation profile in either direction', () => {
    for (const dir of ['down', 'up'] as const) {
      const r = camposRoute(dir, true);
      expect(r.points.length).toBe(38);
      expect(r.course.length).toBeCloseTo(698.47, 1);
      const start = r.telemetry(...r.course.start)!, end = r.telemetry(...r.points.at(-1)!)!;
      expect(start.km!).toBeCloseTo(dir === 'down' ? 35.32 : 34.53, 2);
      expect((start.altitude - end.altitude) * (dir === 'down' ? 1 : -1)).toBeCloseTo(55.7, 1);
    }
  });
  it('uses the Organic City single-lane width on both routes in both directions', () => {
    const width = streetHalfWidthsCm('P1').c / 50;
    for (const direction of ['up', 'down'] as const) for (const short of [true, false]) {
      const route = camposRoute(direction, short);
      const layouts = new Set(route.sections.map(section => section.layout));
      expect([...layouts].every(layout => Math.abs((layout.radius - EDGE_INSET) * 2 / layout.lanes - width) < 0.001)).toBeTrue();
    }
  });
  it('clears rail joints in one step and tracks both gutter channels through bends', () => {
    const pos = new Vector2(), normal = new Vector2();
    const hit = { offset: -Infinity, nx: 0, nz: 0 };
    for (const direction of ['up', 'down'] as const) {
      const road = camposRoute(direction), rails = TownBarriers.fromRoad(road);
      let misses = 0, residual = 0, error = 0, samples = 0;
      for (let i = 1; i < road.rails.length - 1; i++) {
        const a = road.sections[i], b = road.sections[i + 1];
        for (const side of [-1, 1]) {
          const edge = road.rails[i][side < 0 ? 0 : 1];
          const scale = side / Math.sqrt(edge.lengthSq);
          pos.set(edge.x + .99 * edge.dx - .9 * edge.dz * scale, edge.z + .99 * edge.dz + .9 * edge.dx * scale);
          if (!rails.collide(pos, 1, normal)) misses++;
          residual = Math.max(residual, rails.push(pos.x, pos.y, 1, normal));
          if (!a.gutters || a.radius !== b.radius) continue;
          const offset = side * (a.radius + .35);
          hit.offset = -Infinity;
          road.gutterProbe((a.p.x + b.p.x + offset * (a.tz + b.tz)) / 2,
            (a.p.z + b.p.z - offset * (a.tx + b.tx)) / 2, hit);
          error = Math.max(error, Math.abs(hit.offset - .35), Math.abs(Math.hypot(hit.nx, hit.nz) - 1));
          samples++;
        }
      }
      expect(samples).toBeGreaterThan(0);
      expect(misses).toBe(0);
      expect(residual).toBeLessThan(.00001);
      expect(error).toBeLessThan(.001);
    }
  });

  it('holds the Bavarian against a rail on both sides of roads, bridges and tunnels', () => {
    const route = camposRoute();
    for (const side of [-1, 1]) for (const structure of ['road', 'bridge', 'tunnel']) {
      const sections = route.sections;
      const index = sections.findIndex((a, i) => i > 20 && i + 10 < sections.length && a.layout.structure === structure
        && sections.slice(i - 6, i + 7).every(s => s.layout.structure === structure));
      expect(index).toBeGreaterThan(0);
      const { p, tx, tz, radius } = sections[index];
      const nx = tz * side, nz = -tx * side;
      for (const glide of [0, 3]) {
        const car = new Vehicle('player', 'bavarian', 0xffffff);
        car.angle = Math.atan2(nx, nz);
        car.pos.set(p.x + nx * (radius + 5) + tx * glide, p.z + nz * (radius + 5) + tz * glide);
        car.vel.set(nx * 50 + tx * glide, nz * 50 + tz * glide);
        route.collide(car, p.x, p.z, car.angle);
        expect(car.alive).toBeFalse();
        expect(car.hp).toBe(0);
        const offset = route.sample(car.pos.x, car.pos.y).offset;
        expect(offset).toBeLessThan(radius);
        expect(Math.abs(car.vel.x * nx + car.vel.y * nz)).toBeLessThan(2);
        expect(car.vel.x * tx + car.vel.y * tz).toBeCloseTo(glide, -1);
      }
    }
  });
  it('applies city damage once through a swept rail contact and ends a destroyed run without medals', () => {
    const route = camposRoute(), car = new Vehicle('player', 'bavarian', 0xffffff);
    const { p, tx, tz, radius } = route.sections[150];
    const resolve = spyOn(car, 'resolveWorldCollision').and.callThrough();
    car.angle = Math.atan2(tz, -tx);
    car.pos.set(p.x + tz * (radius + 5), p.z - tx * (radius + 5));
    car.vel.set(tz * 16, -tx * 16);
    const impact = route.collide(car, p.x, p.z, car.angle);
    expect(resolve).toHaveBeenCalledOnceWith(jasmine.anything(), CONFIG.FIXED_DT, CONFIG.WALL_SURFACES.solid);
    expect(impact).toBeGreaterThan(12);
    expect(car.traumaTimer).toBeGreaterThan(0);
    expect(car.hp).toBeCloseTo(car.maxHp - impact * CONFIG.WALL_DAMAGE);
    const hp = car.hp;
    car.vel.set(tz * 16, -tx * 16);
    car.pos.set(p.x + tz * radius, p.z - tx * radius);
    expect(route.collide(car, p.x, p.z, car.angle)).toBe(0);
    expect(car.hp).toBe(hp);

    const attempt = new Attempt(route.course);
    attempt.score.driftPoints = 100;
    car.damage(hp);
    attempt.tick(CONFIG.FIXED_DT, car);
    expect(attempt.result).toEqual({ value: 100, stars: 0, reason: 'Veículo destruído.' });
  });
  it('follows the visible pavement at the IGC orthophoto control points', () => {
    const controls = [[436839, 7480068.93], [435362.33, 7477637.13], [436160.4, 7475986.5]];
    for (const direction of ['down', 'up'] as const) {
      const long = camposRoute(direction), short = camposRoute(direction, true);
      for (const [east, north] of controls) {
        const x = mountainOrigin.x + east - roadMeters[0][0], z = mountainOrigin.z + roadMeters[0][1] - north;
        expect(long.sample(x, z).offset).toBeLessThan(4);
      }
      const [east, north] = controls[2];
      expect(short.sample(mountainOrigin.x + east - roadMeters[0][0], mountainOrigin.z + roadMeters[0][1] - north).offset).toBeLessThan(4);
    }
  });
  it('shows calibrated km, altitude and signed grade in both directions at real scale', () => {
    for (const direction of ['down', 'up'] as const) {
      const route = camposRoute(direction);
      const start = route.telemetry(...route.course.start)!;
      const finish = route.telemetry(...route.course.gates.at(-1)!)!;
      expect(start.km!).toBeCloseTo(direction === 'down' ? 46 : 25.6, 4);
      expect(finish.km!).toBeCloseTo(direction === 'down' ? 25.6 : 46, 4);
      expect(Math.abs(start.altitude - finish.altitude)).toBeGreaterThan(975);
      expect(start.grade).toBeGreaterThan(0);
      expect(finish.grade).toBeLessThan(0);
      const spine = route.sections.slice(1, -1);
      let length = 0;
      for (let i = 1; i < spine.length; i++) {
        length += Math.hypot(spine[i].p.x - spine[i-1].p.x, spine[i].p.z - spine[i-1].p.z);
      }
      expect(Math.abs(length - route.course.length)).toBeLessThan(0.02);
    }
  });
  it('keeps the pavement heading continuous throughout both courses', () => {
    for (const direction of ['down', 'up'] as const) for (const short of [false, true]) {
      const sections = camposRoute(direction, short).sections;
      let worst = 0;
      for (let i = 2; i < sections.length - 2; i++) {
        const a = sections[i - 1].p, b = sections[i].p, c = sections[i + 1].p;
        const incoming = Math.atan2(b.x - a.x, b.z - a.z), outgoing = Math.atan2(c.x - b.x, c.z - b.z);
        const delta = outgoing - incoming;
        worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta))));
      }
      expect(worst * 180 / Math.PI).toBeLessThan(5);
    }
  });

  it('allows the full width of the highway in both directions', () => {
    for (const direction of ['down', 'up'] as const) {
      const { course } = camposRoute(direction);
      const car = new Vehicle('player', 'bavarian', 0xffffff);
      const attempt = new Attempt(course);
      const index = direction === 'down' ? 307 : 231;
      for (const gate of course.gates.slice(0, index)) {
        car.pos.set(...gate);
        attempt.tick(CONFIG.FIXED_DT, car);
      }
      const { b, sin, cos } = segment(course, index);
      expect(course.gateWidths[index]).toBeGreaterThan(8.1);
      for (const along of [-4, 0.1]) {
        car.pos.set(b[0] + sin * along - cos * 8.1, b[1] + cos * along + sin * 8.1);
        attempt.tick(CONFIG.FIXED_DT, car);
      }
      expect(attempt.result).toBeNull();
      expect(attempt.gate).toBe(index + 1);
    }
  });

  it('keeps the bends, grade and gate order at real scale', () => {
    const real = camposRoute();
    expect(real.course.length).toBeGreaterThan(20000);
    expect(real.course.length).toBeLessThan(22000);
    expect(real.heights[0] - real.heights.at(-1)!).toBeGreaterThan(900);
    const driver = new Vehicle('player', 'bavarian', 0xffffff);
    for (const stage of [real, camposRoute('up')]) {
      const attempt = new Attempt(stage.course);
      stage.course.gates.forEach(([x, z], i) => {
        expect(stage.sample(x, z).height).toBeCloseTo(stage.heights[i + 1], 3);
        driver.pos.set(x, z);
        driver.drifting = true;
        driver.lateral = i % 2 ? 4 : -4;
        attempt.tick(0.2, driver);
      });
      expect(attempt.time).toBeGreaterThan(60);
      expect(attempt.result?.reason).toBe('');
    }
  });
  it('keeps axle height and pitch continuous across survey joins in both lanes', () => {
    const car = new Vehicle('player', 'bavarian', 0xffffff);
    for (const direction of ['up', 'down'] as const) {
      const route = camposRoute(direction);
      let maxPitchChange = 0, maxHeightChange = 0;
      for (const { p, tx, tz, radius } of route.sections.slice(2, -2)) {
        car.angle = Math.atan2(tx, tz);
        for (const lateral of [-0.8 * radius, 0, 0.8 * radius]) {
          const x = p.x + tz * lateral, z = p.z - tx * lateral;
          car.pos.set(x - tx * 0.05, z - tz * 0.05);
          route.support(car);
          const pitch = Math.atan(car.roadGrade), y = car.roadY;
          car.pos.set(x + tx * 0.05, z + tz * 0.05);
          route.support(car);
          maxPitchChange = Math.max(maxPitchChange, Math.abs(Math.atan(car.roadGrade) - pitch));
          maxHeightChange = Math.max(maxHeightChange, Math.abs(car.roadY - y));
        }
      }
      expect(maxPitchChange * 180 / Math.PI).toBeLessThan(0.04);
      expect(maxHeightChange).toBeLessThan(0.03);
    }
  });
});
