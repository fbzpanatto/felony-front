import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { EngineInstruments } from '../../../services/audio/engine-instruments';
import { DecimalPipe } from '@angular/common';

const REDLINE_FROM = 0.55;

/** Apresentação dos dados de condução; a simulação permanece no game loop. */
@Component({
  selector: 'app-speedometer',
  standalone: true,
  imports: [DecimalPipe],
  templateUrl: './speedometer.component.html',
  styleUrl: './speedometer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeedometerComponent {
  readonly speed = input.required<number>();
  readonly unit = input.required<string>();
  readonly gear = input.required<string>();
  readonly odometer = input.required<string>();
  readonly boost = input.required<number>();
  readonly exhausted = input.required<boolean>();
  readonly integrity = input.required<number>();
  readonly integrityColor = input.required<string>();
  readonly critical = input.required<boolean>();
  readonly limiter = input.required<boolean>();
  readonly wrongWay = input.required<boolean>();
  readonly overLimit = input.required<boolean>();
  readonly engine = inject(EngineInstruments);
  readonly displayedGear = computed(() => {
    const mode = this.gear();
    if (mode !== 'D') return mode;
    const gear = this.engine.gear();
    return gear === -1 ? 'R' : String(gear ?? mode);
  });
  readonly showRpm = computed(() => this.gear() !== 'PÉ' && this.engine.redline() > 0);
  readonly rpmPercent = computed(() => Math.min(100, 100 * this.engine.rpm() / Math.max(1, this.engine.redline())));
  readonly rpmLabel = computed(() => Math.round(this.engine.rpm() / 50) * 50);
  readonly boostLevel = computed(() => Math.max(0, Math.min(100, this.boost())));
  readonly integrityLevel = computed(() => Math.max(0, Math.min(100, this.integrity())));
  readonly scaleMaximum = computed(() => this.unit().toLowerCase() === 'mph' ? 200 : 300);
  readonly boosting = computed(() => this.gear() === 'N2O');
  readonly redline = computed(() => {
    const max = this.scaleMaximum();
    const heat = Math.max(0, Math.min(1, (this.speed() - max * REDLINE_FROM) / (max * (1 - REDLINE_FROM) * 0.6)));
    return this.boosting() ? Math.max(heat, 0.5) : heat;
  });
  readonly needleAngle = computed(() => -130 + Math.max(0, Math.min(this.scaleMaximum(), this.speed())) / this.scaleMaximum() * 260);
  readonly dialTicks = Array.from({ length: 51 }, (_, index) => {
    const angle = -130 + index * 5.2;
    const radians = angle * Math.PI / 180;
    return { angle, major: index % 5 === 0, labelIndex: index / 5,
      x: 150 + Math.sin(radians) * 103, y: 150 - Math.cos(radians) * 103 };
  });
}
