import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { changeFeel, FEEL_GROUPS, feelDefaults, feelReport, maxOf, speedFeel, startOf, type FeelGroup, type FeelKey } from '../../services/game/speed-feel';

/** Sliders of the speed trial. They keep the driving keys alive while the mouse drags them. */
@Component({
  selector: 'app-dev-speed',
  standalone: true,
  templateUrl: './dev-speed.component.html',
  styleUrl: './dev-speed.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DevSpeedComponent {
  readonly groups = FEEL_GROUPS;
  readonly state = speedFeel;
  readonly maxOf = maxOf;
  readonly startOf = startOf;
  readonly rains = [{ name: 'Normal', downpour: false }, { name: 'Torrencial', downpour: true }] as const;
  readonly copied = signal('Copiar ajustes');
  private dragging = false;

  adjust(key: FeelKey, level: number): void {
    if (Number.isFinite(level)) changeFeel(saved => ({ ...saved, levels: { ...saved.levels, [key]: level } }));
  }

  toggle(id: FeelGroup): void {
    changeFeel(saved => ({ ...saved, groups: { ...saved.groups, [id]: !saved.groups[id] } }));
  }

  /** Picks a kind of rain and starts it. A second click on the same kind stops it. */
  pour(downpour: boolean): void {
    changeFeel(saved => ({ ...saved, downpour, groups: { ...saved.groups, rain: !saved.groups.rain || saved.downpour !== downpour } }));
  }

  toggleAll(): void {
    changeFeel(saved => ({ ...saved, on: !saved.on }));
  }

  restore(group: typeof FEEL_GROUPS[number]): void {
    const { levels } = feelDefaults();
    changeFeel(saved => ({ ...saved, levels: { ...saved.levels, ...Object.fromEntries(group.items.map(({ key }) => [key, levels[key]])) } }));
  }

  restoreAll(): void {
    changeFeel(feelDefaults);
  }

  grab(): void {
    this.dragging = true;
  }

  /** Gives the keyboard back to the car. */
  release(slider: HTMLInputElement): void {
    this.dragging = false;
    slider.blur();
  }

  /** Arrow keys drive the car during a drag, so they must not move the slider too. */
  key(event: KeyboardEvent): void {
    if (this.dragging) event.preventDefault();
  }

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(feelReport());
      this.copied.set('Copiado! Cole no chat');
    } catch {
      this.copied.set('Não deu para copiar');
    }
    setTimeout(() => this.copied.set('Copiar ajustes'), 2500);
  }
}
