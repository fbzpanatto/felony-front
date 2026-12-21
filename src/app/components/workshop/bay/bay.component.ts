import {
  ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, computed, effect, inject, input, signal, viewChild,
} from '@angular/core';
import { AudioService } from '../../../services/audio.service';
import { GarageService } from '../../../services/garage.service';
import { VehicleFactoryService } from '../../../services/vehicle-factory.service';
import { fixedCarPaint, FIXED_COLORS } from '../../../services/vehicles/factory/vehicle-mix';
import { computeTrueStats, linhasDyno } from '../../../services/garage/dyno';
import { partArt } from '../../../services/garage/parts-presentation';
import type { PartDef, PartSlot } from '../../../models/part';
import { WorkshopStage, type BayAction } from './stage';

@Component({
  selector: 'app-workshop-bay',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <canvas #canvas aria-hidden="true"></canvas>
    @if (failed()) {
      <div class="fallback"><img [src]="art(slot())" alt="">Visualização 3D indisponível</div>
    } @else if (loading()) {
      <div class="fallback">Preparando o elevador…</div>
    }
    <div class="name"><small>BOX &nbsp; 01</small>{{ name() }}</div>
    @if (car()) {
      <button type="button" (click)="test()" [attr.aria-pressed]="testing()">{{ testing() ? 'Fechar teste' : 'Dinamômetro' }}</button>
    }
    @if (testing()) {
      <div class="results">
        <small>SEM PEÇAS / COM ACERTO E PEÇAS</small>
        @for (row of stats(); track row.label) {
          <div>{{ row.label }} <span>{{ row.antes }}</span><b>{{ row.depois }}</b></div>
        }
      </div>
    }
    <div class="status" role="status">{{ status() }}</div>
  `,
  styleUrl: './bay.component.scss',
})
export class BayComponent implements OnDestroy {
  readonly carId = input.required<string | null>();
  readonly slot = input.required<PartSlot>();
  readonly part = input<PartDef>();
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly factory = inject(VehicleFactoryService);
  private readonly garage = inject(GarageService);
  private readonly audio = inject(AudioService);
  private readonly zone = inject(NgZone);
  private stage?: WorkshopStage;
  private timer?: number;
  readonly status = signal('');
  readonly testing = signal(false);
  readonly failed = signal(false);
  readonly loading = signal(false);
  readonly art = partArt;
  readonly car = computed(() => {
    const id = this.carId();
    return id ? this.garage.getStoredCar(id) : undefined;
  });
  readonly entry = computed(() => this.garage.CATALOG.find(c => c.id === this.car()?.type));
  readonly name = computed(() => this.entry()?.name ?? this.car()?.type ?? 'Sem veículo');
  readonly stats = computed(() => {
    const id = this.carId();
    if (!id) return [];
    const stock = this.garage.specSemPecas(id);
    const built = this.garage.getModifiedVehicleSpec(id);
    if (!stock || !built) return [];
    return linhasDyno(computeTrueStats(stock), computeTrueStats(built, stock.driftGrip), 0, 0)
      .filter(row => ['0–100', 'FINAL', 'CURVA', '0–100 N2O', 'FINAL N2O'].includes(row.label));
  });

  constructor() {
    effect(onCleanup => {
      const canvas = this.canvas()?.nativeElement;
      if (!canvas) return;
      const car = this.car();
      const paint = car && (fixedCarPaint(car.type) ?? car.paint ?? this.entry()?.livery ?? FIXED_COLORS[car.type]?.at(-1));
      let active = true;
      onCleanup(() => { active = false; });
      this.failed.set(false);
      this.loading.set(!!car);
      this.testing.set(false);
      this.status.set('');
      this.zone.runOutsideAngular(() => {
        try {
          this.stage ??= new WorkshopStage(canvas, this.factory);
          this.stage.show(car?.type, paint ?? 0xff2043).then(() => {
            if (active) this.loading.set(false);
          }).catch(() => { if (active) this.failed.set(true); });
        } catch {
          this.failed.set(true);
        }
      });
    }, { allowSignalWrites: true });
    effect(() => {
      const slot = this.slot();
      const part = this.part();
      this.canvas();
      this.zone.runOutsideAngular(() => this.stage?.select(slot, part));
      this.testing.set(false);
    }, { allowSignalWrites: true });
  }

  prepareAudio(): void {
    if (!this.audio.soundEnabled()) return;
    this.audio.init();
    this.audio.resume();
  }

  test(): void {
    this.testing.update(value => !value);
    if (this.testing()) this.play('dyno');
  }

  play(kind: BayAction): void {
    this.zone.runOutsideAngular(() => this.stage?.play(kind));
    clearTimeout(this.timer);
    if (kind === 'dyno') return;
    this.testing.set(false);
    this.audio.workshopTool();
    this.status.set(kind === 'install' ? 'Peça instalada' : 'Peça removida');
    this.timer = window.setTimeout(() => this.status.set(''), 1600);
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.stage?.dispose();
  }
}
