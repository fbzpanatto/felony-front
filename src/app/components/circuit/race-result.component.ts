import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RACE_COLORS } from '../../services/challenges/circuit/circuit-race';
import { circuitVehicles } from '../../services/challenges/circuit/circuit-vehicles';
import { CircuitService } from '../../services/challenges/circuit/circuit.service';
import type { RacerView } from '../../services/challenges/circuit/race-room.service';
import { raceTime } from '../../services/challenges/drift-ranking';

/** Race table as the server checked it. It keeps filling in while others are still on track. */
@Component({
  selector: 'app-race-result',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (race(); as race) {
      <h1>{{ title() }}</h1>
      <p role="status">{{ race.over ? 'Corrida encerrada' : online.reconnecting() ? 'Reconectando à sala…' : 'Aguardando os outros pilotos' }}</p>
      <div class="scroll">
        <table>
          <thead><tr><th></th><th>Piloto</th><th>Voltas</th><th>Tempo</th><th>Melhor volta</th><th>Anuladas</th></tr></thead>
          <tbody>
            @for (racer of race.racers; track racer.seat) {
              <tr [class.me]="racer.seat === online.room()?.you">
                <td>{{ $index + 1 }}</td>
                <th scope="row" [style.border-left-color]="colors[racer.slot]">{{ racer.name }}<small>{{ names.get(racer.carId) }}</small></th>
                <td>{{ racer.laps }}/{{ race.total }}</td>
                <td>{{ total(racer) }}</td>
                <td>{{ racer.best === null ? '—' : time(racer.best) }}</td>
                <td>{{ racer.invalid || '—' }}</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styleUrl: './race-result.component.scss',
})
export class RaceResultComponent {
  private readonly game = inject(CircuitService);
  readonly online = this.game.online;
  readonly race = computed(() => this.online.room()?.race);
  readonly time = raceTime;
  readonly colors = RACE_COLORS;
  readonly names = new Map<string, string>(circuitVehicles.map(car => [car.id, car.name]));
  readonly title = computed(() => {
    const race = this.race(), me = this.online.racer();
    if (!race || !me) return '';
    if (this.game.health.hpPercentage() <= 0) return 'Carro destruído';
    if (me.out) return 'Fora da corrida';
    if (!me.done && !race.over) return 'Conferindo a chegada';
    return race.racers.indexOf(me) + 1 + 'º lugar';
  });

  total(racer: RacerView): string {
    const race = this.race()!, [leader] = race.racers;
    if (racer.out) return 'Fora';
    if (!racer.done) return race.over ? 'Não terminou' : 'Na pista';
    if (racer === leader) return raceTime(racer.time);
    const behind = leader.laps - racer.laps;
    if (behind) return behind === 1 ? '+1 volta' : `+${behind} voltas`;
    return '+' + ((racer.time - leader.time) / 1000).toFixed(3).replace('.', ',');
  }
}
