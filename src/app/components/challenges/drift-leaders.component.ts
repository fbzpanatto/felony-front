import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of, startWith, switchMap } from 'rxjs';
import { DriftApiService, type DriftEntry } from '../../services/api/drift-api.service';
import { ChallengeService } from '../../services/challenges/challenge.service';
import { eligibleGhost } from '../../services/challenges/drift-ghost';
import { driftCars } from '../../services/challenges/drift-build';
import { rallyTracks, tracks } from '../../services/challenges/mountain/mountain-tracks';
import { raceTime } from '../../services/challenges/drift-ranking';

@Component({
  selector: 'app-drift-leaders',
  standalone: true,
  templateUrl: './drift-leaders.component.html',
  styleUrl: './drift-leaders.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriftLeadersComponent {
  readonly tracks = tracks;
  readonly game = inject(ChallengeService);
  private readonly api = inject(DriftApiService);
  readonly mode = signal<'course' | 'car' | 'general'>('course');
  readonly rally = computed(() => this.game.mode() === 'rally');
  readonly isRally = (track: keyof typeof tracks) => rallyTracks.has(track);
  readonly ghost = this.game.ghost;
  readonly selected = signal<DriftEntry | null>(null);

  activate(row: DriftEntry): void {
    if (!this.game.modeTracks().includes(row.track) || !eligibleGhost(row)) return;
    this.selected.set(null);
    this.game.chooseTrack(row.track);
    this.game.chooseDirection(row.direction);
    void this.ghost.select(row);
  }

  readonly time = raceTime;
  readonly refresh = (n: number) => n + 1;
  readonly names = new Map<string, string>(driftCars.map(c => [c.id, c.name]));
  private readonly filter = computed(() => ({
    revision: this.game.ranking.revision(),
    board: this.mode() === 'general' && !this.rally() ? undefined : {
      track: this.game.track(), direction: this.game.direction(), ...(this.mode() === 'car' ? { carId: this.game.setup.car() } : {}),
    },
  }));
  readonly rows = toSignal(toObservable(this.filter).pipe(
    switchMap(({ board }) => this.api.leaders(board).pipe(
      map(rows => rows.filter(row => this.game.modeTracks().includes(row.track) && eligibleGhost(row))),
      startWith(undefined), catchError(() => of(null)),
    )),
  ));
}
