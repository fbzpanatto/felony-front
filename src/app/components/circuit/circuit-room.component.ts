import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { EMPTY, catchError, exhaustMap, filter, timer } from 'rxjs';
import { DriftApiService, type OpenRoom, type RoomList } from '../../services/api/drift-api.service';
import { circuitVehicles } from '../../services/challenges/circuit/circuit-vehicles';
import { RaceHost } from '../../services/challenges/circuit/race-host';
import { RACE_LAPS } from '../../services/challenges/circuit/race-room.service';
import { AuthService } from '../../services/auth.service';
import { tracks } from '../../services/challenges/mountain/mountain-tracks';

const LIST_MS = 5000;

/** The online rooms of one challenge. The course picker of the stages comes as content. */
@Component({
  selector: 'app-circuit-room',
  standalone: true,
  templateUrl: './circuit-room.component.html',
  styleUrl: './circuit-room.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CircuitRoomComponent {
  readonly game = inject(RaceHost);
  private readonly api = inject(DriftApiService);
  readonly online = this.game.online;
  readonly loggedIn = inject(AuthService).autenticado;
  readonly circuit = computed(() => this.game.raceMode() === 'circuit');
  readonly options = RACE_LAPS;
  readonly seats = 8;
  readonly names = new Map<string, string>(circuitVehicles.map(car => [car.id, car.name]));
  readonly copied = signal(false);
  readonly busy = computed(() => !this.game.ready() || this.online.connecting());
  readonly list = signal<RoomList | null>(null);
  private readonly browsing = computed(() => this.loggedIn() && !this.online.room());

  constructor() {
    effect(onCleanup => {
      const mode = this.game.raceMode();
      if (!this.browsing()) return;
      const polling = timer(0, LIST_MS).pipe(
        filter(() => !document.hidden),
        exhaustMap(() => this.api.rooms(mode).pipe(catchError(() => EMPTY))),
      ).subscribe(list => this.list.set(list));
      onCleanup(() => polling.unsubscribe());
    });
  }

  create(): void { this.online.create(this.game.course(), this.game.setup.car()); }

  join(code: string): void { this.online.join(code, this.game.course(), this.game.setup.car()); }

  detail({ track, direction, laps }: OpenRoom): string {
    if (track === 'interlagos') return laps + ' voltas';
    return tracks[track].button + (this.game.raceMode() === 'rally' ? '' : direction === 'up' ? ' · subida' : ' · descida');
  }

  copy(code: string): void {
    void navigator.clipboard.writeText(code).then(() => this.copied.set(true));
  }
}
