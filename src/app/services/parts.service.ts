import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  PART_SLOTS,
  emptyVehicleParts,
  type PartDef,
  type PartInstance,
  type PartMods,
  type PartSlot,
  type PartTier,
  type VehicleParts,
} from '../models/part';
import { AuthService } from './auth.service';
import { CatalogService } from './catalog.service';
import { GameStateService } from './game-state.service';
import { PlayerApiService } from './api/player-api.service';
import type { ApiGarage, ApiPartSpec, ApiStoredVehicle } from './api/api.types';
import { PART_BY_ID, PART_CATALOG, PART_META } from './garage/parts-catalog';

/** O que a mochila precisa saber de cada peça para desenhar o chip. */
export interface BackpackItem {
  instance: PartInstance;
  def: PartDef;
  /** Carro onde ela está agora (null = mochila de verdade). */
  equippedOn: string | null;
}

/** Nota da construção ("MEXIDO DE ESQUINA", "PROJETO DE PISTA"...). */
export interface BuildRating {
  count: number;
  slots: number;
  power: number;
  label: string;
  color: string;
}

/**
 * PEÇAS DO CARRO — inventário, equipamento e o "spec com peças".
 *
 * CONTRATO
 *
 *   - **O que É:** o estado do jogador no sistema de peças: a mochila
 *     (`inventory`, instâncias compradas) e o mapa carro → slot → instância
 *     (`equipped`). Também é quem aplica os modificadores no spec do carro.
 *   - **O que NÃO é:** não é dono do preço (catálogo/servidor), nem da
 *     validação de compra (servidor), nem do carro (GarageService). Não abre
 *     tela: a bancada e a oficina consomem estes signals.
 *   - **REGRA DE OURO:** uma instância fica em UM carro por vez. Equipar uma
 *     peça que está em outro carro a MOVE — é o que permite trocar de carro
 *     com a mochila e montar o outro sem comprar de novo.
 *   - **ONLINE:** o servidor é a autoridade (posse, slot, débito). O estado
 *     local é aplicado só depois da resposta. Em dev sem login, o estado
 *     fica em memória durante a sessão.
 *
 * Por que não guardar isso no `GarageService`: a garagem já tem 500 linhas de
 * veículos, PF e slots; peça é outro ciclo de vida (instância compartilhável),
 * com outra tabela no backend. Ficam separados, mas conversam por injeção —
 * `GarageService.getModifiedVehicleSpec` pergunta o spec aqui.
 */
@Injectable({ providedIn: 'root' })
export class PartsService {
  private readonly catalog = inject(CatalogService);
  private readonly gameState = inject(GameStateService);
  private readonly auth = inject(AuthService);
  private readonly api = inject(PlayerApiService);

  /** Mochila: todas as instâncias que o jogador possui. */
  public readonly inventory = signal<PartInstance[]>([]);

  /** Carro (instance id) → peça instalada em cada slot. */
  public readonly equipped = signal<Record<string, VehicleParts>>({});

  /**
   * Catálogo exibido: servidor primeiro (preço autoritativo), fallback local.
   * Peça do servidor sem metadados no front não quebra a tela — vira
   * "PEÇA SEM NOME" e continua equipável.
   */
  public readonly catalogParts = computed<readonly PartDef[]>(() => {
    const remoto = this.catalog.partsCatalog;
    if (!remoto?.length) return PART_CATALOG;
    return remoto.map((p) => this.defFromServer(p));
  });

  public readonly catalogById = computed<ReadonlyMap<string, PartDef>>(
    () => new Map(this.catalogParts().map((p) => [p.id, p])),
  );

  /** Instância → carro onde está. Recalculado uma vez por mudança. */
  public readonly locationOf = computed<ReadonlyMap<string, string>>(() => {
    const mapa = new Map<string, string>();
    for (const [carId, slots] of Object.entries(this.equipped())) {
      for (const slot of PART_SLOTS) {
        const id = slots[slot];
        if (id) mapa.set(id, carId);
      }
    }
    return mapa;
  });

  constructor() {
    this.seedDevShowcase();
  }

  // ── Leitura ────────────────────────────────────────────────────────────────

  public def(partId: string | null | undefined): PartDef | null {
    if (!partId) return null;
    return this.catalogById().get(partId) ?? null;
  }

  public instance(instanceId: string | null | undefined): PartInstance | null {
    if (!instanceId) return null;
    return this.inventory().find((i) => i.id === instanceId) ?? null;
  }

  public partsOn(carId: string | null | undefined): VehicleParts {
    if (!carId) return emptyVehicleParts();
    return this.equipped()[carId] ?? emptyVehicleParts();
  }

