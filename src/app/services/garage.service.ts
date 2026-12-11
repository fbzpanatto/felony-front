import { Injectable, signal, computed, inject } from '@angular/core';
import { VehicleType } from '../models/types';
import { CONFIG } from '../models/constants';
import { GameStateService } from './game-state.service';
import { CatalogService } from './catalog.service';
import { PartsService } from './parts.service';
import { AuthService } from './auth.service';
import { PlayerApiService } from './api/player-api.service';
import { ApiBuildResponse, ApiGarage, ApiRunTickResponse, ApiStoredVehicle } from './api/api.types';
import type { StreetGarageReceipt } from './game/street-world-authority';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { CARDEX_CATALOG, type CardexEntry } from './garage/cardex-catalog';
import { applyPartMods } from '../models/part';
import {
  type CarSetup, type SetupTiers, desbloqueiosDoAvancado, envelopeDoSetup,
  modsDoSetup, normalizarSetup, setupPadrao,
} from '../models/car-setup';
import {
  aplicarPontosPf,
  mesclarBuilds,
  newStoredVehicle,
  storedVehicleFromApi,
  type SpecEditavel,
  type UpgradeLevels,
} from './garage/stored-vehicle';

export { CARDEX_CATALOG, type CardexEntry } from './garage/cardex-catalog';

function isVehicleType(type: string): type is VehicleType {
  return Object.hasOwn(CONFIG.VEHICLES, type);
}

export interface GarageSaveData {
  unlockedVehicles: VehicleType[];
  purchasedSlots: number;
  activeVehicleId: string | null;
  storedCars: import('../models/types').StoredVehicle[];
}

@Injectable({
  providedIn: 'root'
})
export class GarageService {
  private readonly gameState = inject(GameStateService);
  private readonly catalog = inject(CatalogService);
  private readonly parts = inject(PartsService);
  private readonly auth = inject(AuthService);
  private readonly api = inject(PlayerApiService);
  private readonly moneyFormatter = new Intl.NumberFormat('pt-BR');

  public readonly DEFAULT_STARTING_VEHICLE: VehicleType = 'sedan';
  public readonly DEFAULT_UNLOCKED_VEHICLES: VehicleType[] = ['sedan', 'hatch'];

  /** Catálogo do CarDex: servidor quando online, fallback local quando offline. */
  public get CATALOG(): CardexEntry[] {
    const remoto = this.catalog.cardexCatalog;
    if (!remoto) return CARDEX_CATALOG;
    return remoto.filter((e) => isVehicleType(e.vehicle_type)).map((e) => ({
      num: e.num,
      id: e.vehicle_type as VehicleType,
      name: e.name,
      category: e.category as CardexEntry['category'],
      livery: e.livery ?? undefined,
    }));
  }

  public unlockedVehicles = signal<VehicleType[]>([...this.DEFAULT_UNLOCKED_VEHICLES]);
  public purchasedSlots = signal<number>(0);

  public activeVehicleId = signal<string | null>(null);
  public storedCars = signal<import('../models/types').StoredVehicle[]>([]);
  /** Registro de km de fronteira já pagos, por tipo (os buracos são os km que faltam). */
  public frontierKms = signal<Record<string, number[]>>({});
  private ultimoProgressStatus = 'ativo';

  public isCardexOpen = signal<boolean>(false);
  public isGarageAppOpen = signal<boolean>(false);
  public isGarageManagerModalOpen = signal<boolean>(false);

  public maxSlots = computed<number>(() => {
    const base = this.catalog.rules?.garage.baseSlots ?? 4;
    return base + this.purchasedSlots();
  });

  public garageOccupancy = computed(() => ({
    used: this.storedCars().length,
    max: this.maxSlots()
  }));

  public cardexProgress = computed(() => ({
    registered: this.unlockedVehicles().length,
    total: this.CATALOG.length
  }));

  public isGarageFull = computed(() => this.garageOccupancy().used >= this.garageOccupancy().max);

  /**
   * Maior fronteira (km) alcançada com QUALQUER carro — a régua do gate de
   * carreira das peças T3/T4 (TUNNING P0.5). O servidor cobra na compra; aqui
   * é só para a oficina mostrar o cadeado antes do clique.
   */
  public fronteiraMaxKm = computed(() =>
    this.storedCars().reduce((max, c) => Math.max(max, c.upgrades?.maxDistanceIndex ?? 0), 0),
  );

