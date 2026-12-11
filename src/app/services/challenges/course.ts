import type { VehicleType, VehicleUpgrades } from '../../models/types';

export type Point = readonly [x: number, z: number];
export interface ChallengeBuild {
  readonly type: VehicleType;
  readonly upgrades: Partial<VehicleUpgrades>;
  readonly parts: readonly string[];
}

export interface Challenge {
  name: string;
  goal: string;
  length: number;
  turns: readonly number[];
  targets: readonly [number, number, number];
  timeLimit?: number;
  stop?: boolean;
  drift?: 'single' | 'switch';
  slalom?: boolean;
  build?: ChallengeBuild;
}

export interface Course extends Challenge {
  gateWidth?: number;
  gateWidths?: readonly number[];
  start: Point;
  gates: readonly Point[];
  cones: ReadonlyMap<number, Point>;
}

const LICENSE_D: readonly Challenge[] = [
  { name: 'Freada nos 500 m', goal: 'Siga as ruas por 500 m e pare dentro da área por meio segundo.', length: 506, turns: [], stop: true, targets: [55, 39, 30] },
  { name: 'Contra o relógio', goal: 'Siga os portais até o fim do trecho.', length: 220, turns: [], targets: [36, 24, 17] },
  { name: 'Slalom', goal: 'Passe pelos portais alternando os lados dos cones.', length: 125, turns: [], slalom: true, targets: [30, 20, 15] },
  { name: 'Curva de 90°', goal: 'Freie antes da esquina e acelere na saída.', length: 130, turns: [90], targets: [29, 19, 14] },
  { name: 'Controle de curva', goal: 'Ajuste a velocidade antes da curva e retome na saída.', length: 145, turns: [-75], targets: [31, 21, 15] },
  { name: 'Chicane', goal: 'Siga os portais nas mudanças de direção.', length: 220, turns: [80, -80], targets: [40, 28, 21] },
  { name: 'Grampo', goal: 'Contorne o retorno e siga os portais na saída.', length: 200, turns: [180], targets: [40, 29, 22] },
  { name: 'Curvas em S', goal: 'Troque de direção com suavidade e passe por todos os portais.', length: 210, turns: [-65, 65], targets: [38, 27, 20] },
  { name: 'Setor urbano', goal: 'Complete o setor pelas ruas sinalizadas.', length: 270, turns: [55, -85], targets: [46, 34, 26] },
  { name: 'Exame final', goal: 'Vença o slalom, contorne a esquina e pare na área demarcada.', length: 240, turns: [90], slalom: true, stop: true, targets: [47, 35, 27] },
];

export const FACTORY_CAR = 'tofu86';
export const FIRST_C_COURSE = LICENSE_D.length;
export const DRIFT_LINK_SECONDS = 5;
export const COURSES: readonly Challenge[] = [
  ...LICENSE_D,
  {
    ...LICENSE_D[3],
    name: 'Curva de 90° com preparação',
    goal: 'Repita a curva da Licença D e ajuste o ponto de frenagem do Tofu preparado.',
    targets: [25, 17, 12],
    build: {
      type: 'tofu86',
      upgrades: { maxSpeed: 1, accel: 3, brake: 2 },
      parts: ['engine-cam', 'brake-pad'],
    },
  },
  {
    ...LICENSE_D[5],
    name: 'Chicane de tração dianteira',
    goal: 'Use o Hatch compacto para acertar as duas mudanças de direção e retomar na saída.',
    targets: [36, 25, 18],
    build: {
      type: 'hatch',
      upgrades: { maxSpeed: 1, accel: 3, grip: 1, maxLateralG: 1 },
      parts: ['engine-cam', 'susp-coil'],
    },
  },
  {
    ...LICENSE_D[8],
    name: 'Ataque ao setor urbano',
    goal: 'Complete o setor com o Sedan preparado, mantendo o ritmo nas duas curvas.',
    targets: [41, 30, 23],
    build: {
      type: 'sedan',
      upgrades: { maxSpeed: 2, accel: 3, brake: 2, grip: 1, maxLateralG: 1 },
      parts: ['engine-cam', 'brake-pad', 'susp-coil'],
    },
  },
  {
    ...LICENSE_D[4],
    name: 'Primeiro drift',
    goal: 'Ganhe velocidade na reta. Na curva, toque Espaço enquanto esterça, solte o freio de mão e acelere. Vale sua melhor derrapagem contínua.',
    length: 190,
    drift: 'single',
    targets: [5, 15, 30],
    build: {
      type: 'tofu86',
      upgrades: { maxSpeed: 2, accel: 6 },
      parts: ['engine-cam', 'turbo-junk', 'drift'],
    },
  },
  {
    ...LICENSE_D[7],
    name: 'Drift em S',
    goal: `Ligue derrapagens de lados opostos com até ${DRIFT_LINK_SECONDS} s de intervalo e passe por todos os portais.`,
    length: 255,
    drift: 'switch',
    targets: [15, 35, 65],
    build: {
      type: 'apex',
      upgrades: { maxSpeed: 2, accel: 3 },
      parts: ['engine-cam', 'drift'],
    },
  },
];

export const MEDALS = ['Bronze', 'Prata', 'Ouro'] as const;

export function stars(course: Challenge, value: number): number {
  return course.targets.filter(target => course.drift ? value >= target : value <= target).length;
}

export function seconds(value: number): string {
  return value.toFixed(2).replace('.', ',') + ' s';
}

export function mark(course: Challenge, value: number): string {
  return course.drift ? Math.floor(value) + ' pts' : seconds(value);
}

export const ROAD_HALF = 8;
export const STOP_HALF = 6;
export const STOP_WIDTH = 2.4;
export const GATE_WIDTH = 2.5;
export function segment(course: Course, index: number) {
  const a = course.gates[index - 1] ?? course.start, b = course.gates[index];
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const length = Math.hypot(dx, dz);
  return { a, b, length, sin: dx / length, cos: dz / length };
}
