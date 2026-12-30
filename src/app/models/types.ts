export type VehicleClass = 'car' | 'van' | 'heavy' | 'bike';
export type Drivetrain = 'fwd' | 'rwd' | 'awd';

export type DistrictProgram = 'residencial' | 'comercial' | 'civil';

export type VehicleType =
  | 'sedan' | 'hatch' | 'muscle' | 'taxi' | 'pickup' | 'kaido' | 'fuoco' | 'ronin'
  | 'shogun' | 'charger69' | 'tofu86' | 'countach' | 'dmc' | 'esprit' | 'kanjo' | 'apex' | 'powerrage' | 'ttrs' | 'ttrscup' | 'bavarian' | 'kansainx' | 'gol' | 'chevette' | 'escort' | 'delta' | 'deora' | 'mach6'
  | 'van' | 'truck' | 'semi' | 'bus'
  | 'interceptor' | 'interceptor-c5' | 'swat'
  | 'moto' | 'superbike';

export type VehicleRole = 'player' | 'traffic' | 'police';

/** Papel tático no esquadrão (atribuído pelo coordenador em PoliceService.squadUpdate). */
export type PoliceKind = 'patrol' | 'chaser' | 'ambusher' | 'flanker' | 'swat';

/** Papel de qualquer unidade policial: os papéis táticos mais a viatura parada de bloqueio. */
export type PoliceUnitKind = PoliceKind | 'block';

/**
 * Estado da máquina de estados de UMA viatura (CopBrain.state). É a fonte da verdade do
 * que ela está fazendo; timers de manobra (ré, retorno, arco) são detalhes internos.
 *  - patrol : heat < 1, jogador no esconderijo ou sem conhecimento nenhum.
 *  - chase  : conhecimento recente (seenAge < COP_MEMORY).
 *  - search : conhecimento velho; varre as saídas plausíveis.
 *  - box-in : jogador lento e perto; ocupa um slot fixo em volta dele.
 *  - pit    : atrás, no quarto traseiro, em velocidade; tenta o PIT (L2).
 *  - reverse: presa; dá ré para desatolar.
 *  - crashed: destruída; sai do jogo neste quadro.
 */
export type PoliceState = 'patrol' | 'chase' | 'search' | 'box-in' | 'pit' | 'reverse' | 'crashed';

/** Slot do cerco em volta do jogador, no referencial dele (mão inglesa: esquerda = (f.z, -f.x)). */
export type BoxSlot = 'front' | 'rear' | 'left' | 'right';

export type DriverProfile = 'calm' | 'hurried' | 'nervous';

export type TireType = 'street' | 'sport' | 'semi-slick' | 'slick' | 'drift';

export interface DriverSpec {
  readonly cruiseMult: number;
  readonly accelCap: readonly [number, number];
  readonly patience: readonly [number, number];
  readonly reaction: number;
  readonly honk: boolean;
  readonly runsRed: boolean;
  readonly yellowRush: boolean;
  readonly gapMult: number;
}

export type TrafficBehavior = 'normal' | 'panicked' | 'stopped' | 'waiting' | 'avoiding';

export interface VehicleSpec {
  readonly suspensionTuning?: import('./suspension-tuning').SuspensionTuning;
  readonly differentialLock?: number;
  readonly maxSpeed: number;
  readonly accel: number;
  readonly mass: number;
  readonly hp: number;
  readonly len: number;
  readonly wid: number;
  readonly hgt: number;
  readonly cls: VehicleClass;
  readonly brake: number;
  readonly grip: number;
  readonly steerRate: number;
  readonly steerMax: number;
  readonly driftGrip: number;
  readonly offroadMult: number;
  readonly maxLateralG: number;
  readonly drivetrain?: Drivetrain;
  readonly powerOversteer?: number;
  /**
   * NITRO — percentual ADITIVO vindo da peça de nitro (0/ausente = de fábrica).
   * `boostPower` multiplica o `CONFIG.BOOST_MULT`; `boostDuration` divide a
   * drenagem do frasco (frasco dura mais). Ver `PlayerDriving`.
   */
  readonly boostPower?: number;
  readonly boostDuration?: number;
}

export interface VehicleUpgrades {
  maxSpeed: number;
  accel: number;
  brake: number;
  grip: number;
  maxLateralG: number;
  hp: number;
  mass: number;
}

export interface VehicleProgression {
  maxDistanceIndex: number;
  frontierPoints: number;
  totalEarnedPF: number;
  upgrades: VehicleUpgrades;
}

export interface StoredVehicle {
  id: string; // ID único
  type: VehicleType;
  upgrades: VehicleProgression; // PFs e progressão atrelados à instância
  /**
   * Acerto do carro (sliders -2..2; TUNNING P0.6). Ausente = centro (de
   * fábrica). Por INSTÂNCIA: peça é compartilhada, personalidade é do carro.
   */
  setup?: import('./car-setup').CarSetup;
  /** Builds do tipo: alocações completas do mesmo orçamento de PF; a ativa está em `upgrades`. */
  builds?: { slot: number; stats: VehicleUpgrades }[];
  activeBuildSlot?: number | null;
  /** Cor da oficina (repintura de fuga); ausente = cor de fábrica do menu. Só local até o servidor ter o campo. */
  paint?: number;
  bodyKit?: import('./body-kit').BodyKit;
  ownedBodyKits?: readonly import('./body-kit').BodyKit[];
}

export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualityPreset {
  readonly pixelRatio: number;
  readonly shadows: boolean;
  readonly shadowMap: number;
  readonly particles: number;
  readonly tireMarks: number;
}

export interface GridNode {
  i: number;
  j: number;
}

export type Direction = readonly [number, number];


/** Como uma perseguição terminou em fuga completa (completeEvasion): decide a fração do prêmio. */
export type EvasionReason = 'escape' | 'swap' | 'repaint' | 'ride';
