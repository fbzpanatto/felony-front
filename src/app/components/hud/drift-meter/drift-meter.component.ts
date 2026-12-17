import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-drift-meter',
  standalone: true,
  templateUrl: './drift-meter.component.html',
  styleUrl: './drift-meter.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DriftMeterComponent {
  readonly state = input.required<'off' | 'on' | 'spin'>();
  readonly ratio = input.required<number>();
  readonly degrees = input.required<number>();
  readonly combo = input(0);
  readonly award = input<{ total: number; gain: number } | null>(null);
  readonly cash = input(0);
  readonly ticks = Array.from({ length: 43 }, (_, i) => i - 21);
  readonly angle = computed(() => -21 * Math.max(-1, Math.min(1, this.ratio())));
  readonly driftZone = computed(() => {
    if (this.state() === 'spin') return 'spin';
    const r = Math.abs(this.ratio());
    return r > 0.85 ? 'danger' : r > 0.72 ? 'edge' : r > 0.28 ? 'sweet' : 'low';
  });
  readonly driftLabel = computed(() => ({ spin: 'RODOU', danger: 'CONTRA-ESTERCE', edge: 'NO LIMITE', sweet: 'DRIFT', low: 'DRIFT' })[this.driftZone()]);
}
