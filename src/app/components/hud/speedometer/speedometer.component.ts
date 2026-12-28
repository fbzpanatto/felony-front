import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { type DashReadings, dashInView, dashReadings, PowertrainService } from '../../../services/powertrain.service';
import { mouseSteering } from '../../../services/game/mouse-steering';
import { wheelInSight } from '../../../services/game/dev-trials';
import { DecimalPipe } from '@angular/common';

const SWEEP = 234;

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
  constructor() {
    effect(() => Object.assign(dashReadings, {
      health: this.integrityLevel() / 100, nitro: this.boostLevel() / 100, spent: this.exhausted(),
      over: this.overLimit() && !this.limiter(), mph: this.unit().toLowerCase() === 'mph',
    } satisfies DashReadings));
  }

  readonly wheel = mouseSteering;
  readonly wheelInSight = wheelInSight;
  /** The car's own dash is in view and already shows all of this. */
  readonly onDash = dashInView.asReadonly();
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
  readonly engine = inject(PowertrainService);
  readonly displayedGear = computed(() => {
    const mode = this.gear();
    if (mode === 'PÉ') return mode;
    const gear = this.engine.gear();
    return gear === -1 ? 'R' : String(gear ?? 'D');
  });
  readonly showRpm = computed(() => this.gear() !== 'PÉ' && this.engine.redline() > 0);
  readonly rpmPercent = computed(() => Math.min(100, 100 * this.engine.rpm() / Math.max(1, this.engine.redline())));
  readonly rpmLabel = computed(() => Math.round(this.engine.rpm() / 50) * 50);
  readonly boostLevel = computed(() => Math.max(0, Math.min(100, this.boost())));
  readonly integrityLevel = computed(() => Math.max(0, Math.min(100, this.integrity())));
  readonly scaleMaximum = computed(() => this.unit().toLowerCase() === 'mph' ? 200 : 300);
  readonly boosting = computed(() => this.gear() === 'N2O');
  readonly maximum = computed(() => this.showRpm() ? Math.ceil(this.engine.redline() / 1000) : this.scaleMaximum());
  readonly warningStart = computed(() => this.showRpm() ? .9 * this.engine.redline() / (1000 * this.maximum()) : .9);
  readonly level = computed(() => {
    const value = this.showRpm() ? this.engine.rpm() / 1000 : this.speed();
    return Math.max(0, Math.min(1, value / this.maximum()));
  });
  readonly needleAngle = computed(() => (this.level() - .5) * SWEEP);
  readonly dialTicks = computed(() => {
    const divisions = this.showRpm() ? this.maximum() : 10;
    return Array.from({ length: divisions * 5 + 1 }, (_, i) => {
      const angle = (i / (divisions * 5) - .5) * SWEEP;
      const radians = angle * Math.PI / 180;
      return { angle, major: i % 5 === 0, label: i / 5 * this.maximum() / divisions,
        x: 150 + Math.sin(radians) * 93, y: 150 - Math.cos(radians) * 93 };
    });
  });
}