  constructor() {
    this.loadState();
  }

  public openCardex(): void { this.isCardexOpen.set(true); }
  public closeCardex(): void { this.isCardexOpen.set(false); }

  public openGarageApp(carId?: string): void {
    if (carId) this.pendingFocusCarId.set(carId);
    this.isGarageAppOpen.set(true);
  }
  public closeGarageApp(): void { this.isGarageAppOpen.set(false); }

  /** Carro pedido na abertura da garagem (chip de build do menu); o garage-app consome e limpa. */
  public pendingFocusCarId = signal<string | null>(null);

  /**
   * HIDRATAÇÃO vinda do servidor (`GET /player/state`). Substitui o estado
   * local pelo progresso persistido — chamada no boot (se há sessão) e após
   * login/register.
   */
  public hidratar(g: ApiGarage): void {
    const vehicles = g.vehicles.filter((v) => isVehicleType(v.type));
    this.purchasedSlots.set(g.slots.purchased);
    this.activeVehicleId.set(vehicles.some((v) => v.id === g.activeVehicleId) ? g.activeVehicleId : null);
    this.storedCars.set(vehicles.map((v) => this.paraStoredLocal(v)));
    this.unlockedVehicles.set(g.cardex.filter(isVehicleType));
    this.frontierKms.set(Object.fromEntries(Object.entries(g.frontierKms ?? {}).filter(([type]) => isVehicleType(type))));
    // Peças: mochila + slots por carro (o pneu é uma peça como as outras). Vem ANTES de qualquer leitura de spec
    // para o primeiro `getModifiedVehicleSpec` já enxergar o que está instalado.
    this.parts.hidratar({ ...g, vehicles });
    this.applyDevModeOverrides();
  }

  private paraStoredLocal(v: ApiStoredVehicle): import('../models/types').StoredVehicle {
    return storedVehicleFromApi(v);
  }

  public getSlotPrice(): number {
    return this.catalog.rules?.prices.garageSlots[0] ?? 5000;
  }

  public canBuySlot(): boolean {
    const totalMoney = this.gameState.cash() + this.gameState.banked();
    return totalMoney >= this.getSlotPrice();
  }

  /**
   * Compra de vaga: ONLINE = o servidor debita e devolve o saldo resultante
   * (o cliente nunca calcula dinheiro). OFFLINE = comportamento local legado.
   */
  public async buyGarageSlot(): Promise<boolean> {
    if (this.auth.autenticado()) {
      try {
        const r = await this.api.buySlot().toPromise();
        this.purchasedSlots.set(r!.purchasedSlots);
        this.gameState.cash.set(r!.cash);
        this.gameState.banked.set(r!.banked);
        this.gameState.toast('NOVA VAGA DE GARAGEM ADQUIRIDA!', '#3dff9e');
        return true;
      } catch (e: any) {
        this.gameState.toast(e?.error?.erro ?? 'FALHA AO COMPRAR VAGA', '#ff2b2b');
        return false;
      }
    }

    if (environment.production) {
      this.gameState.toast('ENTRE PARA COMPRAR UMA VAGA', '#ffd23f');
      return false;
    }
    if (!this.canBuySlot()) {
      this.gameState.toast(`DINHEIRO INSUFICIENTE ($${this.moneyFormatter.format(this.getSlotPrice())})`, '#ff2b2b');
      return false;
    }
    // Offline/dev: débito local (sem persistência).
    let remaining = this.getSlotPrice();
    const currentCash = this.gameState.cash();
    if (currentCash >= remaining) {
      this.gameState.cash.set(currentCash - remaining);
    } else {
      this.gameState.cash.set(0);
      remaining -= currentCash;
      this.gameState.banked.set(Math.max(0, this.gameState.banked() - remaining));
    }
    this.purchasedSlots.update(v => v + 1);
    this.gameState.toast('NOVA VAGA DE GARAGEM ADQUIRIDA!', '#3dff9e');
    return true;
  }

  public isUnlocked(type: VehicleType): boolean {
    return this.unlockedVehicles().includes(type);
  }

