import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RACE_COLORS } from '../../services/challenges/circuit/circuit-race';
import { circuitVehicles } from '../../services/challenges/circuit/circuit-vehicles';
import { RaceHost } from '../../services/challenges/circuit/race-host';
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
          <thead><tr><th></th><th>Piloto</th>@if (circuit()) { <th>Voltas</th> }<th>Tempo</th>@if (circuit()) { <th>Melhor volta</th><th>Anuladas</th> }</tr></thead>
          <tbody>
            @for (racer of rows(); track racer.seat) {
              <tr [class.me]="racer.seat === online.room()?.you">
                <td>{{ $index + 1 }}</td>
                <th scope="row" [style.border-left-color]="colors[racer.slot]">{{ racer.name }}<small>{{ names.get(racer.carId) }}</small></th>
                @if (circuit()) { <td>{{ racer.laps }}/{{ race.total }}</td> }
                <td>{{ total(racer) }}</td>
                @if (circuit()) {
                  <td>{{ racer.best === null ? '—' : time(racer.best) }}</td>
                  <td>{{ racer.invalid || '—' }}</td>
                }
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
  private readonly game = inject(RaceHost);
  readonly online = this.game.online;
  readonly race = computed(() => this.online.room()?.race);
  /** Cars still on track follow the live order: the server only knows the laps it checked. */
  readonly rows = computed(() => {
    const race = this.race();
    if (!race || race.over) return race?.racers ?? [];
    const place = new Map(this.game.standings().map(({ racer }, i) => [racer.seat, i]));
    return [...race.racers].sort((a, b) => (place.get(a.seat) ?? 0) - (place.get(b.seat) ?? 0));
  });
  readonly circuit = computed(() => this.game.raceMode() === 'circuit');
  readonly time = raceTime;
  readonly colors = RACE_COLORS;
  readonly names = new Map<string, string>(circuitVehicles.map(car => [car.id, car.name]));
  readonly title = computed(() => {
    const race = this.race(), me = this.online.racer();
    if (!race || !me) return '';
    if (this.game.failure()) return this.game.failure();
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
