import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RACE_COLORS } from '../../services/challenges/circuit/circuit-race';
import { CircuitService } from '../../services/challenges/circuit/circuit.service';
import type { Standing } from '../../services/challenges/circuit/race-order';

/** Live order of the race. Each line carries the colour of the ghost on track. */
@Component({
  selector: 'app-race-board',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ol aria-label="Posições da corrida">
      @for (row of game.standings(); track row.racer.seat) {
        <li [class.me]="row.racer.seat === game.online.room()?.you" [class.out]="row.racer.out">
          <b>{{ $index + 1 }}</b><i [style.background]="colors[row.racer.slot]"></i>
          <span>{{ row.racer.name }}</span><small>{{ gap(row, $first) }}</small>
        </li>
      }
    </ol>
  `,
  styles: `
    ol { list-style: none; margin: 0; padding: 0; width: 17em; letter-spacing: .02em; }
    li { display: grid; grid-template-columns: 1.3em 4px 1fr auto; align-items: center; gap: .6em; padding: .32em .6em; background: #070c148f; }
    li + li { margin-top: 2px; }
    i { align-self: stretch; }
    b { text-align: right; }
    span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    small { font-size: .92em; }
    .me { background: #070c14d9; color: var(--lime); }
    .out { opacity: .55; }
    @media (max-width: 670px) { ol { width: 12em; } }
  `,
})
export class RaceBoardComponent {
  readonly game = inject(CircuitService);
  readonly colors = RACE_COLORS;

  gap({ racer, gap, lapped }: Standing, first: boolean): string {
    if (racer.out) return 'Fora';
    if (first) return 'Líder';
    if (lapped) return lapped === 1 ? '+1 volta' : `+${lapped} voltas`;
    return gap === null ? '' : '+' + (gap / 1000).toFixed(1).replace('.', ',');
  }
}
