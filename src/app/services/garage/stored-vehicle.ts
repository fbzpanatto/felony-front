import type { StoredVehicle, VehicleProgression, VehicleSpec, VehicleType } from '../../models/types';
import { normalizarSetup } from '../../models/car-setup';
import type { ApiStoredVehicle } from '../api/api.types';

// VehicleSpec tem props readonly; o cálculo de upgrades precisa de uma cópia mutável.
export type SpecEditavel = { -readonly [K in keyof VehicleSpec]: VehicleSpec[K] };

export type UpgradeLevels = VehicleProgression['upgrades'];

export function emptyUpgradeLevels(): UpgradeLevels {
  return { maxSpeed: 0, accel: 0, brake: 0, grip: 0, maxLateralG: 0, hp: 0, mass: 0 };
}

export function newStoredVehicle(id: string, type: VehicleType, pf = 0): StoredVehicle {
  return {
    id,
    type,
    upgrades: {
      maxDistanceIndex: 0,
      frontierPoints: pf,
      totalEarnedPF: pf,
      upgrades: emptyUpgradeLevels(),
    },
  };
}

export function storedVehicleFromApi(v: ApiStoredVehicle): StoredVehicle {
  return {
    id: v.id,
    type: v.type as VehicleType,
    upgrades: {
      maxDistanceIndex: v.upgrades.maxDistanceIndex,
      frontierPoints: v.upgrades.frontierPoints,
      totalEarnedPF: v.upgrades.totalEarnedPF,
      upgrades: { ...v.upgrades.upgrades },
    },
    // Acerto (sliders): null/ausente = centro de fábrica (undefined no front).
    // O servidor já validou a faixa; o normalize aqui é só cinto e suspensório.
    setup: v.setup ? normalizarSetup(v.setup) : undefined,
    paint: v.paint ?? undefined,
    builds: v.builds?.map((b) => ({ slot: b.slot, stats: { ...b.stats } })),
    activeBuildSlot: v.activeBuildSlot,
  };
}

/** Respostas sem `builds` (upgrade, acerto) mantêm as builds locais, com a ativa já atualizada. */
export function mesclarBuilds(novo: StoredVehicle, antigo: StoredVehicle | undefined): StoredVehicle {
  if (novo.builds || !antigo?.builds) return novo;
  const ativa = antigo.activeBuildSlot;
  return {
    ...novo,
    activeBuildSlot: ativa,
    builds: antigo.builds.map((b) => (b.slot === ativa ? { slot: b.slot, stats: { ...novo.upgrades.upgrades } } : b)),
  };
}

/** Pontos movidos num remap = soma do que cada stat perdeu (subir usa PF livre e é grátis). */
export function pontosMovidos(atual: UpgradeLevels, novo: UpgradeLevels): number {
  return (Object.keys(atual) as (keyof UpgradeLevels)[]).reduce((n, k) => n + Math.max(0, atual[k] - novo[k]), 0);
}

export function ganhoPf(n: number, tau = 12, teto = 0.5): number {
  return teto * (1 - Math.exp(-n / tau));
}

// CONTROLE gasta 2 PF por nível (grip + G): tau pela metade mantém o ganho por PF igual aos outros stats.
const TAU_CONTROLE = 6;

export function aplicarPontosPf(spec: SpecEditavel, ups: UpgradeLevels): void {
  const pfMass = spec.mass * (1 - ganhoPf(ups.mass, 12, 0.15));
  const inercia = spec.mass / pfMass;
  spec.accel *= (1 + ganhoPf(ups.accel)) * inercia;
  spec.brake *= (1 + ganhoPf(ups.brake)) * inercia;
  spec.maxSpeed *= 1 + ganhoPf(ups.maxSpeed);
  spec.grip *= 1 + ganhoPf(ups.grip, TAU_CONTROLE);
  spec.maxLateralG *= 1 + ganhoPf(ups.maxLateralG, TAU_CONTROLE);
  spec.hp *= 1 + ganhoPf(ups.hp);
  spec.mass = pfMass;
}
