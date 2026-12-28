import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ChallengeService } from '../../services/challenges/challenge.service';

interface HourPreset { readonly label: string; readonly hour: number | null }

@Component({
  selector: 'app-race-hour',
  standalone: true,
  template: `
    <label>
      Horário
      <input type="range" min="0" max="23.75" step="0.25" aria-label="Horário da prova" [value]="game.stageHour()"
        [attr.aria-valuetext]="clock()" #slider (input)="game.hour.set(slider.valueAsNumber)">
      <output>{{ clock() }}</output>
    </label>
    <div role="group" aria-label="Horários prontos">
      @for (preset of presets; track preset.label) {
        <button type="button" [attr.aria-pressed]="game.hour() === preset.hour" (click)="game.hour.set(preset.hour)">{{ preset.label }}</button>
      }
    </div>
  `,
  styles: `
    @use '../../styles/menu-ui' as ui;
    :host { display: block; margin: 0 0 14px; padding-bottom: 12px; border-bottom: 1px solid ui.$line; }
    label { display: grid; grid-template-columns: 70px 1fr 48px; gap: 6px; align-items: center; min-height: 30px; font-size: 14px; }
    input { accent-color: ui.$ice; cursor: pointer; margin: 0; width: 100%; min-width: 0; }
    output { font-weight: 700; text-align: right; font-variant-numeric: tabular-nums; }
    div { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 4px; }
    button { @include ui.button; flex: 1 0 auto; min-height: 30px; padding: 5px 7px; font-size: 11px; }
    button[aria-pressed=true] { @include ui.selected; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RaceHourComponent {
  protected readonly game = inject(ChallengeService);
  protected readonly presets: readonly HourPreset[] = [
    { label: 'Da pista', hour: null }, { label: 'Amanhecer', hour: 6.25 }, { label: 'Meio-dia', hour: 12 },
    { label: 'Pôr do sol', hour: 17.75 }, { label: 'Noite', hour: 22 },
  ];
  protected readonly clock = computed(() => {
    const minutes = Math.round(this.game.stageHour() * 60);
    return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
  });
}