  /** Peça instalada num slot (def + instância), ou null. */
  public partInSlot(carId: string | null | undefined, slot: PartSlot): { instance: PartInstance; def: PartDef } | null {
    const slots = this.partsOn(carId);
    const instance = this.instance(slots[slot]);
    if (!instance) return null;
    const def = this.def(instance.partId);
    return def ? { instance, def } : null;
  }

  public equippedOn(instanceId: string): string | null {
    return this.locationOf().get(instanceId) ?? null;
  }

  /** Modificadores de tudo que está no carro. Alimenta o spec efetivo. */
  public modsFor(carId: string | null | undefined): PartMods[] {
    if (!carId) return [];
    const slots = this.partsOn(carId);
    const mods: PartMods[] = [];
    for (const slot of PART_SLOTS) {
      const def = this.def(this.instance(slots[slot])?.partId);
      if (def) mods.push(def.mods);
    }
    return mods;
  }

  public ownedCount(partId: string): number {
    return this.inventory().filter((i) => i.partId === partId).length;
  }

  /** Itens que NÃO estão neste carro (é o que a mochila mostra). */
  public backpackFor(carId: string | null): BackpackItem[] {
    const aqui = new Set(Object.values(this.partsOn(carId)).filter((v): v is string => !!v));
    const itens: BackpackItem[] = [];
    for (const instance of this.inventory()) {
      if (aqui.has(instance.id)) continue;
      const def = this.def(instance.partId);
      if (!def) continue;
      itens.push({ instance, def, equippedOn: this.equippedOn(instance.id) });
    }
    return itens.sort((a, b) => a.def.slot.localeCompare(b.def.slot) || a.def.tier - b.def.tier);
  }

  /** Nota de "personalidade" da build — não afeta gameplay. */
  public buildRating(carId: string | null): BuildRating {
    const parts = this.partsOn(carId);
    const defs = PART_SLOTS
      .map((slot) => this.def(this.instance(parts[slot])?.partId))
      .filter((d): d is PartDef => !!d);
    const count = defs.length;
    const power = defs.reduce((n, d) => n + d.tier, 0);
    if (!count) return { count, slots: PART_SLOTS.length, power, label: 'ORIGINAL DE FÁBRICA', color: '#8c9098' };
    const avg = power / count;
    if (count === PART_SLOTS.length && avg >= 3.5) return { count, slots: PART_SLOTS.length, power, label: 'MONSTRO DE ASFALTO', color: '#ff2e88' };
    if (avg >= 3) return { count, slots: PART_SLOTS.length, power, label: 'PROJETO DE PISTA', color: '#ffd23f' };
    if (avg >= 2) return { count, slots: PART_SLOTS.length, power, label: 'PRONTO PRA RUA', color: '#3dff9e' };
    if (avg >= 1.5) return { count, slots: PART_SLOTS.length, power, label: 'PROJETO DE GARAGEM', color: '#2ff3ff' };
    return { count, slots: PART_SLOTS.length, power, label: 'MEXIDO DE ESQUINA', color: '#8c9098' };
  }

  // ── Hidratação ─────────────────────────────────────────────────────────────

  /** Chamada pelo `GarageService.hidratar` com o payload do servidor. */
  public hidratar(g: ApiGarage): void {
    this.inventory.set((g.partsInventory ?? []).map((p) => ({ id: p.id, partId: p.partId })));
    const mapa: Record<string, VehicleParts> = {};
    for (const v of g.vehicles) mapa[v.id] = this.partsFromApi(v);
    this.equipped.set(mapa);
  }

  private partsFromApi(v: ApiStoredVehicle): VehicleParts {
    const slots = emptyVehicleParts();
    for (const slot of PART_SLOTS) {
      const id = v.parts?.[slot];
      slots[slot] = typeof id === 'string' && id.length ? id : null;
    }
    return slots;
  }

  // ── Comandos ───────────────────────────────────────────────────────────────

  /**
   * Compra uma peça NOVA (instância própria). Não equipa — ela cai na mochila.
   * Online: o servidor cobra e devolve o saldo. Offline: débito local.
   */
  public async buy(partId: string): Promise<boolean> {
    const instance = await this.comprarInterno(partId);
    if (!instance) return false;
    this.gameState.toast(`${this.def(partId)!.name.toUpperCase()} NA MOCHILA`, '#3dff9e');
    return true;
  }

  /**
   * COMPRAR E INSTALAR (TUNNING P0.4): o fluxo de 2 cliques da oficina. A
   * peça é comprada e já entra no slot dela no carro indicado — se o slot
   * estiver ocupado, o servidor devolve a peça antiga para a mochila.
   */
  public async buyAndEquip(partId: string, carId: string): Promise<boolean> {
    if (!carId) {
      this.gameState.toast('ESCOLHA UM CARRO NA GARAGEM', '#ffd23f');
      return false;
    }
    const instance = await this.comprarInterno(partId);
    if (!instance) return false;
    return this.equip(instance.id, carId);
  }

