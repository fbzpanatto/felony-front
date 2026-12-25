import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Group, Mesh } from 'three';
import { of } from 'rxjs';
import fafe from '../../../../tools/drift/fafe-recordings.json';
import interlagos from '../../../../tools/drift/interlagos-recordings.json';
import rastro from '../../../../tools/drift/rastro-recordings.json';
import { encodeGhost, replayPoses, trajectory } from '../../../../tools/drift/trajectory';
import { VEHICLE_SPECS } from '../../models/constants';
import type { VehicleType } from '../../models/types';
import { DriftApiService } from '../api/drift-api.service';
import { factorySpec } from '../api/vehicle-spec';
import { AuthService } from '../auth.service';
import { roadChunks } from '../places/real-road/real-road';
import { challengeVehicleSpec } from './challenge-vehicle';
import { circuitPack, loadCircuit } from './circuit/circuit-pack';
import { circuitRoute } from './circuit/circuit-track';
import { circuitTick, launch } from './circuit/lap-timer';
import { driftBuild } from './drift-build';
import { DriftGhost } from './drift-ghost';
import { DriftRun } from './drift-run';
import { GhostTrack } from './ghost-track';
import { mountainRoute } from './mountain/campos-route';
import { loadTrack, runSurface } from './mountain/mountain-tracks';
import { sectorTile } from './sector-boards';
import { LAP_SECTORS, SECTORS, Sectors, deltaTime, ghostSplits, lapSplits, type Split } from './sectors';

