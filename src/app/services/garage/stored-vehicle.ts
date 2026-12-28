import type { StoredVehicle, VehicleProgression, VehicleSpec, VehicleType } from '../../models/types';
import { supportsBodyKits, isBodyKit } from '../../models/body-kit';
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
    bodyKit: supportsBodyKits(v.type) && isBodyKit(v.bodyKit) ? v.bodyKit : undefined,
    ownedBodyKits: supportsBodyKits(v.type) ? v.ownedBodyKits?.filter(isBodyKit) : undefined,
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

const PF_MAX = 100;
const PF_SCALE = 14;
const EXPO_MAX = 1 - Math.exp(-PF_MAX / PF_SCALE);

function progressoPf(n: number, pesoExponencial: number): number {
  const pontos = Math.min(PF_MAX, Math.max(0, n));
  const exponencial = (1 - Math.exp(-pontos / PF_SCALE)) / EXPO_MAX;
  return pesoExponencial * exponencial + (1 - pesoExponencial) * (pontos / PF_MAX);
}

export function ganhoPf(n: number, teto = 0.18): number {
  return teto * progressoPf(n, 0.5);
}

function ganhoControle(niveis: number): number {
  return 0.12 * progressoPf(niveis * 2, 0.6);
}

export function aplicarPontosPf(spec: SpecEditavel, ups: UpgradeLevels, type: VehicleType): void {
  const civil = type !== 'interceptor' && type !== 'interceptor-c5' && type !== 'swat';
  // Controle alterna entre grip e G, então cada nível equivale a dois PF.
  const controle = civil ? 1.20 : 1;
  // Só no motor: o freio de fábrica já para nas distâncias reais.
  const arranque = civil ? 1.15 : 1;
  const pfMass = spec.mass * (1 - ganhoPf(ups.mass, 0.08));
  const inercia = spec.mass / pfMass;
  spec.accel *= (1 + ganhoPf(ups.accel, 0.28)) * arranque * inercia;
  spec.brake *= (1 + ganhoPf(ups.brake, 0.26)) * inercia;
  spec.maxSpeed *= 1 + ganhoPf(ups.maxSpeed);
  spec.grip *= (1 + ganhoControle(ups.grip)) * controle;
  spec.maxLateralG *= (1 + ganhoControle(ups.maxLateralG)) * controle;
  spec.hp *= 1 + ganhoPf(ups.hp, 0.25);
  spec.mass = pfMass;
}
