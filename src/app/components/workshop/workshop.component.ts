import { WeightPreviewComponent } from '../weight-preview/weight-preview.component';
import { Component, inject, signal, computed, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { GameStateService } from '../../services/game-state.service';
import { GarageService } from '../../services/garage.service';
import { PartsService } from '../../services/parts.service';
import {
  EQUIP_SLOTS, TIER_COLOR, TIER_LABEL,
  type PartDef, type PartSlot, type PartTier,
} from '../../models/part';
import { TIER_GATE_KM } from '../../services/garage/parts-pricing';
import { modLines, partArt, type ModLine } from '../../services/garage/parts-presentation';

/**
 * OFICINA — uma prateleira só: PEÇAS.
 *
 * Pneu deixou de ser "desbloqueio permanente": comprar cria UMA instância na
 * mochila, exatamente como motor, turbo, câmbio, freio, suspensão, chassi e
 * nitro. O filtro PNEU é uma categoria entre as outras.
 *
 * COMPRAR E INSTALAR (TUNNING P0.4): o fluxo de 2 cliques — a peça cai direto
 * no slot dela no carro ativo (slot ocupado devolve a antiga para a mochila).
 * Quem prefere guardar usa "COMPRAR PARA A MOCHILA"; trocar entre carros
 * continua sendo arrasto na bancada.
 *
 * GATE DE CARREIRA (TUNNING P0.5): T3/T4 só abrem depois da fronteira km
 * 10/20. O servidor cobra na compra; aqui a peça aparece com cadeado e o
 * botão explica onde abre.
 *
 * Preço e modificadores vêm do servidor (`part_catalog`). O pneu de rua não
 * tem instância: é o padrão do slot vazio.
 */
@Component({
  selector: 'app-workshop',
  standalone: true,
  imports: [WeightPreviewComponent, CommonModule],
  templateUrl: './workshop.component.html',
  styleUrls: ['./workshop.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class WorkshopComponent {
  public readonly gameState = inject(GameStateService);
  public readonly parts = inject(PartsService);
  public readonly garage = inject(GarageService);

  private readonly priceFmt = new Intl.NumberFormat('pt-BR');

  public readonly tierColor = TIER_COLOR;
  public readonly tierLabel = TIER_LABEL;
  public readonly partArt = partArt;

  // Poder de compra REAL: o servidor debita cash primeiro e completa com o
  // cofre (`debitar` no backend), então o saldo exibido é cash + banked.
  public readonly saldoTotal = computed(() =>
    '$' + this.priceFmt.format(this.gameState.cash() + this.gameState.banked()),
  );

  /** Filtros de categoria — PNEU é o primeiro, não uma aba separada. */
  public readonly partSlots = [
    ...EQUIP_SLOTS.filter((s) => s.key === 'tire'),
    ...EQUIP_SLOTS.filter((s) => s.key !== 'tire'),
  ];

  /** Abre em PNEU (é o que o jogador compra primeiro), mas tudo mora na mesma lista. */
  public readonly selectedPartSlot = signal<PartSlot>('tire');
  public readonly selectedPartId = signal<string | null>(null);

  public readonly partsForSlot = computed<readonly PartDef[]>(() =>
    this.parts.catalogParts()
      .filter((p) => p.slot === this.selectedPartSlot())
      .sort((a, b) => a.tier - b.tier || a.price - b.price),
  );

  public readonly selectedPart = computed<PartDef | null>(() => {
    const lista = this.partsForSlot();
    return lista.find((p) => p.id === this.selectedPartId()) ?? lista[0] ?? null;
  });

  public selectPartSlot(slot: PartSlot): void {
    this.selectedPartSlot.set(slot);
    this.selectedPartId.set(null);
  }

  public selectPart(part: PartDef): void {
    this.selectedPartId.set(part.id);
  }

  public partPriceLabel(part: PartDef): string {
    return part.price === 0 ? 'GRÁTIS' : `$ ${this.priceFmt.format(part.price)}`;
  }

  public ownedCount(part: PartDef): number {
    return this.parts.ownedCount(part.id);
  }

  public modsOf(part: PartDef): ModLine[] {
    return modLines(part.mods);
  }

  /** Pneu não usa os nomes de tier das peças mecânicas. */
  public tierLabelOf(part: PartDef): string {
    return part.slot === 'tire' ? 'PNEU' : this.tierLabel[part.tier];
  }

  // ── Gate de carreira (TUNNING P0.5) ────────────────────────────────────────

  /** Fronteira (km) que o tier exige; 0 = sempre à venda. */
  public gateKmDo(tier: PartTier): number {
    return TIER_GATE_KM[tier] ?? 0;
  }

  /** true = o tier ainda não abriu para ESTE jogador (falta fronteira). */
  public bloqueadaPorGate(part: PartDef): boolean {
    return part.price !== 0 && this.gateKmDo(part.tier) > this.garage.fronteiraMaxKm();
  }

  /** Texto do cadeado: onde a peça abre. */
  public gateLabelOf(part: PartDef): string {
    return `ABRE NO KM ${this.gateKmDo(part.tier)}`;
  }

  // ── Compra ─────────────────────────────────────────────────────────────────

  /**
   * COMPRAR E INSTALAR (TUNNING P0.4): o fluxo de 2 cliques. A peça nova entra
   * direto no slot dela no carro ativo; se o slot estiver ocupado, a antiga
   * volta para a mochila (regra do servidor e do modo offline).
   */
  public async buyAndInstallSelectedPart(): Promise<void> {
    const part = this.selectedPart();
    if (!part || this.bloqueadaPorGate(part)) return;
    const carId = this.garage.activeVehicleId();
    if (!carId) {
      this.gameState.toast('ESCOLHA UM CARRO NA GARAGEM', '#ffd23f');
      return;
    }
    const ok = await this.parts.buyAndEquip(part.id, carId);
    if (ok) this.selectedPartId.set(part.id);
  }

  /** Compra = instância nova na mochila. Equipar é na bancada (arrastando). */
  public async buySelectedPart(): Promise<void> {
    const part = this.selectedPart();
    if (!part || this.bloqueadaPorGate(part)) return;
    const ok = await this.parts.buy(part.id);
    if (ok) this.selectedPartId.set(part.id);
  }

  public close(): void {
    this.gameState.isShopOpen.set(false);
  }
}