describe('Sectors', () => {
  beforeAll(() => Promise.all([loadTrack('fafe'), loadTrack('rastro'), loadCircuit()]));

  type Recording = typeof fafe[number] | typeof rastro[number];
  const spec = ({ carId, levels }: { carId: string; levels: object }) => challengeVehicleSpec(
    factorySpec(carId as VehicleType, VEHICLE_SPECS[carId as VehicleType]), driftBuild(carId as VehicleType, levels as never));

  function course({ body, expected }: Recording) {
    const track = body.track as 'fafe' | 'rastro', direction = body.direction as 'down' | 'up';
    const route = mountainRoute(track, direction);
    const newRun = () => new DriftRun(route, body.carId as VehicleType, spec(body), body.throttle, undefined, runSurface(track));
    const buffer = trajectory(newRun(), body.inputs)!.buffer as ArrayBuffer;
    return {
      route, newRun, buffer, ghost: new GhostTrack(buffer, expected.timeMs),
      row: { username: 'Me', ghostId: 7, track, direction, carId: body.carId, ...expected },
      drive(sectors: Sectors) {
        const run = newRun(), seen: Split[] = [];
        let hidden = 0, sounds = 0;
        sectors.start({ track, direction }, (ghost, ms) => ghostSplits(route.course, ghost, ms));
        return { run, seen, go() {
          for (const input of body.inputs) {
            run.tick(input);
            if (sectors.run(run)) sounds++;
            const split = sectors.split();
            if (split && split !== seen.at(-1)) seen.push(split);
            if (!split && seen.length && !hidden) hidden = run.timeMs - seen[0].timeMs;
          }
          expect(sounds).toBe(seen.length);
          return hidden;
        } };
      },
    };
  }

  function setup(user: { id: string; username: string } | null, row?: object, buffer?: ArrayBuffer) {
    const ghost = { active: signal<object | null>(null), track: undefined as GhostTrack | undefined };
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: DriftApiService, useValue: { leaders: () => of(row ? [row] : []), ghost: () => of(buffer) } },
      { provide: AuthService, useValue: { autenticado: signal(!!user), usuario: signal(user) } },
      { provide: DriftGhost, useValue: ghost },
    ] });
    return { sectors: TestBed.inject(Sectors), ghost };
  }

  for (const [name, recording] of [['rally', fafe[0]], ['drift', rastro[0]]] as const) {
    it('shows plain ' + name + ' times first, then compares with the best run of the session', () => {
      const { route, ghost, drive } = course(recording);
      const { sectors } = setup(null);
      const first = drive(sectors);
      const hidden = first.go();
      expect(first.run.attempt.result?.reason).toBe('');
      expect(first.seen.map(s => s.sector)).toEqual([1, 2, 3, 4]);
      expect(first.seen.every(s => s.delta === null)).toBeTrue();
      expect(hidden).toBeGreaterThanOrEqual(3000);
      expect(hidden).toBeLessThan(3050);
      const splits = ghostSplits(route.course, ghost, recording.expected.timeMs);
      expect(splits.length).toBe(SECTORS);
      splits.forEach((ms, i) => expect(Math.abs(ms - first.seen[i].timeMs)).toBeLessThan(34));
      const second = drive(sectors);
      second.go();
      expect(second.seen.map(s => s.delta)).toEqual([0, 0, 0, 0]);
      expect(second.seen[0].rival).toBe('Seu melhor');
    });
  }

  it('uses the best run saved on the server, and the active ghost before it', async () => {
    const { row, buffer, ghost: track, drive } = course(fafe[0]);
    const { sectors, ghost } = setup({ id: '1', username: 'Me' }, row, buffer);
    const own = drive(sectors);
    await new Promise(resolve => setTimeout(resolve));
    own.go();
    expect(own.seen.every(s => s.delta !== null && Math.abs(s.delta) < 34 && s.rival === 'Seu melhor')).toBeTrue();
    ghost.active.set({ ...row, username: 'Rival' });
    ghost.track = track;
    const chase = drive(sectors);
    chase.go();
    expect(chase.seen.length).toBe(SECTORS);
    expect(chase.seen.every(s => s.rival === 'Ghost · Rival')).toBeTrue();
  });

  it('times three sectors in every Interlagos lap and reads the same times out of the lap ghost', () => {
    const { body, laps } = interlagos[0];
    const route = circuitRoute(circuitPack());
    const run = new DriftRun(route, body.carId as VehicleType, spec(body), body.throttle);
    const timer = launch(route, run), { sectors } = setup(null);
    sectors.start({ track: 'interlagos', direction: 'down' }, () => []);
    const seen: Split[] = [], ends: number[] = [];
    const poses = replayPoses(run, laps.join(''), input => {
      circuitTick(route, run, timer, input);
      if (sectors.lap(timer, run.timeMs)) seen.push(sectors.split()!);
      if (!timer.approach && timer.laps.length === ends.length) ends.push(run.ticks);
      return true;
    })!;
    expect(seen.map(s => s.sector)).toEqual([1, 2, 3, 1, 2, 3, 1, 2, 3]);
    expect([2, 5, 8].map(i => seen[i].timeMs)).toEqual(timer.laps.map(lap => lap.ms));
    expect(seen.slice(0, 3).every(s => s.delta === null)).toBeTrue();
    expect(seen.slice(3).every(s => s.delta !== null)).toBe(timer.laps[0].valid);
    const best = timer.laps.findIndex(lap => lap.valid && lap.ms === timer.best), timeMs = timer.best!;
    const buffer = encodeGhost(poses, ends[best], ends[best + 1]).buffer as ArrayBuffer;
    const splits = lapSplits(route, new GhostTrack(buffer, timeMs), timeMs);
    expect(splits.length).toBe(LAP_SECTORS.length + 1);
    splits.forEach((ms, i) => expect(Math.abs(ms - seen[best * 3 + i].timeMs)).toBeLessThan(34));
  });

  it('stands one pair of boards per sector clear of the road on drift tracks', () => {
    for (const direction of ['down', 'up'] as const) {
      const route = mountainRoute('rastro', direction);
      const chunks = roadChunks(route, (x, z) => Math.floor(x / 160) + ',' + Math.floor(z / 160));
      let ends = 0;
      for (const spans of chunks.spans.values()) {
        const tile = new Group();
        ends += sectorTile(tile, route, spans, 2.6, route.terrainHeight).length;
        for (const mesh of tile.children as Mesh[]) {
          const p = mesh.geometry.getAttribute('position');
          for (let i = 0; i < p.count; i++) {
            const near = route.sample(p.getX(i), p.getZ(i));
            expect(near.offset).toBeGreaterThan(near.radius + route.vergeWidth);
          }
        }
      }
      expect(ends).toBe(SECTORS - 1);
    }
  });

  it('signs the difference', () => {
    expect(deltaTime(-1234)).toBe('−1,23');
    expect(deltaTime(520)).toBe('+0,52');
  });
});
