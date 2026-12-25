import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DriftApiService, type BoardTrack, type DriftBoard } from '../api/drift-api.service';
import { AuthService } from '../auth.service';
import type { CircuitRoute } from './circuit/circuit-track';
import type { LapTimer } from './circuit/lap-timer';
import { Course, RANK_LIMIT_MS, segment } from './course';
import { DriftGhost, eligibleGhost } from './drift-ghost';
import type { DriftRun } from './drift-run';
import { GhostTrack } from './ghost-track';

export const SECTORS = 4;
/** Timing lines at Interlagos, in metres after the finish line: late Reta Oposta and just before Junção. */
export const LAP_SECTORS = [1200, 3116] as const;
const SHOW_MS = 3000;

export interface Split { sector: number; timeMs: number; delta: number | null; rival: string }
interface Best { rank: number; splits: number[] }
type Board = Omit<DriftBoard<BoardTrack>, 'carId'>;
type ReadSplits = (track: GhostTrack, timeMs: number) => number[];

/** Same order as the server boards: score first, then the shortest time. Timed boards score 0. */
const rank = (score: number, timeMs: number) => score * RANK_LIMIT_MS - timeMs;

/** Course gates that close each sector. The last one is the finish. */
export function sectorGates(count: number): number[] {
  return Array.from({ length: SECTORS }, (_, i) => Math.floor((i + 1) * count / SECTORS) - 1);
}

export function deltaTime(ms: number): string {
  return (ms < 0 ? '−' : '+') + (Math.abs(ms) / 1000).toFixed(2).replace('.', ',');
}

/** Reads the sector times out of a recorded run, crossing the gates in order like Attempt does. */
export function ghostSplits(course: Course, track: GhostTrack, timeMs: number): number[] {
  const ends = sectorGates(course.gates.length).slice(0, -1);
  const pose = new Float32Array(6), splits: number[] = [];
  let gate = 0, leg = segment(course, 0);
  for (let tick = 1; tick <= track.ticks && splits.length < ends.length; tick++) {
    track.sample(tick, pose);
    if ((pose[0] - leg.b[0]) * leg.sin + (pose[2] - leg.b[1]) * leg.cos < 0) continue;
    if (gate === ends[splits.length]) splits.push(Math.round(tick * 1000 / 60));
    leg = segment(course, ++gate);
  }
  return splits.length < ends.length ? [] : [...splits, timeMs];
}

/** Reads the sector times out of a recorded lap. */
export function lapSplits({ track: road, pack }: Pick<CircuitRoute, 'track' | 'pack'>, track: GhostTrack, timeMs: number): number[] {
  const { length, step } = pack.track;
  const pose = new Float32Array(6), splits: number[] = [];
  for (let tick = 1; tick <= track.ticks && splits.length < LAP_SECTORS.length; tick++) {
    track.sample(tick, pose);
    const at = road.locate(pose[0], pose[2]);
    const past = at ? (at.index + at.frac) * step - LAP_SECTORS[splits.length] : -1;
    // A lap can start a hair before the finish line, at the far end of the stations.
    if (past >= 0 && past < length / 4) splits.push(Math.round(tick * 1000 / 60));
  }
  return splits.length < LAP_SECTORS.length ? [] : [...splits, timeMs];
}

@Injectable({ providedIn: 'root' })
export class Sectors {
  private readonly api = inject(DriftApiService);
  private readonly auth = inject(AuthService);
  private readonly ghost = inject(DriftGhost);
  readonly split = signal<Split | null>(null);
  private readonly bests = new Map<string, Best>();
  private readonly loaded = new Set<string>();
  private key = '';
  private rival: number[] = [];
  private marks: number[] = [];
  private laps = 0;
  private hideAt = 0;

  start(board: Board, read: ReadSplits): void {
    this.marks = [];
    this.laps = 0;
    this.split.set(null);
    const row = this.ghost.active(), { track } = this.ghost;
    this.rival = row && track ? read(track, row.timeMs) : [];
    const user = this.auth.autenticado() ? this.auth.usuario() : null;
    this.key = [user?.id, board.track, board.direction].join(':');
    if (user) void this.loadBest(this.key, board, user.username, read);
  }

  private async loadBest(key: string, board: Board, username: string, read: ReadSplits): Promise<void> {
    if (this.loaded.has(key)) return;
    this.loaded.add(key);
    try {
      const { track, direction } = board;
      const rows = await firstValueFrom(this.api.leaders<BoardTrack>({ track, direction }));
      const row = rows.find(entry => entry.username === username && eligibleGhost(entry));
      if (!row?.ghostId) return;
      const ghost = new GhostTrack(await firstValueFrom(this.api.ghost(row.ghostId)), row.timeMs);
      this.keep(key, { rank: rank(row.score, row.timeMs), splits: read(ghost, row.timeMs) });
    } catch {
      this.loaded.delete(key);
    }
  }

  private keep(key: string, best: Best): void {
    const old = this.bests.get(key);
    if (!old || best.rank > old.rank) this.bests.set(key, best);
  }

  /** Call after every tick of a point-to-point run. True on the tick that closes a sector. */
  run({ attempt, rally, timeMs }: DriftRun): boolean {
    const finished = !!attempt.result && !attempt.result.reason;
    const closed = finished ? SECTORS : sectorGates(attempt.course.gates.length).filter(end => attempt.gate > end).length;
    const crossed = this.close(closed, timeMs, timeMs);
    if (crossed && finished) this.keep(this.key, { rank: rank(rally ? 0 : attempt.points, timeMs), splits: this.marks });
    return crossed;
  }

  /** Call after every tick of a circuit race. True on the tick that closes a sector or the lap. */
  lap(timer: LapTimer, clock: number): boolean {
    const { laps, station } = timer;
    if (laps.length === this.laps) {
      return this.close(LAP_SECTORS.filter(end => station >= end).length, Math.round(timer.current), clock);
    }
    const { ms, valid } = laps[laps.length - 1];
    this.close(LAP_SECTORS.length + 1, ms, clock);
    if (valid) this.keep(this.key, { rank: rank(0, ms), splits: this.marks });
    this.laps = laps.length;
    this.marks = [];
    return true;
  }

  private close(sector: number, timeMs: number, clock: number): boolean {
    if (sector <= this.marks.length) {
      if (this.split() && clock >= this.hideAt) this.split.set(null);
      return false;
    }
    // A cut across the infield can skip a line.
    while (this.marks.length < sector) this.marks.push(timeMs);
    const rival = this.ghost.active();
    const reference = (rival ? this.rival : this.bests.get(this.key)?.splits)?.[sector - 1];
    this.split.set({
      sector, timeMs, delta: reference === undefined ? null : timeMs - reference,
      rival: rival ? 'Ghost · ' + rival.username : 'Seu melhor',
    });
    this.hideAt = clock + SHOW_MS;
    return true;
  }
}