  /** Desbloqueio local imediato; online, o CarDex é selado pelo servidor no storeVehicle. */
  public unlockVehicle(type: VehicleType): boolean {
    if (this.isUnlocked(type)) return true;
    this.unlockedVehicles.update(list => [...list, type]);
    this.gameState.toast(`VEÍCULO REGISTRADO NO ÁLBUM: ${type.toUpperCase()}`, '#3dff9e');
    return true;
  }

  public getStoredCar(id: string): import('../models/types').StoredVehicle | undefined {
    return this.storedCars().find(c => c.id === id);
  }

  // Fallback for game-loop.service.ts
  public activeVehicle(): VehicleType {
    const id = this.activeVehicleId();
    if (!id) return this.DEFAULT_STARTING_VEHICLE;
    const car = this.getStoredCar(id);
    return car ? car.type : this.DEFAULT_STARTING_VEHICLE;
  }

  /**
   * Ativa um veículo da garagem. Local imediato (gameplay não pode esperar a
   * rede); online, a escolha é persistida em segundo plano.
   */
  public setActiveVehicle(typeOrId: string): boolean {
    const car = this.getStoredCar(typeOrId);
    if (car) {
      this.activeVehicleId.set(typeOrId);
      // A ficha efetiva é por instância: quem dirige já busca `getModifiedVehicleSpec`
      // e o pneu entra na pilha de peças desse carro.
      if (this.auth.autenticado()) {
        this.api.activateVehicle(typeOrId).subscribe({ error: () => undefined });
      }
      return true;
    }
    return false;
  }

  /**
   * Guarda o veículo atual na garagem. ONLINE: o ID é gerado pelo SERVIDOR
   * (o uuid local do passado era forjável) e o CarDex é selado na mesma
   * transação. Retorna null se a garagem estiver cheia ou a API falhar.
   */
  public async saveInstance(type: VehicleType, replaceVehicleId?: string, receipt: StreetGarageReceipt | null = null): Promise<string | null> {
    if (replaceVehicleId ? !this.getStoredCar(replaceVehicleId) : this.isGarageFull()) return null;

    if (this.auth.autenticado()) {
      try {
        if (!receipt) {
          this.gameState.toast('O SERVIDOR AINDA NÃO CONFIRMOU ESTE VEÍCULO', '#ff8a3d');
          return null;
        }
        const r = await this.api.storeVehicle(receipt, replaceVehicleId).toPromise();
        const novo = this.paraStoredLocal(r!.vehicle);
        if (replaceVehicleId) this.removeStoredCar(replaceVehicleId);
        this.storedCars.update(list => [...list, novo]);
        if (!this.isUnlocked(novo.type)) {
          this.unlockedVehicles.update(list => [...list, novo.type]);
          this.gameState.toast(`VEÍCULO REGISTRADO NO ÁLBUM: ${novo.type.toUpperCase()}`, '#3dff9e');
        }
        this.gameState.toast('VEÍCULO GUARDADO NA GARAGEM!', '#3dff9e');
        for (const reward of r!.rewards ?? []) {
          const amount = this.moneyFormatter.format(reward.amount);
          this.gameState.toast(reward.kind === 'cardex_complete' ? `COLEÇÃO DE VEÍCULOS COMPLETA! +$${amount} NO COFRE` : `VEÍCULO REGISTRADO! +$${amount} NO COFRE`, '#ebd723');
        }
        if (r!.cash !== undefined && r!.banked !== undefined) {
          this.gameState.cash.set(r!.cash);
          this.gameState.banked.set(r!.banked);
        }
        this.setActiveVehicle(novo.id);
        return novo.id;
      } catch (e: any) {
        this.gameState.toast(e?.error?.erro ?? 'FALHA AO GUARDAR VEÍCULO', '#ff2b2b');
        return null;
      }
    }

    if (environment.production) {
      this.gameState.toast('ENTRE PARA GUARDAR O VEÍCULO', '#ffd23f');
      return null;
    }
    if (replaceVehicleId) this.removeStoredCar(replaceVehicleId);
    this.unlockVehicle(type);
    const generatedId = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);