  /** Envia a compra ao servidor e aplica o saldo e a instância retornados. */
  private async comprarInterno(partId: string): Promise<PartInstance | null> {
    const def = this.def(partId);
    if (!def) return null;

    if (this.auth.autenticado()) {
      try {
        const r = await firstValueFrom(this.api.buyPart(partId));
        this.gameState.cash.set(r.cash);
        this.gameState.banked.set(r.banked);
        const instance: PartInstance = { id: r.instanceId, partId: r.partId };
        this.inventory.update((lista) => [...lista, instance]);
        return instance;
      } catch (e: unknown) {
        this.gameState.toast(this.erroDaApi(e, 'FALHA NA COMPRA'), '#ff2b2b');
        return null;
      }
    }

    if (environment.production) {
      this.gameState.toast('ENTRE PARA COMPRAR PEÇAS', '#ffd23f');
      return null;
    }
    this.debitarLocal(def.price);
    const instance: PartInstance = { id: this.novoIdLocal(), partId };
    this.inventory.update((lista) => [...lista, instance]);
    return instance;
  }

  /**
   * Equipa a instância neste carro. Se o slot estiver ocupado, o ocupante
   * volta para a mochila; se a peça estiver em OUTRO carro, ela muda de carro.
   */
  public async equip(instanceId: string, carId: string): Promise<boolean> {
    const instance = this.instance(instanceId);
    const def = this.def(instance?.partId);
    if (!instance || !def || !carId) return false;

    if (this.auth.autenticado()) {
      try {
        const r = await firstValueFrom(this.api.equipPart(instanceId, carId));
        this.aplicarSlots(r.vehicleInstanceId, r.parts);
        this.gameState.toast(`${def.name.toUpperCase()} INSTALADO`, '#3dff9e');
        return true;
      } catch (e: unknown) {
        this.gameState.toast(this.erroDaApi(e, 'FALHA AO INSTALAR'), '#ff2b2b');
        return false;
      }
    }

    if (environment.production) return false;
    this.moverInstancia(instanceId, carId, def.slot);
    this.gameState.toast(`${def.name.toUpperCase()} INSTALADO`, '#3dff9e');
    return true;
  }

  /** Tira a peça do slot e devolve para a mochila. */
  public async unequip(carId: string, slot: PartSlot): Promise<boolean> {
    const atual = this.partInSlot(carId, slot);
    if (!atual) return false;
    return this.unequipInstance(atual.instance.id);
  }

  /**
   * Carro saiu da garagem: os slots dele somem, mas as instâncias continuam
   * na mochila (o servidor apaga só as linhas de `vehicle_parts`).
   */
  public dropCar(carId: string): void {
    this.equipped.update((mapa) => {
      if (!(carId in mapa)) return mapa;
      const proximo = { ...mapa };
      delete proximo[carId];
      return proximo;
    });
  }

  /** Tira a peça de ONDE ela estiver (usado pela bancada e pela mochila). */
  public async unequipInstance(instanceId: string): Promise<boolean> {
    const def = this.def(this.instance(instanceId)?.partId);
    const carId = this.equippedOn(instanceId);
    if (!def || !carId) return false;

    if (this.auth.autenticado()) {
      try {
        const r = await firstValueFrom(this.api.unequipPart(instanceId));
        this.aplicarSlots(r.vehicleInstanceId, r.parts);
        this.gameState.toast(`${def.name.toUpperCase()} NA MOCHILA`, '#ffd23f');
        return true;
      } catch (e: unknown) {
        this.gameState.toast(this.erroDaApi(e, 'FALHA AO REMOVER'), '#ff2b2b');
        return false;
      }
    }

    if (environment.production) return false;
    this.removerInstancia(instanceId);
    this.gameState.toast(`${def.name.toUpperCase()} NA MOCHILA`, '#ffd23f');
    return true;
  }

  // ── Mutação local (offline/dev e espelho do servidor) ──────────────────────

  private aplicarSlots(carId: string, slots: Record<string, string | null>): void {
    this.equipped.update((mapa) => {
      const proximo = { ...mapa };
      // A mesma instância não pode existir em dois carros: limpa onde ela estava.
      const alvo = new Set(Object.values(slots).filter((v): v is string => !!v));
      for (const [id, atuais] of Object.entries(proximo)) {
        if (id === carId) continue;
        const limpo = { ...atuais };
        let mudou = false;
        for (const slot of PART_SLOTS) {
          if (limpo[slot] && alvo.has(limpo[slot]!)) {
            limpo[slot] = null;
            mudou = true;
          }
        }
        if (mudou) proximo[id] = limpo;
      }
      const norm = emptyVehicleParts();
      for (const slot of PART_SLOTS) {
        const v = slots[slot];
        norm[slot] = typeof v === 'string' && v.length ? v : null;
      }
      proximo[carId] = norm;
      return proximo;
    });
  }

