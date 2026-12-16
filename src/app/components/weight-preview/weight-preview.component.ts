import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { PartDef } from '../../models/part';
import { GarageService } from '../../services/garage.service';
import { computeTrueStats } from '../../services/garage/dyno';
import type { UpgradeLevels } from '../../services/garage/stored-vehicle';

@Component({
  selector: 'app-weight-preview',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (effect(); as change) {
      <div aria-live="polite">
        @if (part()) { <strong>Ao instalar · {{ change.weight }}</strong> }
        @else if (draft()) { <strong>Com a redistribuição</strong> }
        @for (row of change.rows; track row.label) {
          <span>{{ row.label }} <b [class.loss]="row.loss">{{ row.value }}</b></span>
        }
      </div>
    }
  `,
  styles: [`
    div { display: grid; gap: 4px; margin-block: 6px; font: 500 13px/1.35 sans-serif; color: #cbd5e1; }
    span { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 8px; }
    b { color: #a8e3b4; font-variant-numeric: tabular-nums; }
    b.loss { color: #ff8898; }
  `],
})
export class WeightPreviewComponent {
  private readonly garage = inject(GarageService);
  readonly carId = input.required<string | null>();
  readonly part = input<PartDef>();
  readonly draft = input<UpgradeLevels | null>(null);

  readonly effect = computed(() => {
    const id = this.carId();
    if (!id) return null;
    const part = this.part();
    const current = this.garage.getModifiedVehicleSpec(id);
    const next = part ? this.garage.getModifiedVehicleSpec(id, part)
      : this.garage.getPreviewSpec(id, 'mass', this.draft() ?? undefined);
    if (!current || !next || current.mass === next.mass) return null;

    const before = computeTrueStats(current);
    const after = computeTrueStats(next);
    const rows: { label: string; value: string; loss: boolean }[] = [];
    const percent = (label: string, from: number, to: number) => {
      if (from <= 0 || from === to) return;
      const delta = (to / from - 1) * 100;
      rows.push({ label, value: delta.toLocaleString('pt-BR', { signDisplay: 'always', maximumFractionDigits: 2 }) + '%', loss: delta < 0 });
    };
    percent('Aceleração', current.accel, next.accel);
    percent('Frenagem', before.trueBrake, after.trueBrake);
    const seconds = (t: number) => Number.isFinite(t) ? t.toFixed(2).replace('.', ',') + ' s' : '—';
    if (seconds(before.time100) !== seconds(after.time100)) {
      rows.push({ label: '0–100 km/h', value: seconds(before.time100) + ' → ' + seconds(after.time100), loss: after.time100 > before.time100 });
    }
    const kg = (mass: number) => (mass * 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    return { weight: kg(current.mass) + ' → ' + kg(next.mass) + ' kg', rows };
  });
}