    const newCar: import('../models/types').StoredVehicle = {
      id: generatedId,
      type: type,
      upgrades: {
        maxDistanceIndex: 0,
        frontierPoints: 0,
        totalEarnedPF: 0,
        upgrades: { maxSpeed: 0, accel: 0, brake: 0, grip: 0, maxLateralG: 0, hp: 0, mass: 0 }
      }
    };

    this.storedCars.update(list => [...list, newCar]);
    this.setActiveVehicle(newCar.id);
    this.gameState.toast('VEÍCULO GUARDADO NA GARAGEM!', '#3dff9e');
    return newCar.id;
  }

  private removeStoredCar(id: string): void {
    this.storedCars.update(list => list.filter(c => c.id !== id));
    // As peças do carro descartado NÃO são descartadas: voltam para a mochila.
    this.parts.dropCar(id);
    if (this.activeVehicleId() === id) {
      this.activeVehicleId.set(null);
    }
  }

  private patchStoredCar(id: string, patch: (c: import('../models/types').StoredVehicle) => import('../models/types').StoredVehicle): void {
    this.storedCars.update(list => list.map(c => (c.id === id ? patch(c) : c)));
  }

  // Keep type signature for backwards compatibility in GameLoop temporarily
  public progression() {
    return this.storedCars().reduce((acc, car) => {
      acc[car.type] = car.upgrades;
      return acc;
    }, {} as Record<VehicleType, import('../models/types').VehicleProgression>);
  }

  /**
   * PF ganhos por distância. FASE 1: apenas local (a concessão validada pelo
   * servidor é o coração da Fase 2 — runs & anti-cheat). Não persiste ainda.
   */
  public updateDistanceIndex(instanceId: string, newIndex: number): boolean {
    if (!instanceId) return false;
    const car = this.getStoredCar(instanceId);
    if (!car) return false;
    const id = instanceId;

    const prog = car.upgrades;
    if (newIndex > prog.maxDistanceIndex) {
      const earned = newIndex - Math.max(prog.maxDistanceIndex, 0);
      const maxPf = this.catalog.rules?.garage.maxPfPerVehicle ?? 100;
      const spaceLeft = maxPf - prog.totalEarnedPF;
      const actualEarned = Math.min(earned, spaceLeft);

      if (actualEarned <= 0) return false;

      const newTotal = prog.totalEarnedPF + actualEarned;
      const newPF = prog.frontierPoints + actualEarned;

      this.patchStoredCar(id, c => ({ ...c, upgrades: { ...prog, maxDistanceIndex: newIndex, frontierPoints: newPF, totalEarnedPF: newTotal } }));
      return true;
    }
    return false;
  }

  /**
   * FASE 2 — ONLINE: o servidor creditou PF por distância via telemetria da
   * run (updateDistanceIndex local só roda offline). Aqui refletimos o valor
   * oficial na instância. `maxDistanceIndex` nunca anda para trás: o distKm
   * do tick é a distância ATUAL do home, que pode ser menor que o máximo.
   */
  public aplicarPfServidor(instanceId: string, frontierPoints: number, distKm: number, pfEarned: number, newKms: number[] = []): void {
    this.patchStoredCar(instanceId, c => {
      const prog = c.upgrades;
      return {
        ...c,
        upgrades: {
          ...prog,
          maxDistanceIndex: Math.max(prog.maxDistanceIndex, distKm),
          frontierPoints,
          totalEarnedPF: prog.totalEarnedPF + pfEarned,
        },
      };
    });
    const car = this.getStoredCar(instanceId);
    if (car && newKms.length > 0) {
      this.frontierKms.update((m) => ({ ...m, [car.type]: [...new Set([...(m[car.type] ?? []), ...newKms])].sort((a, b) => a - b) }));
    }
  }

  /** Aviso só na TRANSIÇÃO para um estado sem PF; repetir a cada tick seria ruído. */
  public avisoDeProgresso(status: ApiRunTickResponse['progressStatus'], dirigindo: boolean, tipo: string | null = null): string | null {
    const anterior = this.ultimoProgressStatus;
    this.ultimoProgressStatus = dirigindo ? `${status}:${tipo}` : 'ativo';
    if (`${status}:${tipo}` === anterior || !dirigindo) return null;
    if (status === 'sem_registro') {
      const nome = tipo ? this.CATALOG.find((e) => e.id === tipo)?.name ?? tipo : null;
      return nome ? `REGISTRE UM ${nome.toUpperCase()} PARA GANHAR PF DESSE TIPO` : 'CARRO SEM REGISTRO NA GARAGEM: ESTA RUN NÃO GERA PF';
    }
    if (status === 'teto_atingido') return 'TETO DE PF DESTE CARRO ATINGIDO';
    return null;
  }

  // ── Builds: o mesmo orçamento de PF distribuído de jeitos diferentes ─────────

  public get conquestReward(): number {
    return this.catalog.rules?.cardex?.conquestReward ?? 1000;
  }

  public get completionReward(): number {
    return this.catalog.rules?.cardex?.completionReward ?? 25000;
  }

  public get maxPfPerVehicle(): number {
    return this.catalog.rules?.garage.maxPfPerVehicle ?? 100;
  }

  public get remapCostPerPoint(): number {
    return (this.catalog.rules?.garage.remapCostPerPointCents ?? 100000) / 100;
  }

  public get maxBuildsPerType(): number {
    return this.catalog.rules?.garage.maxBuildsPerType ?? 4;
  }

  /** Preço da PRÓXIMA build do carro (as 2 primeiras são grátis); null = no limite. */
  public custoNovaBuild(car: import('../models/types').StoredVehicle): number | null {
    const slot = (car.builds?.length ?? 1) + 1;
    if (slot > this.maxBuildsPerType) return null;
    return slot <= 2 ? 0 : (this.catalog.rules?.garage.extraBuildPriceCents ?? 5000000) / 100;
  }

  public criarBuild(carId: string): Promise<boolean> {
    return this.chamarBuild(carId, () => this.api.createBuild(carId), 'NOVA BUILD CRIADA!');
  }

  public ativarBuild(carId: string, slot: number): Promise<boolean> {
    return this.chamarBuild(carId, () => this.api.activateBuild(carId, slot), `BUILD ${slot} ATIVA`);
  }

  public remapBuild(carId: string, slot: number, stats: UpgradeLevels): Promise<boolean> {
    return this.chamarBuild(carId, () => this.api.setBuild(carId, slot, stats), 'REMAP CONCLUÍDO!');
  }

  private async chamarBuild(carId: string, chamada: () => Observable<ApiBuildResponse>, ok: string): Promise<boolean> {
    if (!this.auth.autenticado()) {
      this.gameState.toast('BUILDS EXIGEM LOGIN', '#ff2b2b');
      return false;
    }
    try {
      const r = await chamada().toPromise();
      this.patchStoredCar(carId, () => this.paraStoredLocal(r!.vehicle));
      if (r!.cash !== undefined && r!.banked !== undefined) {
        this.gameState.cash.set(r!.cash);
        this.gameState.banked.set(r!.banked);
      }
      this.gameState.toast(ok, '#3dff9e');
      return true;
    } catch (e: any) {
      this.gameState.toast(e?.error?.erro ?? 'FALHA NA BUILD', '#ff2b2b');
      return false;
    }
  }

  /**
   * Upgrade de stat com PF. ONLINE: o servidor valida custo/teto/posse e
   * devolve o veículo atualizado (inclui o effectiveSpec recalculado).
   */
  public async upgradeStat(id: string, stat: keyof import('../models/types').VehicleProgression['upgrades']): Promise<boolean> {
    const car = this.getStoredCar(id);
    if (!car) return false;

    const prog = car.upgrades;
    if (prog.frontierPoints < 1) {
      this.gameState.toast('PONTOS DE FRONTEIRA INSUFICIENTES', '#ff2b2b');
      return false;
    }

    if (this.auth.autenticado()) {
      try {
        const r = await this.api.upgradeStat(id, stat).toPromise();
        const atualizado = this.paraStoredLocal(r!.vehicle);
        this.patchStoredCar(id, (c) => mesclarBuilds(atualizado, c));
        return true;
      } catch (e: any) {
        this.gameState.toast(e?.error?.erro ?? 'FALHA NO UPGRADE', '#ff2b2b');
        return false;
      }
    }

    // Offline/dev: aplica localmente (não persistido).
    this.patchStoredCar(id, c => ({
      ...c,
      upgrades: {
        ...prog,
        frontierPoints: prog.frontierPoints - 1,
        upgrades: { ...prog.upgrades, [stat]: prog.upgrades[stat] + 1 }
      }
    }));
    return true;
  }

  /**
   * Spec efetivo (base × upgrades). Espelho LOCAL da fórmula do servidor
   * (`catalog.service.specEfetivo` no backend) — usado pela física a cada
   * frame. A AUTORIDADE é o servidor: os níveis de upgrade só mudam via API.
   */
  public getModifiedVehicleSpec(typeOrId: string): import('../models/types').VehicleSpec | null {
    if (!typeOrId) return null;

    let car = this.getStoredCar(typeOrId);
    let type = typeOrId as VehicleType;

    if (!car) {
      const activeId = this.activeVehicleId();
      if (activeId) {
        const activeCar = this.getStoredCar(activeId);
        if (activeCar && activeCar.type === typeOrId) {
          car = activeCar;
        }
      }
    } else {
      type = car.type;
    }

    const baseSpec = this.catalog.specDe(type);
    if (!baseSpec) return null;

    const customSpec = { ...baseSpec };

    if (car && car.upgrades?.upgrades) {
      this.aplicarMultiplicadores(customSpec, car.upgrades.upgrades);
    }
    this.aplicarPecasEAcerto(customSpec, car?.id ?? null);

    return customSpec;
  }

  /**
   * Spec HIPOTÉTICO com +1 nível em `stat` — a UI usa para mostrar o que o
   * próximo PF compra ("2.03s → 1.95s") ANTES do jogador gastar. Somente
   * leitura: nada é persistido nem enviado ao servidor.
   */
  public getPreviewSpec(
    instanceId: string,
    stat: keyof import('../models/types').VehicleProgression['upgrades'],
    niveis?: UpgradeLevels,
  ): import('../models/types').VehicleSpec | null {
    const car = this.getStoredCar(instanceId);
    if (!car) return null;
    const ups = niveis ?? { ...car.upgrades.upgrades, [stat]: car.upgrades.upgrades[stat] + 1 };
    const baseSpec = this.catalog.specDe(car.type);
    if (!baseSpec) return null;
    const spec: SpecEditavel = { ...baseSpec };
    this.aplicarMultiplicadores(spec, ups);
    this.aplicarPecasEAcerto(spec, car.id);
    return spec;
  }

  // ── Acerto do carro (setup) — sliders de 5 paradas, TUNNING P0.6 ──────────

  /** Acerto atual do carro. Ausente/corrompido = centro de fábrica (seguro). */
  public setupDo(carId: string | null): CarSetup {
    if (!carId) return setupPadrao();
    return normalizarSetup(this.getStoredCar(carId)?.setup);
  }

  /**
   * Salva o acerto do carro. GRÁTIS e local primeiro — a física responde no
   * mesmo frame (o slider não pode esperar a rede). Online, o servidor valida
   * a faixa e devolve o veículo oficial; se a chamada falhar, o local fica e
   * o próximo boot reconcilia (acerto é barato, nunca é dinheiro perdido).
   */
  public salvarSetup(carId: string, setup: CarSetup): void {
    if (!this.getStoredCar(carId)) return;
    const normalizado = normalizarSetup(setup);
    this.patchStoredCar(carId, (c) => ({ ...c, setup: normalizado }));
    if (this.auth.autenticado()) {
      this.api.updateVehicleSetup(carId, normalizado).subscribe({
        next: (r) => this.patchStoredCar(carId, (c) => mesclarBuilds(this.paraStoredLocal(r.vehicle), c)),
        error: () => undefined,
      });
    }
  }

  public salvarPintura(carId: string, paint: number): void {
    if (!this.getStoredCar(carId)) return;
    this.patchStoredCar(carId, (c) => ({ ...c, paint }));
    if (this.auth.autenticado()) this.api.updateVehiclePaint(carId, paint).subscribe({ error: () => undefined });
  }

  /**
   * Tiers instalados nos slots que ABREM o acerto (TUNNING §5.4.4): câmbio,
   * pneu e suspensão ampliam os cliques do modo simples (envelope); freio
   * entra na Fase 2 pelo balanço de frenagem do drawer avançado. 0 = slot
   * vazio (cada clique vale o básico e nenhum campo avançado abre).
   */
  public tiersDePecas(carId: string | null): SetupTiers {
    return {
      gearbox: this.parts.partInSlot(carId, 'gearbox')?.def.tier ?? 0,
      tire: this.parts.partInSlot(carId, 'tire')?.def.tier ?? 0,
      suspension: this.parts.partInSlot(carId, 'suspension')?.def.tier ?? 0,
      brake: this.parts.partInSlot(carId, 'brake')?.def.tier ?? 0,
    };
  }

  /**
   * Spec SEM peças nem acerto (base × PF) — o "ANTES" do painel dyno: é contra
   * este número que o jogador vê o que o dinheiro comprou (TUNNING P1.2).
   */
  public specSemPecas(carId: string): import('../models/types').VehicleSpec | null {
    const car = this.getStoredCar(carId);
    if (!car) return null;
    const baseSpec = this.catalog.specDe(car.type);
    if (!baseSpec) return null;
    const spec: SpecEditavel = { ...baseSpec };
    if (car.upgrades?.upgrades) {
      this.aplicarMultiplicadores(spec, car.upgrades.upgrades);
    }
    return spec;
  }

  /**
   * Soma os percentuais de peças e acerto antes de aplicar, como no servidor.
   */
  private aplicarPecasEAcerto(spec: SpecEditavel, carId: string | null): void {
    if (!carId) return;
    const setup = this.setupDo(carId);
    const tiers = this.tiersDePecas(carId);
    // O desbloqueio poda o avançado na APLICAÇÃO (Fase 2): campo cuja peça
    // saiu do carro não gera efeito — e volta sozinho se a peça retornar.
    const acerto = modsDoSetup(setup, envelopeDoSetup(tiers), desbloqueiosDoAvancado(tiers));
    const tireGrip = this.parts.partInSlot(carId, 'tire')?.def.mods.grip ?? 0;
    applyPartMods(spec, [...this.parts.modsFor(carId), acerto], tireGrip);
  }

  /** Aplica os pontos de PF ao spec base (curva espelhada do servidor). */
  private aplicarMultiplicadores(
    spec: SpecEditavel,
    ups: import('../models/types').VehicleProgression['upgrades'],
  ): void {
    aplicarPontosPf(spec, ups);
  }

  // Gets a baseline spec without upgrades for Cardex
  public getBaseVehicleSpec(type: VehicleType): import('../models/types').VehicleSpec {
    return { ...this.catalog.specDe(type) };
  }

  private setupInitialCars() {
    if (this.storedCars().length === 0) {
      // Offline apenas: ids locais. Online, o servidor já criou as duas
      // instâncias no registro (regra: conta nova = sedan + hatch, sedan ativo).
      const novoCarro = (type: VehicleType, localId: string) => newStoredVehicle(
        (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : localId,
        type,
      );
      const sedan = novoCarro('sedan', 'local-sedan');
      const hatch = novoCarro('hatch', 'local-hatch');
      this.storedCars.set([sedan, hatch]);
      this.activeVehicleId.set(sedan.id);
    }
  }

  private loadState(): void {
    // Estado inicial honesto, igual em dev e produção: 4 vagas (baseSlots),
    // 2 ocupadas pelos carros iniciais. Nada de desbloqueios/dinheiro de
    // teste — para testar com recursos, use uma conta real (vem do backend).
    this.unlockedVehicles.set([...this.DEFAULT_UNLOCKED_VEHICLES]);
    this.purchasedSlots.set(0);
    this.storedCars.set([]);
    this.activeVehicleId.set(null);
    this.setupInitialCars();
    this.applyDevModeOverrides();
  }

  private applyDevModeOverrides(): void {
    // Só OFFLINE. Com sessão, o estado é o do servidor — e os ids `dev-*` não
    // passam nas validações de UUID (equipar peça daria 400 no backend).
    if (!environment.production && !this.auth.autenticado()) {
      const allTypes = Object.keys(CONFIG.VEHICLES) as VehicleType[];
      const testStored = allTypes.map((type, idx) =>
        newStoredVehicle(`dev-${type}-${idx}`, type, 100));
      this.storedCars.set(testStored);
      this.unlockedVehicles.set(allTypes);
      this.purchasedSlots.set(allTypes.length);
    }
  }
}
