import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { supportsBodyKits, BODY_KITS, type BodyKit } from '../../models/body-kit';
import { KIT_DETAILS } from '../../models/body-kit-details';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { BodyKitService } from '../../services/garage/body-kit.service';
import { BayComponent } from './bay/bay.component';

@Component({
  selector: 'app-body-kit-panel',
  standalone: true,
  imports: [BayComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './body-kit-panel.component.html',
  styleUrl: './body-kit-panel.component.scss',
})
export class BodyKitPanelComponent {
  readonly carId = input.required<string>();
  private readonly garage = inject(GarageService);
  readonly service = inject(BodyKitService);
  readonly state = inject(GameStateService);
  readonly car = computed(() => this.garage.getStoredCar(this.carId()));
  readonly demo = computed(() => this.service.demo(this.carId()));
  readonly kits = BODY_KITS;
  readonly supportsBodyKits = supportsBodyKits;
  readonly details = computed(() => {
    const type = this.car()?.type;
    return supportsBodyKits(type) ? ['Carroceria e rodas de fábrica', ...KIT_DETAILS[type]] : [];
  });
  private readonly draft = signal<{id: string; kit: BodyKit} | null>(null);
  readonly installed = computed(() => this.car()?.bodyKit ?? 'Original');
  readonly selected = computed(() => {
    const choice = this.draft();
    return choice?.id === this.carId() ? choice.kit : this.installed();
  });
  readonly price = computed(() => {
    const car = this.car();
    return car && this.service.price(car,this.selected());
  });
  readonly shortfall = computed(() => this.demo() ? 0 : Math.max(0,(this.price() ?? 0) - this.state.totalMoney()));
  readonly error = signal(false);
  private readonly fmt = new Intl.NumberFormat('pt-BR');

  money(amount: number): string {
    return '$ ' + this.fmt.format(amount);
  }

  label(kit: BodyKit): string {
    if (kit === this.installed()) return 'Instalado';
    const car = this.car();
    const price = car && this.service.price(car,kit);
    if (price === undefined) return 'Prévia';
    if (price) return this.money(price);
    return kit === 'Original' ? 'Grátis' : 'Comprado';
  }

  select(kit: BodyKit): void {
    this.error.set(false);
    this.draft.set({id:this.carId(),kit});
  }

  async install(): Promise<void> {
    if (this.service.saving() || this.shortfall() || this.selected() === this.installed()) return;
    const id = this.carId();
    this.error.set(false);
    const ok = await this.service.apply(id,this.selected());
    if (id === this.carId()) this.error.set(!ok);
  }
}
