import { supportsBodyKits } from '../../models/body-kit';
import { BodyKitPanelComponent } from '../workshop/body-kit-panel.component';
import { WeightPreviewComponent } from '../weight-preview/weight-preview.component';
import { ChangeDetectionStrategy, Component, inject, signal, computed, HostListener, effect, untracked, ElementRef, afterNextRender, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PartsBenchComponent } from '../parts-bench/parts-bench.component';
import { GarageService } from '../../services/garage.service';
import { CarIconService } from '../../services/car-icon.service';
import { GameStateService } from '../../services/game-state.service';
import { GameLoopService } from '../../services/game-loop.service';
import type { StoredVehicle } from '../../models/types';
import { computeTrueStats } from '../../services/garage/dyno';
import type { UpgradeLevels } from '../../services/garage/stored-vehicle';

const ATTRIBUTES = [
  { key: 'maxSpeed', label: 'Velocidade final', text: 'speedText' },
  { key: 'accel', label: '0 a 100 km/h', text: 'accelText' },
  { key: 'brake', label: 'Freios', text: 'brakeText' },
  { key: 'controle', label: 'Controle', text: 'controleText' },
  { key: 'hp', label: 'Lataria', text: 'hpText' },
  { key: 'mass', label: 'Alívio de peso', text: 'weightText' },
] as const;