  private moverInstancia(instanceId: string, carId: string, slot: PartSlot): void {
    this.equipped.update((mapa) => {
      const proximo: Record<string, VehicleParts> = {};
      for (const [id, atuais] of Object.entries(mapa)) {
        const limpo = { ...atuais };
        for (const s of PART_SLOTS) if (limpo[s] === instanceId) limpo[s] = null;
        proximo[id] = limpo;
      }
      const alvo = proximo[carId] ?? emptyVehicleParts();
      proximo[carId] = { ...alvo, [slot]: instanceId };
      return proximo;
    });
  }

  private removerInstancia(instanceId: string): void {
    this.equipped.update((mapa) => {
      const proximo: Record<string, VehicleParts> = {};
      for (const [id, atuais] of Object.entries(mapa)) {
        const limpo = { ...atuais };
        for (const s of PART_SLOTS) if (limpo[s] === instanceId) limpo[s] = null;
        proximo[id] = limpo;
      }
      return proximo;
    });
  }

  private gratisEmDev(): boolean {
    return !environment.production && !this.auth.autenticado();
  }

  private debitarLocal(valor: number): void {
    if (this.gratisEmDev()) return;
    const cash = this.gameState.cash();
    if (cash >= valor) {
      this.gameState.cash.set(cash - valor);
      return;
    }
    this.gameState.cash.set(0);
    this.gameState.banked.set(Math.max(0, this.gameState.banked() - (valor - cash)));
  }

  private defFromServer(p: ApiPartSpec): PartDef {
    const meta = PART_META[p.id];
    const mods = this.modsFromApi(p);
    // Servidor manda slot/tier; o meta local é só fallback de peça desconhecida.
    const slot = (p.slot || meta?.slot) as PartSlot;
    const tier = (p.tier || meta?.tier) as PartTier;
    return {
      id: p.id,
      slot,
      tier,
      name: meta?.name ?? 'PEÇA SEM NOME',
      short: meta?.short ?? p.id.toUpperCase(),
      flavor: meta?.flavor ?? 'Peça do catálogo novo — o mecânico ainda não escreveu a ficha dela.',
      icon: meta?.icon ?? '🧩',
      mods,
      price: p.price_cents / 100,
    };
  }

  private modsFromApi(p: ApiPartSpec): PartMods {
    const m: PartMods = {};
    for (const [chave, valor] of Object.entries(p.mods ?? {})) {
      if (typeof valor === 'number' && this.ehAtributoDePeca(chave)) m[chave] = valor;
    }
    // Catálogo antigo pode vir sem `mods`: usa a ficha local pelo id.
    if (!Object.keys(m).length) return PART_BY_ID.get(p.id)?.mods ?? {};
    return m;
  }

  private ehAtributoDePeca(chave: string): chave is keyof PartMods {
    return chave === 'maxSpeed' || chave === 'accel' || chave === 'brake'
      || chave === 'grip' || chave === 'maxLateralG' || chave === 'driftGrip'
      || chave === 'hp' || chave === 'mass' || chave === 'offroad' || chave === 'steerMax'
      || chave === 'boostPower' || chave === 'boostDuration';
  }

  private novoIdLocal(): string {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return `local-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  }

  private erroDaApi(e: unknown, fallback: string): string {
    const msg = (e as { error?: { erro?: string } } | null)?.error?.erro;
    return typeof msg === 'string' && msg.length ? msg : fallback;
  }

  /**
   * Dev/offline: três peças de exemplo para a bancada não nascer vazia (e
   * para o programador ver o drag & drop sem esperar juntar $15 mil). Nunca
   * roda em produção.
   */
  private seedDevShowcase(): void {
    if (environment.production || this.inventory().length) return;
    const carId = 'dev-sedan-0';
    this.inventory.set([
      { id: 'dev-part-engine', partId: 'engine-cam' },
      { id: 'dev-part-turbo', partId: 'turbo-street' },
      { id: 'dev-part-brake', partId: 'brake-pad' },
      { id: 'dev-part-susp', partId: 'susp-coil' },
      { id: 'dev-part-tire', partId: 'sport' },
      { id: 'dev-part-nitro', partId: 'nitro-street' },
    ]);
    const slots = emptyVehicleParts();
    slots.engine = 'dev-part-engine';
    this.equipped.set({ [carId]: slots });
  }
}
