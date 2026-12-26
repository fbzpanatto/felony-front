import type { BodyKit } from '../../models/body-kit';
import type { Drivetrain } from '../../models/types';

/**
 * Contratos da API felony-backend. Espelham as respostas dos controllers —
 * o servidor é a fonte da verdade; estes tipos só descrevem o que ele devolve.
 */

// ── Auth ─────────────────────────────────────────────────────────────────────

export interface ApiUser {
  id: string;
  username: string;
  email: string;
}

export interface AuthResponse {
  token: string;
  usuario: ApiUser;
}

export interface ApiErrorBody {
  erro: string;
  codigo?: string;
  runStartGeneration?: number;
}

// ── Catálogos ────────────────────────────────────────────────────────────────

export interface ApiVehicleSpec {
  type: string;
  max_speed: number; accel: number; mass: number; hp: number;
  len: number; wid: number; hgt: number;
  cls_id: number; cls_code: string;
  brake: number; grip: number; steer_rate: number; steer_max: number;
  drift_grip: number; offroad_mult: number; max_lateral_g: number;
  drivetrain?: Drivetrain | null;
  power_oversteer?: number;
}

export interface ApiCardexEntry {
  num: string;
  vehicle_type: string;
  name: string;
  category: string;
  livery: number | null;
}

export interface ApiGameRules {
  garage: {
    baseSlots: number;
    startingVehicles: string[];
    startingStoredVehicle: string;
    maxPfPerVehicle: number;
    remapCostPerPointCents?: number;
    extraBuildPriceCents?: number;
    maxBuildsPerType?: number;
  };
  prices: { garageSlots: number[]; bodyKits?: Record<Exclude<BodyKit, 'Original'>, number> };
  cardex?: { conquestReward: number; completionReward: number };
  economy: {
    bankBonus: number;
    bailPercent: number;
    frontierMissionRewardMult: number;
  };
}

export interface ApiLookups {
  cardexCategories: { id: number; code: string; description: string }[];
  vehicleClasses: { id: number; code: string; description: string }[];
  missionTypes: { id: number; code: string; description: string; default_state: string }[];
  missionCategories: { id: number; code: string; description: string }[];
  missionStates: { id: number; code: string; description: string }[];
}

export interface ApiPartSpec {
  id: string;
  slot: string;
  tier: number;
  price_cents: number;
  /** Percentuais aplicados sobre o spec base (ex.: { maxSpeed: 7, mass: -4 }). */
  mods: Record<string, number>;
}

export interface ApiPartInstance {
  id: string;
  partId: string;
}

export interface ApiCatalog {
  vehicles: ApiVehicleSpec[];
  cardex: ApiCardexEntry[];
  /** Peças compráveis: motor, turbo, freio, suspensão, chassi E pneu. */
  parts?: ApiPartSpec[];
  lookups: ApiLookups;
  rules: ApiGameRules;
}

// ── Estado do jogador ────────────────────────────────────────────────────────

export interface ApiWallet {
  cash: number;
  banked: number;
}

export interface ApiEffectiveSpec {
  type: string;
  maxSpeed: number; accel: number; brake: number; grip: number;
  maxLateralG: number; hp: number; mass: number;
  len: number; wid: number; hgt: number; cls: string;
  steerRate: number; steerMax: number; driftGrip: number; offroadMult: number;
  drivetrain?: Drivetrain | null;
  powerOversteer?: number;
  /** Nitro instalado: % aditivo sobre potência e duração do boost (0 = fábrica). */
  boostPower?: number; boostDuration?: number;
}

/**
 * Acerto do carro (sliders -2..2 por eixo; null = tudo no centro). Fase 2:
 * o bloco `advanced` opcional guarda o ajuste fino (passos -2..2; diffLock
 * 0..100, neutro 50) — campos cujo tier de peça não está instalado não valem.
 */
export interface ApiCarSetup {
  marcha: number;
  curva: number;
  suspensao: number;
  advanced?: {
    finalDrive?: number;
    springFront?: number;
    springRear?: number;
    rideHeight?: number;
    arbFront?: number;
    arbRear?: number;
    camberFront?: number;
    camberRear?: number;
    brakeBias?: number;
    diffLock?: number;
  } | null;
}

export interface ApiStoredVehicle {
  id: string;
  type: string;
  isActive: boolean;
  upgrades: {
    maxDistanceIndex: number;
    frontierPoints: number;
    totalEarnedPF: number;
    upgrades: {
      maxSpeed: number; accel: number; brake: number; grip: number;
      maxLateralG: number; hp: number; mass: number;
    };
  };
  /** Slot → instance id da peça equipada. Ausente em servidor antigo. */
  parts?: Record<string, string | null>;
  /** Acerto do carro (TUNNING P0.6). Ausente em servidor antigo = de fábrica. */
  setup?: ApiCarSetup | null;
  paint?: number | null;
  bodyKit?: BodyKit;
  ownedBodyKits?: BodyKit[];
  effectiveSpec: ApiEffectiveSpec | null;
  /** Builds do tipo (alocações completas dos stats). Ausente em respostas sem builds. */
  builds?: ApiBuild[];
  activeBuildSlot?: number | null;
}

