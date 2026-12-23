import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, of, startWith, switchMap } from 'rxjs';
import { DriftApiService, type DriftEntry } from '../../services/api/drift-api.service';
import { CircuitService } from '../../services/challenges/circuit/circuit.service';
import { raceTime } from '../../services/challenges/drift-ranking';
import { circuitVehicles } from '../../services/challenges/circuit/circuit-vehicles';

@Component({
  selector: 'app-circuit-leaders',
  standalone: true,
  templateUrl: './circuit-leaders.component.html',
  styleUrl: './circuit-leaders.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CircuitLeadersComponent {
  readonly game = inject(CircuitService);
  private readonly api = inject(DriftApiService);
  readonly mode = signal<'course' | 'car'>('course');
  readonly ghost = this.game.ghost;
  readonly selected = signal<DriftEntry<'interlagos'> | null>(null);
  readonly time = raceTime;
  readonly refresh = (n: number) => n + 1;
  readonly names = new Map<string, string>(circuitVehicles.map(c => [c.id, c.name]));
  private readonly filter = computed(() => ({
    revision: this.game.ranking.revision(),
    carId: this.mode() === 'car' ? this.game.setup.car() : undefined,
  }));
  readonly rows = toSignal(toObservable(this.filter).pipe(
    switchMap(({ carId }) => this.api.leaders<'interlagos'>({ track: 'interlagos', direction: 'down', carId })
      .pipe(startWith(undefined), catchError(() => of(null)))),
  ));
}
