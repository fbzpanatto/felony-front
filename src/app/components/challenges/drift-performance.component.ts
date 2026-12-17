import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ChallengeService } from '../../services/challenges/challenge.service';
import { GameStateService } from '../../services/game-state.service';

@Component({
  selector: 'app-drift-performance',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', 'aria-label': 'Dados da corrida' },
  styleUrl: './drift-performance.component.scss',
  template: `
    <div><span>Em drift</span><strong>{{ distance() }}</strong></div>
    <div><span>Média em drift</span><strong>{{ speed() }}</strong></div>
    <div><span>Chegada est.</span><strong>{{ arrival() }}</strong></div>
  `,
})
export class DriftPerformanceComponent {
  private readonly game = inject(ChallengeService);
  private readonly settings = inject(GameStateService);
  readonly distance = computed(() => this.settings.formatDistance(this.game.driftMeters()).replace('.', ','));
  readonly speed = computed(() => {
    const speed = this.game.averageDriftSpeed();
    return speed === null ? '—' : this.settings.speedForDisplay(speed) + ' ' + this.settings.displayUnit();
  });
  readonly arrival = computed(() => {
    const seconds = this.game.projectedSeconds();
    return seconds === null ? '—' : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  });
}
