import type { TireType, VehicleSpec } from './types';

/**
 * PEÇAS DE TUNING — o "equipamento" do carro.
 *
 * CONTRATO
 *
 *   - **O que É:** o vocabulário do sistema de peças: os sete slots
 *     (`engine`, `turbo`, `brake`, `suspension`, `chassis`, `tire`, `nitro`),
 *     os modificadores em PORCENTAGEM que cada peça aplica ao spec do carro e
 *     as instâncias que o jogador possui na mochila.
 *   - **O que NÃO é:** não guarda preço (regra do servidor), nem nome/flavor
 *     (apresentação do front — ver `services/garage/parts-catalog.ts`), nem o
 *     estado do jogador (isso é do `PartsService`).
 *   - **Invariante:** uma instância pertence a UM carro por vez. O pneu segue a
 *     mesma regra: slot vazio é o pneu de rua de fábrica (sem instância).
 */

/**
 * Slots de equipamento. O PNEU é um deles: compra cria uma instância, equipa
 * em UM carro e pode ser movido para a mochila/outro carro como qualquer peça.
 * O NITRO também: é o frasco que alimenta o boost (Shift), não um stat do carro.
 * O CÂMBIO (TUNNING P0.2) é o slot da escolha "arrancada vs final": curto,
 * longo, close-ratio ou sequencial.
 */
export type PartSlot = 'engine' | 'turbo' | 'gearbox' | 'brake' | 'suspension' | 'chassis' | 'tire' | 'nitro';

/** Alias de UI (mantido para os templates não precisarem saber do histórico). */
export type EquipSlot = PartSlot;

/** Atributos do `VehicleSpec` que uma peça pode alterar, em % (ex.: 7 = +7%). */
export interface PartMods {
  maxSpeed?: number;
  accel?: number;
  brake?: number;
  grip?: number;
  maxLateralG?: number;
  /** Aderência no drift: pneu de drift usa valor NEGATIVO (solta a traseira). */
  driftGrip?: number;
  hp?: number;
  /** Positivo AUMENTA o peso; peças de chassi usam valores negativos. */
  mass?: number;
  /**
   * FORA DE ESTRADA: percentual sobre `offroadMult` (o arrasto fora do
   * asfalto). POSITIVO = PIOR (slick, suspensão de pista). A UI mostra em
   * vermelho — é penalidade, não bônus (TUNNING P0.1).
   */
  offroad?: number;
  /**
   * Esterço máximo (o quanto o volante vira). Hoje só o ACERTO (slider de
   * curva) usa — peças não mexem, mas o campo vive aqui porque o acerto
   * entra pelo mesmo `applyPartMods`.
   */
  steerMax?: number;
  /**
   * NITRO: quantos % o boost multiplica a mais (1.35 → 1.35 × (1 + x/100)).
   * Não entra no `VehicleSpec` como multiplicador de atributo — é somado em
   * `boostPower`, que o `PlayerDriving` lê para calcular o `speedMult`.
   */
  boostPower?: number;
  /** NITRO: quantos % o frasco dura a mais (drenagem dividida por 1 + x/100). */
  boostDuration?: number;
}

/** Regra da peça (vem do servidor; o fallback offline mora no catálogo local). */
export interface PartSpec {
  id: string;
  slot: PartSlot;
  tier: PartTier;
  /** Em reais — a API manda `price_cents`, o service converte uma vez. */
  price: number;
  mods: PartMods;
}

/** Peça pronta para a UI: regra + apresentação. */
export interface PartDef extends PartSpec {
  name: string;
  /** Nome curto de oficina, usado nos chips da mochila. */
  short: string;
  /** Uma linha de personalidade — o que o mecânico diria ao entregar a peça. */
  flavor: string;
  icon: string;
}

/** Uma peça FÍSICA na mochila. O `id` é gerado pelo servidor (anti-forja). */
export interface PartInstance {
  id: string;
  partId: string;
}

export type PartTier = 1 | 2 | 3 | 4;

/** O que está instalado em cada slot de UM carro (instance id ou vazio). */
export type VehicleParts = Record<PartSlot, string | null>;

export const EMPTY_VEHICLE_PARTS: Readonly<VehicleParts> = Object.freeze({
  engine: null, turbo: null, gearbox: null, brake: null, suspension: null, chassis: null, tire: null, nitro: null,
});

export function emptyVehicleParts(): VehicleParts {
  return { ...EMPTY_VEHICLE_PARTS };
}

export const PART_SLOTS: readonly PartSlot[] = [
  'engine', 'turbo', 'gearbox', 'brake', 'suspension', 'chassis', 'tire', 'nitro',
];

/** Ordem e rótulos da bancada (a UI não inventa nomes de slot). */
export interface EquipSlotUi {
  key: EquipSlot;
  label: string;
  icon: string;
}

