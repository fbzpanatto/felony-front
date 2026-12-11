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
  readonly driftZone = computed(() => {
    if (this.state() === 'spin') return 'spin';
    const r = Math.abs(this.ratio());
    return r > 0.85 ? 'danger' : r > 0.72 ? 'edge' : r > 0.28 ? 'sweet' : 'low';
  });
  readonly driftLabel = computed(() => ({ spin: 'RODOU', danger: 'CONTRA-ESTERCE', edge: 'NO LIMITE', sweet: 'DRIFT', low: 'DRIFT' })[this.driftZone()]);
}
