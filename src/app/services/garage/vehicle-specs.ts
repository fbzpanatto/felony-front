import { differentialLock } from '../../models/differential';
import { suspensionTuning } from '../../models/suspension-tuning';
import { VehicleType } from '../../models/types';
import { CatalogService } from '../catalog.service';
import { PartsService } from '../parts.service';
import { applyPartMods, type PartDef } from '../../models/part';
import {
  type CarSetup, type SetupTiers, desbloqueiosDoAvancado, envelopeDoSetup,
  modsDoSetup, normalizarSetup, setupPadrao,
} from '../../models/car-setup';
import { aplicarPontosPf, emptyUpgradeLevels, type SpecEditavel, type UpgradeLevels } from './stored-vehicle';
import type { GarageService } from '../garage.service';

export class VehicleSpecs {
  constructor(
    private readonly garage: Pick<GarageService, 'getStoredCar' | 'activeVehicleId'>,
    private readonly catalog: CatalogService,
    private readonly parts: PartsService,
  ) {}

  /**
   * Spec efetivo (base × upgrades). Espelho LOCAL da fórmula do servidor
   * (`catalog.service.specEfetivo` no backend) — usado pela física a cada
   * frame. A AUTORIDADE é o servidor: os níveis de upgrade só mudam via API.
   */
  public getModifiedVehicleSpec(typeOrId: string, preview?: PartDef): import('../../models/types').VehicleSpec | null {
    if (!typeOrId) return null;

    let car = this.garage.getStoredCar(typeOrId);
    let type = typeOrId as VehicleType;

    if (!car) {
      const activeId = this.garage.activeVehicleId();
      if (activeId) {
        const activeCar = this.garage.getStoredCar(activeId);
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

    aplicarPontosPf(customSpec, car?.upgrades?.upgrades ?? emptyUpgradeLevels(), type);
    this.aplicarPecasEAcerto(customSpec, car?.id ?? null, preview);

    return customSpec;
  }

  /**
   * Spec HIPOTÉTICO com +1 nível em `stat` — a UI usa para mostrar o que o
   * próximo PF compra ("2.03s → 1.95s") ANTES do jogador gastar. Somente
   * leitura: nada é persistido nem enviado ao servidor.
   */
  public getPreviewSpec(
    instanceId: string,
    stat: keyof import('../../models/types').VehicleProgression['upgrades'],
    niveis?: UpgradeLevels,
  ): import('../../models/types').VehicleSpec | null {
    const car = this.garage.getStoredCar(instanceId);
    if (!car) return null;
    const ups = niveis ?? { ...car.upgrades.upgrades, [stat]: car.upgrades.upgrades[stat] + 1 };
    const baseSpec = this.catalog.specDe(car.type);
    if (!baseSpec) return null;
    const spec: SpecEditavel = { ...baseSpec };
    aplicarPontosPf(spec, ups, car.type);
    this.aplicarPecasEAcerto(spec, car.id);
    return spec;
  }

  // ── Acerto do carro (setup) — sliders de 5 paradas, TUNNING P0.6 ──────────

  /** Acerto atual do carro. Ausente/corrompido = centro de fábrica (seguro). */
  public setupDo(carId: string | null): CarSetup {
    if (!carId) return setupPadrao();
    return normalizarSetup(this.garage.getStoredCar(carId)?.setup);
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
  public specSemPecas(carId: string): import('../../models/types').VehicleSpec | null {
    const car = this.garage.getStoredCar(carId);
    if (!car) return null;
    const baseSpec = this.catalog.specDe(car.type);
    if (!baseSpec) return null;
    const spec: SpecEditavel = { ...baseSpec };
    aplicarPontosPf(spec, car.upgrades?.upgrades ?? emptyUpgradeLevels(), car.type);
    return spec;
  }

  /**
   * Soma os percentuais de peças e acerto antes de aplicar, como no servidor.
   */
  private aplicarPecasEAcerto(spec: SpecEditavel, carId: string | null, preview?: PartDef): void {
    if (!carId) return;
    const setup = this.setupDo(carId);
    const tiers = this.tiersDePecas(carId);
    if (preview && (preview.slot === 'gearbox' || preview.slot === 'tire' || preview.slot === 'suspension' || preview.slot === 'brake')) {
      tiers[preview.slot] = preview.tier;
    }
    // O desbloqueio poda o avançado na APLICAÇÃO (Fase 2): campo cuja peça
    // saiu do carro não gera efeito — e volta sozinho se a peça retornar.
    const unlocked = desbloqueiosDoAvancado(tiers);
    const acerto = modsDoSetup(setup, envelopeDoSetup(tiers), unlocked);
    const tuning = suspensionTuning(setup, unlocked);
    if (tuning) spec.suspensionTuning = tuning;
    const lock = differentialLock(setup, unlocked);
    if (lock) spec.differentialLock = lock;
    const tire = preview?.slot === 'tire' ? preview : this.parts.partInSlot(carId, 'tire')?.def;
    applyPartMods(spec, [...this.parts.modsFor(carId, preview), acerto], tire?.mods.grip);
  }

  // Gets a baseline spec without upgrades for Cardex
  public getBaseVehicleSpec(type: VehicleType): import('../../models/types').VehicleSpec {
    const spec = { ...this.catalog.specDe(type) };
    aplicarPontosPf(spec, emptyUpgradeLevels(), type);
    return spec;
  }

}
