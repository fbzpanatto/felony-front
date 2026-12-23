import { provideExperimentalZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import recordings from '../../../../tools/drift/fafe-recordings.json';
import { trajectory } from '../../../../tools/drift/trajectory';
import { VEHICLE_SPECS } from '../../models/constants';
import { DriftApiService } from '../api/drift-api.service';
import { factorySpec } from '../api/vehicle-spec';
import { AuthService } from '../auth.service';
import { challengeVehicleSpec } from './challenge-vehicle';
import { driftBuild } from './drift-build';
import { DriftGhost } from './drift-ghost';
import { DriftRanking } from './drift-ranking';
import { DriftRun } from './drift-run';
import { GhostTrack } from './ghost-track';
import { mountainRoute } from './mountain/campos-route';
import { loadTrack, runSurface } from './mountain/mountain-tracks';
import { RallySectors, SECTORS, deltaTime, ghostSplits, type Split } from './rally-sectors';

describe('Rally sectors', () => {
  beforeAll(() => loadTrack('fafe'));

  const { body, expected } = recordings[0];
  const row = { username: 'Me', ghostId: 7, track: 'fafe', direction: 'down', carId: 'delta', score: 0, timeMs: expected.timeMs } as const;

  function newRun() {
    const spec = challengeVehicleSpec(factorySpec('delta', VEHICLE_SPECS['delta']), driftBuild('delta', body.levels));
    return new DriftRun(mountainRoute('fafe', 'down'), 'delta', spec, body.throttle, undefined, runSurface('fafe'));
  }

  function drive(sectors: RallySectors) {
    const run = newRun(), seen: Split[] = [];
    let hidden = 0;
    sectors.start(mountainRoute('fafe', 'down').course);
    return { seen, run, go() {
      for (const input of body.inputs) {
        const gate = run.attempt.gate;
        run.tick(input);
        sectors.tick(run, gate);
        const split = sectors.split();
        if (split && split !== seen.at(-1)) seen.push(split);
        if (!split && seen.length && !hidden) hidden = run.timeMs - seen[0].timeMs;
      }
      return hidden;
    } };
  }

  function setup(user: { id: string; username: string } | null) {
    const buffer = trajectory(newRun(), body.inputs)!.buffer as ArrayBuffer;
    const ghost = { active: signal<typeof row | null>(null), track: undefined as GhostTrack | undefined };
    TestBed.configureTestingModule({ providers: [
      provideExperimentalZonelessChangeDetection(),
      { provide: DriftApiService, useValue: { leaders: () => of([row]), ghost: () => of(buffer) } },
      { provide: AuthService, useValue: { autenticado: signal(!!user), usuario: signal(user) } },
      { provide: DriftRanking, useValue: { revision: signal(0) } },
      { provide: DriftGhost, useValue: ghost },
    ] });
    return { sectors: TestBed.inject(RallySectors), ghost, track: new GhostTrack(buffer, expected.timeMs) };
  }

  it('shows plain sector times first, then compares with the best run of the session', () => {
    const { sectors, track } = setup(null);
    const first = drive(sectors);
    const hidden = first.go();
    expect(first.run.attempt.result?.reason).toBe('');
    expect(first.seen.map(s => s.sector)).toEqual([1, 2, 3, 4]);
    expect(first.seen.every(s => s.delta === null)).toBeTrue();
    expect(hidden).toBeGreaterThanOrEqual(3000);
    expect(hidden).toBeLessThan(3050);
    const splits = ghostSplits(first.run.attempt.course, track, expected.timeMs);
    expect(splits.length).toBe(SECTORS);
    splits.forEach((ms, i) => expect(Math.abs(ms - first.seen[i].timeMs)).toBeLessThan(34));
    const second = drive(sectors);
    second.go();
    expect(second.seen.map(s => s.delta)).toEqual([0, 0, 0, 0]);
    expect(second.seen[0].rival).toBe('Seu melhor');
  });

  it('uses the best run saved on the server, and the active ghost before it', async () => {
    const { sectors, ghost, track } = setup({ id: '1', username: 'Me' });
    const own = drive(sectors);
    await new Promise(resolve => setTimeout(resolve));
    own.go();
    expect(own.seen.every(s => s.delta !== null && Math.abs(s.delta) < 34 && s.rival === 'Seu melhor')).toBeTrue();
    ghost.active.set({ ...row, username: 'Rival' } as never);
    ghost.track = track;
    const chase = drive(sectors);
    chase.go();
    expect(chase.seen.length).toBe(SECTORS);
    expect(chase.seen.every(s => s.rival === 'Ghost · Rival')).toBeTrue();
  });

  it('signs the difference', () => {
    expect(deltaTime(-1234)).toBe('−1,23');
    expect(deltaTime(520)).toBe('+0,52');
  });
});
