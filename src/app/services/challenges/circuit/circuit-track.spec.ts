import { Vector2 } from 'three';
import { VEHICLE_SPECS } from '../../../models/constants';
import { factorySpec } from '../../api/vehicle-spec';
import { challengeVehicleSpec } from '../challenge-vehicle';
import { segment } from '../course';
import { driftBuild, empty } from '../drift-build';
import { DriftRun, buttons } from '../drift-run';
import { loadCircuit, surfaceAt, Ground, type CircuitPack } from './circuit-pack';
import { circuitOrigin, circuitRoute } from './circuit-track';
import { LapTimer, circuitTick, gridBox, launch } from './lap-timer';

describe('Interlagos circuit', () => {
  let pack: CircuitPack;
  beforeAll(async () => { pack = await loadCircuit(); });

  it('keeps the surveyed lap, relief and a continuous asphalt surface', () => {
    const route = circuitRoute(pack), { track } = route, t = pack.track;
    expect(t.length).toBeCloseTo(4300.3, 0);
    expect(Math.max(...t.y) - Math.min(...t.y)).toBeGreaterThan(40);
    let jump = 0, onTrack = 0;
    let previous = route.surfaceSample(track.x[0], track.z[0]).height;
    for (let i = 1; i <= track.x.length; i++) {
      const k = i % track.x.length, road = route.surfaceSample(track.x[k], track.z[k]);
      if (road.onTrack) onTrack++;
      jump = Math.max(jump, Math.abs(road.height - previous));
      previous = road.height;
    }
    expect(onTrack).toBe(track.x.length);
    expect(jump).toBeLessThan(.4);
    const [sx, sz] = route.course.start;
    expect(surfaceAt(pack, sx - circuitOrigin.x, sz - circuitOrigin.z)).toBe(Ground.Asphalt);
    expect(route.telemetry(sx, sz)!.altitude).toBeCloseTo(t.altitude + t.y[Math.round(t.start / t.step)], -1);
  });

  it('closes the gate loop with no zero-length leg', () => {
    const { course } = circuitRoute(pack);
    expect(Math.min(...course.gates.map((_, i) => segment(course, i).length))).toBeGreaterThan(1);
  });

  it('puts every wall beyond the painted edge', () => {
    const t = pack.track;
    for (const [walls, edge] of [[t.walls.left, t.left], [t.walls.right, t.right]] as const) {
      walls.forEach((w, i) => { if (w !== null) expect(w).toBeGreaterThanOrEqual(edge[i] - .01); });
    }
  });

  it('matches banked edges and the kerb profile at both sides of every corner', () => {
    const { track, kerbs, surfaceSample } = circuitRoute(pack);
    let edgeError = 0, kerbError = 0, raised = 0;
    for (const side of ['left', 'right'] as const) {
      const sign = side === 'left' ? 1 : -1;
      for (let i = 0; i < track.segments; i++) {
        const offset = sign * track[side][i];
        const edge = track.locate(...track.point(i, offset))!;
        edgeError = Math.max(edgeError, Math.abs(edge.outside), Math.abs(edge.height - track.height(i, offset)));
        if (kerbs[side].lift[i] < 1) continue;
        const over = sign * kerbs[side].width[i] * .82;
        const sample = surfaceSample(...track.point(i, offset + over));
        kerbError = Math.max(kerbError, Math.abs(sample.height - edge.height - .055));
        raised++;
      }
    }
    expect(edgeError).toBeLessThan(.001);
    expect(raised).toBeGreaterThan(0);
    expect(kerbError).toBeLessThan(.001);
  });

  it('keeps the pit route open from entry to exit and ends its support at the joins', () => {
    const { pit, rails, surfaceSample } = circuitRoute(pack);
    const out = new Vector2();
    const t = pack.track;
    expect(t.walls.left.filter((v, i, a) => v === null && a[(i + a.length - 1) % a.length] !== null).length).toBe(2);
    for (const [i, dir] of [[0, -1], [pit.segments, 1]]) {
      const [x, z] = pit.point(i);
      expect(pit.locate(x - dir * pit.nz[i], z + dir * pit.nx[i])).toBeNull();
      expect(surfaceSample(x, z).onTrack).toBeTrue();
      expect(Math.abs(surfaceSample(x, z).height - pit.height(i, 0))).toBeLessThan(.04);
    }
    let hits = 0, grade = 0;
    let previous = surfaceSample(...pit.point(0)).height;
    for (let i = 0; i < pit.segments; i++) {
      for (let k = 1; k <= 4; k++) {
        const x = pit.x[i] + (pit.x[i + 1] - pit.x[i]) * k / 4;
        const z = pit.z[i] + (pit.z[i + 1] - pit.z[i]) * k / 4;
        if (rails.push(x, z, 1.2, out)) hits++;
        const y = surfaceSample(x, z).height;
        grade = Math.max(grade, Math.abs(y - previous) * 4 / Math.hypot(pit.x[i + 1] - pit.x[i], pit.z[i + 1] - pit.z[i]));
        previous = y;
      }
    }
    expect(hits).toBe(0);
    expect(grade).toBeLessThan(.16);
  });

  function parked(lateral: number, turn: number, speed = 0) {
    const route = circuitRoute(pack), { track } = route, i = 700;
    const spec = challengeVehicleSpec(factorySpec('bavarian', VEHICLE_SPECS['bavarian']), driftBuild('bavarian', empty));
    const run = new DriftRun(route, 'bavarian', spec, { linearity: 0, saturation: 100 }), { car } = run;
    launch(route, run);
    car.pos.set(...track.point(i, track.left[i] + lateral));
    car.angle = Math.atan2(-track.nz[i], track.nx[i]) + turn;
    car.speed = speed;
    car.vel.set(Math.sin(car.angle) * speed, Math.cos(car.angle) * speed);
    const timer = new LapTimer(pack.track.length, i * pack.track.step);
    return { car, timer, step: () => circuitTick(route, run, timer, buttons[33]) };
  }

  it('parks eight cars on the painted boxes, nose behind the line', () => {
    const route = circuitRoute(pack), { track } = route, { start, step, length } = pack.track;
    for (let slot = 0; slot < 8; slot++) {
      const { x, z } = gridBox(route, slot, 2.3), at = track.locate(x, z)!;
      const station = (at.index + at.frac) * step, behind = start - (station > length / 2 ? station - length : station);
      const gap = behind - 2.3 - 8 * (slot + 1);
      expect(gap > .1 && gap < .5).withContext(`slot ${slot}, ${gap} m`).toBeTrue();
      expect(at.outside).toBeLessThan(-2);
      expect(Math.sign(at.lateral)).toBe(slot % 2 ? -1 : 1);
    }
  });

  it('annuls a lap only with all four wheels off the asphalt, at any angle', () => {
    for (const [lateral, turn, off] of [[0, 0, false], [.6, 0, false], [1.3, 0, true], [1.3, Math.PI / 3, false], [2.4, Math.PI / 3, true]] as const) {
      const { timer, step } = parked(lateral, turn);
      step();
      expect(timer.invalid).withContext(lateral + ' m, ' + turn.toFixed(1) + ' rad').toBe(off);
    }
  });

  it('brakes a car that left the track to the penalty speed, even with nitro', () => {
    const { car, timer, step } = parked(1.5, 0, 30);
    step();
    expect(timer.penalty).toBe(5000);
    for (let i = 0; i < 60; i++) step();
    expect(car.speed).toBeGreaterThan(15);
    expect(car.speed * 3.6).toBeLessThan(80.01);
  });

  it('lets a careful lap finish inside the track limits', () => {
    const route = circuitRoute(pack), { track } = route, t = pack.track;
    const spec = challengeVehicleSpec(factorySpec('bavarian', VEHICLE_SPECS['bavarian']), driftBuild('bavarian', empty));
    const run = new DriftRun(route, 'bavarian', spec, { linearity: 0, saturation: 100 });
    const timer = new LapTimer(t.length, t.start, 1);
    const n = track.x.length;
    const heading = (i: number) => Math.atan2(-track.nz[i], track.nx[i]);
    let walls = 0;
    for (let tick = 0; tick < 60 * 60 * 6 && !timer.done; tick++) {
      const { car } = run, at = track.locate(car.pos.x, car.pos.y)!;
      const ahead = (at.index + Math.max(4, Math.round(car.speed * .35))) % n;
      const want = Math.atan2(track.x[ahead] - car.pos.x, track.z[ahead] - car.pos.y);
      const error = Math.atan2(Math.sin(want - car.angle), Math.cos(want - car.angle));
      const turn = heading((ahead + 10) % n) - heading(at.index);
      const bend = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
      const target = bend > .5 ? 14 : bend > .25 ? 20 : 32;
      const mask = (car.speed < target ? 1 : car.speed > target + 3 ? 2 : 0) | (error > .03 ? 4 : error < -.03 ? 8 : 0);
      circuitTick(route, run, timer, buttons[mask]);
      if (run.impact) walls++;
    }
    expect(timer.done).toBeTrue();
    expect(timer.laps[0].valid).toBeTrue();
    expect(walls).toBe(0);
  });
});
