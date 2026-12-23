import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DriftApiService } from '../api/drift-api.service';
import { AuthService } from '../auth.service';
import { Course, segment } from './course';
import { DriftGhost, eligibleGhost } from './drift-ghost';
import { DriftRanking } from './drift-ranking';
import type { DriftRun } from './drift-run';
import { GhostTrack } from './ghost-track';

export const SECTORS = 4;
const SHOW_MS = 3000;

export interface Split { sector: number; timeMs: number; delta: number | null; rival: string }
interface Best { timeMs: number; splits: number[] }

/** Course gates that close each sector. The last one is the finish. */
export function sectorGates(count: number): number[] {
  return Array.from({ length: SECTORS }, (_, i) => Math.floor((i + 1) * count / SECTORS) - 1);
}

export function deltaTime(ms: number): string {
  return (ms < 0 ? '−' : '+') + (Math.abs(ms) / 1000).toFixed(2).replace('.', ',');
}

/** Reads the sector times out of a recorded lap, crossing the gates in order like Attempt does. */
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
  return [...splits, timeMs];
}

@Injectable({ providedIn: 'root' })
export class RallySectors {
  private readonly api = inject(DriftApiService);
  private readonly auth = inject(AuthService);
  private readonly ghost = inject(DriftGhost);
  private readonly ranking = inject(DriftRanking);
  readonly split = signal<Split | null>(null);
  private course?: Course;
  private ends: number[] = [];
  private marks: number[] = [];
  private best?: Best;
  private owner?: string;
  private loaded = '';

  start(course: Course): void {
    this.course = course;
    this.ends = sectorGates(course.gates.length);
    this.marks = [];
    this.split.set(null);
    const user = this.auth.autenticado() ? this.auth.usuario() : null;
    if (this.owner !== user?.id) {
      this.best = undefined;
      this.loaded = '';
    }
    this.owner = user?.id;
    if (user) void this.loadBest(course, user.id, user.username);
  }

  private async loadBest(course: Course, owner: string, username: string): Promise<void> {
    const key = owner + ':' + this.ranking.revision();
    if (this.loaded === key) return;
    this.loaded = key;
    try {
      const rows = await firstValueFrom(this.api.leaders({ track: 'fafe', direction: 'down' }));
      const row = rows.find(entry => entry.username === username && eligibleGhost(entry));
      if (!row?.ghostId || (this.owner === owner && this.best && this.best.timeMs <= row.timeMs)) return;
      const track = new GhostTrack(await firstValueFrom(this.api.ghost(row.ghostId)), row.timeMs);
      if (this.owner === owner) this.keep({ timeMs: row.timeMs, splits: ghostSplits(course, track, row.timeMs) });
    } catch {
      if (this.loaded === key) this.loaded = '';
    }
  }

  private keep(best: Best): void {
    if (!this.best || best.timeMs < this.best.timeMs) this.best = best;
  }

  /** Call after every tick with the gate the car was heading to before it. */
  tick(run: DriftRun, gate: number): void {
    const { attempt, timeMs } = run;
    const finished = !!attempt.result && !attempt.result.reason;
    if ((finished || attempt.gate !== gate) && gate === this.ends[this.marks.length]) {
      const sector = this.marks.push(timeMs);
      const rival = this.ghost.active(), track = this.ghost.track;
      const splits = rival && track ? ghostSplits(this.course!, track, rival.timeMs) : this.best?.splits;
      const reference = splits?.length === SECTORS ? splits[sector - 1] : undefined;
      this.split.set({
        sector, timeMs, delta: reference === undefined ? null : timeMs - reference,
        rival: rival ? 'Ghost · ' + rival.username : 'Seu melhor',
      });
      if (finished) this.keep({ timeMs, splits: this.marks });
      return;
    }
    const shown = this.split();
    if (shown && timeMs - shown.timeMs >= SHOW_MS) this.split.set(null);
  }
}