export interface ApiStoreVehicleResult {
  vehicle: ApiStoredVehicle;
  cardexUnlocked: string;
  rewards?: { kind: 'cardex_conquest' | 'cardex_complete'; amount: number }[];
  cash?: number;
  banked?: number;
}

export interface ApiBuild {
  slot: number;
  stats: ApiStoredVehicle['upgrades']['upgrades'];
}

export interface ApiBuildResponse {
  vehicle: ApiStoredVehicle;
  builds: ApiBuild[];
  cash?: number;
  banked?: number;
}

export interface ApiGarage {
  /** 0 = the mouse does not steer. */
  mouseRange?: number;
  mouseDeadZone?: number;
  mouseLines?: boolean;
  camera?: import('../game/drive-camera').DriveCameraPreference;
  slots: { purchased: number; max: number };
  slotPrice: number | null;
  vehicles: ApiStoredVehicle[];
  activeVehicleId: string | null;
  cardex: string[];
  /** Registro de km de fronteira pagos, por tipo. */
  frontierKms?: Record<string, number[]>;
  /** Mochila do jogador: TODAS as peças que ele possui (equipadas ou não). */
  partsInventory?: ApiPartInstance[];
}

export interface ApiMission {
  id: string;
  type: string;
  category: string;
  title: string;
  description: string;
  params: { targetKm?: number } & Record<string, unknown>;
  reward: number;
  state: 'locked' | 'available' | 'active' | 'completed';
  completedAt: string | null;
}

export interface ApiPlayerState {
  isTester?: boolean;
  wallet: ApiWallet;
  garage: ApiGarage;
  missions: ApiMission[];
  collectibles?: import('../../models/collectibles').CollectibleItem[];
  runStartGeneration?: number;
  streetRespawn?: ApiStreetRespawn | null;
}

export interface ApiStreetRespawn { cx: number; cy: number }

/** Respostas de compra trazem o saldo resultante (servidor = fonte da verdade). */
export interface ApiBodyKitResult extends ApiPurchaseResult {
  vehicleId: string;
  bodyKit: BodyKit;
  ownedBodyKits: BodyKit[];
}

export interface ApiPurchaseResult {
  paid: number;
  cash: number;
  banked: number;
}

/** Compra de peça: o servidor devolve a instância criada + o saldo resultante. */
export interface ApiPartPurchaseResult extends ApiPurchaseResult {
  instanceId: string;
  partId: string;
}

/** Estado dos slots de um carro depois de equipar/desequipar. */
export interface ApiPartsEquipResult {
  vehicleInstanceId: string;
  slot: string;
  parts: Record<string, string | null>;
  effectiveSpec: ApiEffectiveSpec | null;
}

// ── Runs (Fase 2 — anti-cheat) ──────────────────────────────────────────────

/** Evento econômico reportado durante a partida (drift, ônibus, multas...).
 *  Valores monetários são CLAMPADOS no servidor; ônibus é calculado lá. */
export type ApiRunEvent =
  | { type: 'drift'; amount: number }
  | { type: 'speed'; amount: number }
  | { type: 'wrong_way'; amount: number }
  | { type: 'near_miss'; amount: number }
  | { type: 'escape'; amount: number }
  | { type: 'takedown'; amount: number }
  | { type: 'provoke'; amount: number };

export interface ApiRunStartResponse {
  runId: string;
  streetElapsedMs?: number;
}

export interface ApiFrontier {
  creditedVehicleId: string;
  frontierPoints: number;
  totalEarnedPF: number;
  maxDistanceIndex: number;
  pfEarned: number;
  paidKms: number[];
}

export interface ApiRunTickResponse {
  frontier?: ApiFrontier | null;
  /** false = deslocamento implausível (créditos negados neste tick). */
  credited: boolean;
  distKm: number;
  pfEarned: number;
  frontierPoints: number | null;
  /** Carro da garagem que recebeu os km (o do tipo dirigido, mesmo num carro roubado). */
  creditedVehicleId?: string | null;
  /** Por que o tick paga ou não PF (carro sem registro, teto etc.). */
  progressStatus?: 'ativo' | 'sem_registro' | 'teto_atingido' | 'tick_invalido' | 'modo_sem_pf';
  /** Km que entraram no registro do tipo neste tick. */
  newKms?: number[];
  missionsCompleted: { id: string; km: number; reward: number }[];
  eventsRejected: number;
  wallet: { cash: number; banked: number };
}

export interface ApiRunEndRequest {
  readonly streetTrail?: readonly import('../game/street-world-authority').StreetTrailSample[];
  readonly reason: string;
  readonly settlementId?: string;
  readonly x?: number;
  readonly z?: number;
  readonly vehicleInstanceId?: string | null;
  readonly vehicleType?: string | null;
  readonly onFoot?: boolean;
  readonly temporaryPolice?: boolean;
  readonly events?: readonly Readonly<ApiRunEvent>[];
}

export interface ApiRunEndResponse {
  frontier?: ApiFrontier | null;
  state: 'ended' | 'arrested';
  /** Fiança cobrada (calculada NO SERVIDOR — 5% do cofre). */
  bail: number;
  /** Cash em mãos perdido (volátil por run — não foi depositado em casa/safe). */
  forfeited: number;
  wallet: { cash: number; banked: number };
}