@Component({
  selector: 'app-garage-app',
  standalone: true,
  imports: [BodyKitPanelComponent, WeightPreviewComponent, CommonModule, PartsBenchComponent],
  templateUrl: './garage-app.component.html',
  styleUrl: './garage-app.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class GarageAppComponent {
  readonly supportsBodyKits = supportsBodyKits;
  public readonly garage = inject(GarageService);
  public readonly carIcon = inject(CarIconService);
  public readonly gameState = inject(GameStateService);
  public readonly gameLoop = inject(GameLoopService);

  // O veículo armazenado que está atualmente selecionado no modal
  selectedStoredCarId = signal<string | null>(null);

  readonly aba = signal<'overview' | 'body' | 'parts' | 'setup' | 'dyno' | 'upgrades'>('overview');
  readonly attributes = ATTRIBUTES;
  readonly closeButton = viewChild.required<ElementRef<HTMLButtonElement>>('closeButton');
  readonly scroll = viewChild<ElementRef<HTMLDivElement>>('scroll');
  readonly slotPriceLabel = computed(() => '$' + this.moeda.format(this.garage.getSlotPrice()));

  constructor() {
    afterNextRender(() => this.closeButton().nativeElement.focus());
    // Chip de build do menu: abre a garagem já com ESTE carro selecionado.
    effect(() => {
      const id = this.garage.pendingFocusCarId();
      if (!id) return;
      untracked(() => {
        this.garage.pendingFocusCarId.set(null);
        if (this.garage.getStoredCar(id)) this.selectCar(id);
      });
    }, { allowSignalWrites: true });
  }

  // Computado que retorna o veículo armazenado
  selectedStoredCar = computed(() => {
    const cars = this.garage.storedCars();
    return cars.find(car => car.id === this.selectedStoredCarId())
      ?? cars.find(car => car.id === this.garage.activeVehicleId())
      ?? cars[0] ?? null;
  });

  // O catálogo correspondente ao carro selecionado (para pegar nome etc)
  selectedCatalogEntry = computed(() => {
    const car = this.selectedStoredCar();
    if (!car) return null;
    return this.garage.CATALOG.find(c => c.id === car.type) || null;
  });

  // ── Builds e remap: o mesmo orçamento de PF, distribuído de jeitos diferentes ──

  private readonly moeda = new Intl.NumberFormat('pt-BR');

  buildSlots = computed(() => this.selectedStoredCar()?.builds?.map((b) => b.slot) ?? [1]);

  buildAtiva = computed(() => this.selectedStoredCar()?.activeBuildSlot ?? 1);

  /** Rascunho do remap (null = fora do modo remap). Só é salvo ao confirmar. */
  remap = signal<UpgradeLevels | null>(null);

  remapLivres = computed(() => {
    const car = this.selectedStoredCar();
    const draft = this.remap();
    if (!car || !draft) return 0;
    return car.upgrades.totalEarnedPF - Object.values(draft).reduce((a, b) => a + b, 0);
  });

  rotuloNovaBuild(car: StoredVehicle): string | null {
    const custo = this.garage.custoNovaBuild(car);
    if (custo === null) return null;
    return custo === 0 ? '+ Build grátis' : `+ Build $${this.moeda.format(custo)}`;
  }

  nivelDe(niveis: UpgradeLevels, stat: keyof UpgradeLevels): number {
    return niveis[stat];
  }

  iniciarRemap(): void {
    const car = this.selectedStoredCar();
    if (car) this.remap.set({ ...car.upgrades.upgrades });
  }

  ajustarRemap(stat: keyof UpgradeLevels, delta: number): void {
    const draft = this.remap();
    if (!draft) return;
    if (delta > 0 && this.remapLivres() < delta) return;
    if (draft[stat] + delta < 0) return;
    this.remap.set({ ...draft, [stat]: draft[stat] + delta });
  }

  async confirmarRemap(): Promise<void> {
    const car = this.selectedStoredCar();
    const draft = this.remap();
    if (!car || !draft) return;
    if (await this.garage.remapBuild(car.id, this.buildAtiva(), draft)) this.remap.set(null);
  }

  async ativarBuild(slot: number): Promise<void> {
    const car = this.selectedStoredCar();
    if (car && slot !== this.buildAtiva()) await this.garage.ativarBuild(car.id, slot);
  }

  async novaBuild(): Promise<void> {
    const car = this.selectedStoredCar();
    if (car) await this.garage.criarBuild(car.id);
  }

  isActiveVehicle = computed(() => {
    const car = this.selectedStoredCar();
    if (!car) return false;
    return this.garage.activeVehicleId() === car.id;
  });

  // Rótulo + chave de texto de cada atributo upgradável (ordem do template).
  private readonly STAT_UI = {
    maxSpeed:    { label: 'VEL. MÁXIMA',      key: 'speedText' },
    accel:       { label: 'ACELERAÇÃO 0-100 KM/H', key: 'accelText' },
    brake:       { label: 'FREIO',            key: 'brakeText' },
    grip:        { label: 'PEGADA DO PNEU',        key: 'gripText' },
    maxLateralG: { label: 'CAPACIDADE NA CURVA',  key: 'lateralGText' },
    hp:          { label: 'LATARIA (PV)',     key: 'hpText' },
    mass:        { label: 'ALÍVIO DE PESO',       key: 'weightText' },
  } as const;

  /**
   * CONTROLE é PEGADA DO PNEU + CAPACIDADE NA CURVA numa única habilidade pro
   * jogador (a diferença entre as duas é sutil demais pra virar escolha).
   * Cada clique custa 1 PF e sobe o MENOR dos dois (`grip` ou `maxLateralG`) — o servidor
   * só entende stat por stat, então CONTROLE nunca entra no STAT_UI genérico.
   */

  // Feedback do último upgrade ("ACELERAÇÃO 0-100: 4.10s → 3.94s"), exibido
  // num banner DENTRO do modal — o toast da HUD não existe no menu inicial.
  deltaMsg = signal<string | null>(null);
  private deltaTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * Upgrade de stat com PF + FEEDBACK VISÍVEL: depois da confirmação do
   * servidor, mostra "ANTES → DEPOIS". Sem isso, melhorias menores que a
   * precisão do número pareciam "não fazer nada" (sensação de bug).
   */
  async upgradeStat(stat: keyof import('../../models/types').VehicleProgression['upgrades']): Promise<void> {
    const car = this.selectedStoredCar();
    if (!car) return;
    const ui = this.STAT_UI[stat];
    const nivelAntes = car.upgrades.upgrades[stat];
    const specAntes = this.garage.getModifiedVehicleSpec(car.id);
    const antes = specAntes ? this.textosDoSpec(specAntes)[ui.key] : null;

    // upgradeStat é async: online, o servidor valida custo/teto e devolve
    // o veículo atualizado (inclui o effectiveSpec recalculado).
    const ok = await this.garage.upgradeStat(car.id, stat);
    if (!ok) return;

    const specDepois = this.garage.getModifiedVehicleSpec(car.id);
    const depois = specDepois ? this.textosDoSpec(specDepois)[ui.key] : null;
    const msg = antes && depois && antes !== depois
      ? `${ui.label}: ${antes} → ${depois}`
      : `${ui.label} MELHOROU! (nível ${nivelAntes + 1})`;

    this.deltaMsg.set(msg);
    if (this.deltaTimer) clearTimeout(this.deltaTimer);
    this.deltaTimer = setTimeout(() => {
      if (this.deltaMsg() === msg) this.deltaMsg.set(null);
    }, 5000);
  }

  /** Texto do valor no PRÓXIMO nível; no remap, o valor com o rascunho (null se não muda). */
  previewTexto(stat: keyof typeof this.STAT_UI): string | null {
    const car = this.selectedStoredCar();
    if (!car) return null;
    const draft = this.remap();
    const spec = this.garage.getPreviewSpec(car.id, stat, draft ?? undefined);
    if (!spec) return null;
    const texto = this.textosDoSpec(spec)[this.STAT_UI[stat].key];
    if (!draft) return texto;
    const atual = this.garage.getModifiedVehicleSpec(car.id);
    return atual && this.textosDoSpec(atual)[this.STAT_UI[stat].key] === texto ? null : texto;
  }

  /** Nível do CONTROLE: os PF gastos nele (soma dos dois stats). */
  nivelControle(niveis: UpgradeLevels): number {
    return niveis.grip + niveis.maxLateralG;
  }

  /** Stat que o próximo ponto de CONTROLE sobe (o menor) ou que o próximo − tira (o maior). */
  private statDoControle(niveis: UpgradeLevels, delta: 1 | -1): 'grip' | 'maxLateralG' {
    if (delta > 0) return niveis.grip <= niveis.maxLateralG ? 'grip' : 'maxLateralG';
    return niveis.grip > niveis.maxLateralG ? 'grip' : 'maxLateralG';
  }

  /** CONTROLE: 1 clique = 1 PF, sobe o menor entre grip e maxLateralG. */
  async upgradeControle(): Promise<void> {
    const car = this.selectedStoredCar();
    if (!car || car.upgrades.frontierPoints < 1) return;
    const specAntes = this.garage.getModifiedVehicleSpec(car.id);
    const antes = specAntes ? this.textosDoSpec(specAntes).controleText : null;

    const ok = await this.garage.upgradeStat(car.id, this.statDoControle(car.upgrades.upgrades, 1));
    if (!ok) return;

    const specDepois = this.garage.getModifiedVehicleSpec(car.id);
    const depois = specDepois ? this.textosDoSpec(specDepois).controleText : null;
    const msg = antes && depois && antes !== depois
      ? `CONTROLE: ${antes} → ${depois}`
      : 'CONTROLE MELHOROU!';

    this.deltaMsg.set(msg);
    if (this.deltaTimer) clearTimeout(this.deltaTimer);
    this.deltaTimer = setTimeout(() => {
      if (this.deltaMsg() === msg) this.deltaMsg.set(null);
    }, 5000);
  }

  /** Preview do próximo ponto de CONTROLE, igual previewTexto mas pro par. */
  previewTextoControle(): string | null {
    const car = this.selectedStoredCar();
    if (!car) return null;
    const draft = this.remap();
    const base = draft ?? car.upgrades.upgrades;
    const stat = this.statDoControle(base, 1);
    const spec = this.garage.getPreviewSpec(car.id, stat, draft ?? undefined);
    if (!spec) return null;
    const texto = this.textosDoSpec(spec).controleText;
    if (!draft) return texto;
    const atual = this.garage.getModifiedVehicleSpec(car.id);
    return atual && this.textosDoSpec(atual).controleText === texto ? null : texto;
  }

  /** Remap do CONTROLE: 1 ponto livre por clique, no stat que `statDoControle` escolhe. */
  ajustarRemapControle(delta: 1 | -1): void {
    const draft = this.remap();
    if (!draft) return;
    if (delta > 0 && this.remapLivres() < 1) return;
    if (delta < 0 && this.nivelControle(draft) < 1) return;
    const stat = this.statDoControle(draft, delta);
    this.remap.set({ ...draft, [stat]: draft[stat] + delta });
  }

  // A física "real" derivada do spec mora no dyno compartilhado (TUNNING
  // P1.2): mesma conta na garagem, no CarDex e no painel antes → depois da
  // bancada. O pneu e o acerto já estão no spec quando ele chega lá.
  private readonly computeTrueStats = computeTrueStats;

  // Textos por atributo — MESMA formatação para o valor atual e para o
  // preview do próximo nível, senão a comparação seria injusta. Aceleração
  // usa 2 casas: o efeito por nível (~0,08s num 0-100 de 2s) é menor que 1
  // casa decimal, e com 1 casa parecia que o ponto "não fez nada".
  private textosDoSpec(spec: import('../../models/types').VehicleSpec) {
    const t = this.computeTrueStats(spec);
    return {
      speedText: (t.trueMaxSpeed * 3.6).toFixed(1) + ' KM/H',
      accelText: t.time100 === Infinity ? 'N/A' : t.time100.toFixed(2) + 's',
      brakeText: t.trueBrake.toFixed(2) + ' m/s²',
      gripText: t.trueGrip.toFixed(2),
      lateralGText: t.trueLateralG.toFixed(3) + ' G',
      controleText: t.trueGrip.toFixed(2) + ' · ' + t.trueLateralG.toFixed(3) + ' G',
      weightText: (t.mass * 1000).toFixed(1) + ' kg',
      hpText: t.hp.toFixed(1) + ' PTS',
    };
  }

  selectedStats = computed(() => {
    const car = this.selectedStoredCar();
    const spec = car && this.garage.getModifiedVehicleSpec(car.id);
    return spec ? this.textosDoSpec(spec) : null;
  });

  nomeCarro(car: StoredVehicle): string {
    return this.garage.CATALOG.find(entry => entry.id === car.type)?.name ?? car.type.toUpperCase();
  }

  setTab(tab: ReturnType<typeof this.aba>): void {
    this.aba.set(tab);
    this.scroll()?.nativeElement.scrollTo(0, 0);
  }

  selectCar(id: string): void {
    if (this.selectedStoredCar()?.id === id) return;
    if (this.aba() === 'body' && !supportsBodyKits(this.garage.getStoredCar(id)?.type)) this.setTab('overview');
    this.selectedStoredCarId.set(id);
    this.remap.set(null);
    this.deltaMsg.set(null);
  }

  withdrawing = false;

  async equipSelected(): Promise<void> {
    if (this.withdrawing) return;
    const car = this.selectedStoredCar();
    if (car) {
      if (this.gameState.heat() > 0) {
        this.gameState.toast('NÃO PODE SPAWNAR VEÍCULO DURANTE PERSEGUIÇÃO!', '#ff2b2b');
        return;
      }
      this.withdrawing = true;
      try {
        if (!await this.gameLoop.spawnActiveVehicle(car.id)) {
          this.gameState.toast('Não foi possível retirar o veículo.', '#ffd369');
          return;
        }
        this.garage.setActiveVehicle(car.id);
        this.gameState.toast('VEÍCULO RETIRADO!', '#3dff9e');
        this.close();
      } finally {
        this.withdrawing = false;
      }
    }
  }

  close(): void {
    this.garage.closeGarageApp();
  }

  @HostListener('window:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    event.preventDefault();
    if (this.gameState.isShopOpen()) {
      this.gameState.isShopOpen.set(false);
      return;
    }
    this.close();
  }
}
