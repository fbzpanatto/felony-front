import { ChangeDetectionStrategy, Component, computed } from '@angular/core';
import { wheelInSight } from '../../../services/game/dev-trials';
import { mouseSteering } from '../../../services/game/mouse-steering';

@Component({
  selector: 'app-mouse-zones',
  standalone: true,
  templateUrl: './mouse-zones.component.html',
  styleUrl: './mouse-zones.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MouseZonesComponent {
  readonly wheel = mouseSteering;
  readonly inSight = computed(() => wheelInSight() && !!this.wheel.preference());
  readonly visible = computed(() => this.wheel.captured() && !!this.wheel.preference()?.lines);
  readonly deadZone = computed(() => this.wheel.preference()?.deadZone ?? 0);
  readonly degrees = computed(() => Math.round(Math.abs(this.wheel.angle())));
  readonly side = computed(() => !this.degrees() ? 'RETO' : this.wheel.turn() < 0 ? 'ESQUERDA' : 'DIREITA');
  /** Quarter marks of each half, as a percent of the screen width. */
  readonly marks = computed(() => [.25, .5, .75, 1].flatMap(share => {
    const label = Math.round((this.wheel.preference()?.range ?? 0) / 2 * share);
    const reach = 50 * (this.wheel.dead() + (this.wheel.full() - this.wheel.dead()) * share);
    return [{ label, left: 50 - reach }, { label, left: 50 + reach }];
  }));
}
