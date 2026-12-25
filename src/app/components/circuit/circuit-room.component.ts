import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { EMPTY, catchError, exhaustMap, filter, timer } from 'rxjs';
import { DriftApiService, type RoomList } from '../../services/api/drift-api.service';
import { circuitVehicles } from '../../services/challenges/circuit/circuit-vehicles';
import { CircuitService } from '../../services/challenges/circuit/circuit.service';
import { RACE_LAPS } from '../../services/challenges/circuit/race-room.service';

const LIST_MS = 5000;

@Component({
  selector: 'app-circuit-room',
  standalone: true,
  templateUrl: './circuit-room.component.html',
  styleUrl: './circuit-room.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CircuitRoomComponent {
  private readonly game = inject(CircuitService);
  private readonly api = inject(DriftApiService);
  readonly online = this.game.online;
  readonly loggedIn = this.game.ranking.loggedIn;
  readonly options = RACE_LAPS;
  readonly seats = 8;
  readonly names = new Map<string, string>(circuitVehicles.map(car => [car.id, car.name]));
  readonly copied = signal(false);
  readonly busy = computed(() => !this.game.ready() || this.online.connecting());
  readonly underway = computed(() => this.online.room()?.race?.over === false);
  readonly list = signal<RoomList | null>(null);
  private readonly browsing = computed(() => this.loggedIn() && !this.online.room());

  constructor() {
    effect(onCleanup => {
      if (!this.browsing()) return;
      const polling = timer(0, LIST_MS).pipe(
        filter(() => !document.hidden),
        exhaustMap(() => this.api.rooms().pipe(catchError(() => EMPTY))),
      ).subscribe(list => this.list.set(list));
      onCleanup(() => polling.unsubscribe());
    });
  }

  create(): void { this.online.create(this.game.setup.car()); }

  join(code: string): void { this.online.join(code, this.game.setup.car()); }

  copy(code: string): void {
    void navigator.clipboard.writeText(code).then(() => this.copied.set(true));
  }
}
