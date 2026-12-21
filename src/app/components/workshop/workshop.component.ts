import { supportsBodyKits } from '../../models/body-kit';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { PartsService } from '../../services/parts.service';
import { EQUIP_SLOTS, TIER_COLOR, TIER_LABEL, type PartDef, type PartSlot } from '../../models/part';
import { TIER_GATE_KM } from '../../services/garage/parts-pricing';
import { modLines, partArt } from '../../services/garage/parts-presentation';
import { WeightPreviewComponent } from '../weight-preview/weight-preview.component';
import { BodyKitPanelComponent } from './body-kit-panel.component';
import { BayComponent } from './bay/bay.component';

interface Choice {
  part: PartDef;
  id: string;
  owner: string | null;
}

@Component({
  selector: 'app-workshop',
  standalone: true,
  imports: [BodyKitPanelComponent, WeightPreviewComponent, BayComponent, NgTemplateOutlet],
  templateUrl: './workshop.component.html',
  styleUrl: './workshop.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkshopComponent {
  readonly streetCarId = input<string | null | undefined>(undefined);
  readonly bodyTab = signal(false);
  readonly vehicleId = input<string | null>(null);
  readonly gameState = inject(GameStateService);
  readonly parts = inject(PartsService);
  readonly garage = inject(GarageService);
  private readonly bay = viewChild(BayComponent);
  private readonly priceFmt = new Intl.NumberFormat('pt-BR');
  readonly tierColor = TIER_COLOR;
  readonly tierLabel = TIER_LABEL;
  readonly art = partArt;
  readonly mods = modLines;
  readonly slots = EQUIP_SLOTS;
  readonly pending = signal(false);
  readonly slot = signal<PartSlot>('tire');
  private readonly inventoryMode = signal<boolean | null>(null);
  private readonly selection = signal<{ carId: string | null; id: string } | null>(null);
  readonly inventory = computed(() => this.inventoryMode() ?? !!this.vehicleId());
  readonly carId = computed(() => this.vehicleId() ?? (this.streetCarId() === undefined ? this.garage.activeVehicleId() : this.streetCarId() ?? null));
  readonly kitCarId = computed(() => {
    const id = this.carId();
    return id && supportsBodyKits(this.garage.getStoredCar(id)?.type) ? id : null;
  });
  readonly balance = computed(() => '$ ' + this.priceFmt.format(this.gameState.cash() + this.gameState.banked()));
  readonly installed = computed(() => this.parts.partInSlot(this.carId(), this.slot()));
  readonly backpack = computed(() => this.parts.backpackFor(this.carId()));
  readonly choices = computed<Choice[]>(() => {
    const slot = this.slot();
    if (!this.inventory()) {
      return this.parts.catalogParts().filter(part => part.slot === slot)
        .sort((a, b) => a.tier - b.tier || a.price - b.price)
        .map(part => ({ part, id: part.id, owner: null }));
    }
    const options = this.backpack().filter(item => item.def.slot === slot)
      .map(item => ({ part: item.def, id: item.instance.id, owner: item.equippedOn }));
    const current = this.installed();
    if (current) options.unshift({ part: current.def, id: current.instance.id, owner: this.carId() });
    return options;
  });
  readonly selected = computed(() => {
    const selected = this.selection();
    const choices = this.choices();
    return choices.find(item => selected?.carId === this.carId() && item.id === selected.id) ?? choices[0];
  });
  readonly position = computed(() => this.choices().indexOf(this.selected()));

  ownerLabel(id: string): string {
    const type = this.garage.getStoredCar(id)?.type;
    return this.garage.CATALOG.find(c => c.id === type)?.name ?? 'Outro carro';
  }

  count(slot: PartSlot): number {
    return this.backpack().filter(item => item.def.slot === slot).length;
  }

  browse(inventory: boolean): void {
    this.inventoryMode.set(inventory);
    this.selection.set(null);
  }

  chooseSlot(slot: PartSlot): void {
    this.slot.set(slot);
    this.selection.set(null);
  }

  advance(delta: number): void {
    const options = this.choices();
    if (!options.length) return;
    const option = options[(this.position() + delta + options.length) % options.length];
    this.selection.set({ carId: this.carId(), id: option.id });
  }

  price(part: PartDef): string {
    return part.price === 0 ? 'Grátis' : '$ ' + this.priceFmt.format(part.price);
  }

  gate(part: PartDef): number {
    return TIER_GATE_KM[part.tier];
  }

  bloqueadaPorGate(part: PartDef): boolean {
    return part.price !== 0 && this.gate(part) > this.garage.fronteiraMaxKm();
  }

  async apply(store = false): Promise<void> {
    const item = this.selected();
    const id = this.carId();
    const owned = this.inventory();
    if (!item || this.pending() || (!id && !store) || (owned && store)) return;
    if (!owned && this.bloqueadaPorGate(item.part)) return;
    if (!store) this.bay()?.prepareAudio();
    this.pending.set(true);
    try {
      if (store) {
        if (await this.parts.buy(item.part.id) && this.carId() === id) {
          this.browse(true);
          const last = this.backpack().filter(entry => entry.def.id === item.part.id && !entry.equippedOn).at(-1);
          if (last) this.selection.set({ carId: id, id: last.instance.id });
        }
        return;
      }
      if (!id) return;
      const remove = owned && item.owner === id;
      const ok = owned
        ? await (remove ? this.parts.unequipInstance(item.id) : this.parts.equip(item.id, id))
        : await this.parts.buyAndEquip(item.part.id, id);
      if (!ok || this.carId() !== id) return;
      this.inventoryMode.set(true);
      const instanceId = owned ? item.id : this.installed()?.instance.id;
      if (instanceId) this.selection.set({ carId: id, id: instanceId });
      this.bay()?.play(remove ? 'remove' : 'install');
    } finally {
      this.pending.set(false);
    }
  }

  close(): void {
    this.gameState.isShopOpen.set(false);
  }
}