export const EQUIP_SLOTS: readonly EquipSlotUi[] = [
  { key: 'engine', label: 'MOTOR', icon: '⚙️' },
  { key: 'turbo', label: 'TURBO', icon: '🌀' },
  { key: 'gearbox', label: 'CÂMBIO', icon: '⛓️' },
  { key: 'brake', label: 'FREIO', icon: '🛑' },
  { key: 'suspension', label: 'SUSPENSÃO', icon: '🪛' },
  { key: 'chassis', label: 'CHASSI', icon: '🏗️' },
  { key: 'tire', label: 'PNEU', icon: '🛞' },
  { key: 'nitro', label: 'NITRO', icon: '💥' },
];

export const TIER_LABEL: Readonly<Record<PartTier, string>> = {
  1: 'DE QUEBRADA',
  2: 'ESPORTIVO',
  3: 'COMPETIÇÃO',
  4: 'PROTÓTIPO',
};

/** Cor de cada tier — a mesma paleta na bancada e na oficina. */
export const TIER_COLOR: Readonly<Record<PartTier, string>> = {
  1: '#8c9098',
  2: '#2ff3ff',
  3: '#ffd23f',
  4: '#ff2e88',
};

/**
 * Aplica a pilha de peças sobre um spec BASE JÁ COM OS UPGRADES DE PF.
 *
 * Multiplicativo e de UM passe: duas peças que mexem no mesmo atributo somam
 * seus percentuais antes de multiplicar (`1 + (a + b) / 100`). Isso evita a
 * "sopa" de multiplicações encadeadas que tornava impossível explicar ao
 * jogador de onde vinha o número final.
 *
 * Muta a cópia recebida (ver `SpecEditavel` no garage) — quem chama é o
 * `GarageService.getModifiedVehicleSpec`, dono da cópia.
 */
/** O pneu já declara todo o seu bônus de curva no catálogo. */
export const GRIP_TO_LATERAL_G = 0.5;

export function applyPartMods(
  spec: { -readonly [K in keyof VehicleSpec]: VehicleSpec[K] },
  mods: readonly PartMods[],
  tireGrip = 0,
): void {
  if (!mods.length) return;

  const soma: Required<PartMods> = {
    maxSpeed: 0, accel: 0, brake: 0, grip: 0, maxLateralG: 0, driftGrip: 0, hp: 0, mass: 0,
    offroad: 0, steerMax: 0, boostPower: 0, boostDuration: 0,
  };
  for (const m of mods) {
    soma.maxSpeed += m.maxSpeed ?? 0;
    soma.accel += m.accel ?? 0;
    soma.brake += m.brake ?? 0;
    soma.grip += m.grip ?? 0;
    soma.maxLateralG += m.maxLateralG ?? 0;
    soma.driftGrip += m.driftGrip ?? 0;
    soma.hp += m.hp ?? 0;
    soma.mass += m.mass ?? 0;
    soma.offroad += m.offroad ?? 0;
    soma.steerMax += m.steerMax ?? 0;
    soma.boostPower += m.boostPower ?? 0;
    soma.boostDuration += m.boostDuration ?? 0;
  }

  // Peso nunca chega a zero: o carro vira um charuto, não um buraco negro.
  const massaAntes = spec.mass;
  spec.mass = Math.max(0.1, spec.mass * (1 + soma.mass / 100));
  // Inércia: a mesma regra do PF no servidor — massa a mais freia aceleração e frenagem na mesma proporção.
  const inercia = massaAntes / spec.mass;
  spec.maxSpeed *= 1 + soma.maxSpeed / 100;
  spec.accel *= (1 + soma.accel / 100) * inercia;
  spec.brake *= (1 + soma.brake / 100) * inercia;
  spec.grip *= 1 + soma.grip / 100;
  spec.maxLateralG *= 1 + (soma.maxLateralG + (soma.grip - tireGrip) * GRIP_TO_LATERAL_G) / 100;
  spec.driftGrip *= 1 + soma.driftGrip / 100;
  spec.hp = Math.max(1, Math.round(spec.hp * (1 + soma.hp / 100)));
  // Offroad: positivo AUMENTA o arrasto fora do asfalto (pior — é o custo
  // das peças de pista e do acerto "Pista"). steerMax: o slider de curva.
  spec.offroadMult *= 1 + soma.offroad / 100;
  spec.steerMax *= 1 + soma.steerMax / 100;
  // NITRO não é atributo físico: viaja como percentual ADITIVO no spec porque
  // é o mesmo ponto único (spec efetivo) que o juiz de traço do servidor lê.
  spec.boostPower = (spec.boostPower ?? 0) + soma.boostPower;
  spec.boostDuration = (spec.boostDuration ?? 0) + soma.boostDuration;
}
