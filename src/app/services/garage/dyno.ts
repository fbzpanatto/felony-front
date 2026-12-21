import { driveAcceleration, roadLoad, specificPower } from '../../models/drive-power';
import { CONFIG } from '../../models/constants';
import { driftCharacter, driveLaunchFactor, realTopSpeed, rollingResistance } from '../../models/vehicle';
import type { VehicleSpec } from '../../models/types';

/**
 * DYNO — o que o carro faz NA PISTA, num ÚNICO lugar (TUNNING P1.2).
 *
 * A regra de ouro: **o número do dyno é o número do velocímetro**. Nada de
 * modelo teórico paralelo — aqui se SIMULA a reta com o mesmo passo de Euler
 * do `Vehicle.step` (dt fixo de 1/60, throttle fundo, asfalto, sem dano):
 *
 *   a = min(launch, power / v) − drag · v² − rollingResistance(v)
 *   v = min(v + a·dt, vmax·mult)
 *   vSolo += (v - vSolo) · resposta longitudinal
 *
 * A final sustentada NÃO é simulada: é o `realTopSpeed` importado do próprio
 * `vehicle.ts` — a fonte única da fórmula. O nitro entra como o jogo o aplica
 * (`speedMult = BOOST_MULT × (1 + boostPower/100)`, frasco drenando
 * `BOOST_DRAIN ÷ (1 + boostDuration/100)`): por isso o dyno mostra o 0–100 e a
 * final COM e SEM nitro. Sem isso o painel dizia "132 km/h" para um carro que
 * crava 190 no velocímetro com o frasco cheio — e o jogador parou de acreditar
 * no painel.
 *
 * O pneu e o acerto já estão no spec quando ele chega aqui (são aplicados em
 * `GarageService.getModifiedVehicleSpec`) — o dyno não sabe de onde veio o
 * número, e é essa a graça: qualquer mecânica nova que entre no spec efetivo
 * aparece no painel sem tocar neste arquivo.
 */

/** O mínimo do spec que o dyno precisa (aceita VehicleSpec e subconjuntos). */
export interface SpecParaDyno {
  maxSpeed: number;
  accel: number;
  grip: number;
  maxLateralG: number;
  brake: number;
  mass: number;
  hp: number;
  steerRate: number;
  cls: string;
  drivetrain?: VehicleSpec['drivetrain'];
  driftGrip?: number;
  /** Nitro instalado: % aditivo sobre potência/duração do boost (0 = fábrica). */
  boostPower?: number;
  boostDuration?: number;
}

export interface DynoStats {
  /** Final SUSTENTADA (m/s), sem nitro — o equilíbrio real do `Vehicle.step`. */
  trueMaxSpeed: number;
  /** Pico (m/s) saindo da final sustentada com o frasco CHEIO (Shift segurado). */
  boostMaxSpeed: number;
  /** 0–100 km/h em segundos, sem nitro (Infinity se o carro não chega a 100). */
  time100: number;
  /** 0–100 km/h com o frasco CHEIO desde a largada. */
  time100Boost: number;
  trueGrip: number;
  trueLateralG: number;
  trueBrake: number;
  mass: number;
  hp: number;
  accel: number;
  steerRate: number;
  cls: string;
  /** Ângulo (graus) em que o carro roda no drift. */
  driftTolerance: number;
  /** Ângulo do drift em relação ao de fábrica (1 = igual; >1 = traseira mais solta). */
  driftAngle: number;
}

/** Passo de integração do jogo (loop fixo) — o dyno usa o MESMO. */
const DT = CONFIG.FIXED_DT;
const RESPOSTA_LONGITUDINAL = 1 - Math.exp(-CONFIG.LONGITUDINAL_VELOCITY_RESPONSE * DT);
/** 100 km/h em m/s. */
const V100 = 100 / 3.6;

/** A final sustentada é a fórmula do PRÓPRIO `Vehicle` — fonte única, sem cópia. */
function finalSustentada(s: SpecParaDyno): number {
  // `realTopSpeed` só lê maxSpeed/accel: o cast é seguro e evita duplicar a fórmula.
  return realTopSpeed(s as unknown as VehicleSpec);
}

/**
 * 0–100 simulado com o passo de Euler do jogo. Com nitro, o frasco começa
 * cheio e drena como na pista (quando seca, o carro segue com a física de
 * fábrica — é o que acontece na reta de verdade).
 */
function tempoAte100(s: SpecParaDyno, basePower: number, nitro: boolean): number {
  const powMult = 1 + (s.boostPower ?? 0) / 100;
  const durMult = 1 + (s.boostDuration ?? 0) / 100;
  const final = finalSustentada(s);
  let v = 0;
  let vSolo = 0;
  let t = 0;
  let tanque = nitro ? CONFIG.BOOST_MAX : 0;

  while (t < 45) {
    const boosting = nitro && tanque > 0;
    const mult = boosting ? CONFIG.BOOST_MULT * powMult : 1;
    const vmax = s.maxSpeed * mult;
    const a0 = s.accel * mult;
    const power = basePower * mult * mult;
    const drag = roadLoad(a0, vmax, power);
    const a = driveAcceleration(a0 * driveLaunchFactor(s, v), power, v) - drag * v * v - rollingResistance(v);
    v = Math.min(v + a * DT, Math.max(vmax, v));
    vSolo += (v - vSolo) * RESPOSTA_LONGITUDINAL;
    t += DT;
    if (boosting) tanque -= (CONFIG.BOOST_DRAIN / durMult) * DT;
    if (vSolo >= V100) return t;
    if (!boosting && v <= V100 && final <= V100) return Infinity;
  }
  return Infinity;
}

/**
 * Pico N2O: o carro sai da final SUSTENTADA com o frasco cheio e o Shift
 * segurado. O pico é medido pela velocidade no solo, como no velocímetro.
 */
function picoComNitro(s: SpecParaDyno, basePower: number): number {
  const mult = CONFIG.BOOST_MULT * (1 + (s.boostPower ?? 0) / 100);
  const drain = CONFIG.BOOST_DRAIN / (1 + (s.boostDuration ?? 0) / 100);
  const vmax = s.maxSpeed * mult;
  const a0 = s.accel * mult;
  const power = basePower * mult * mult;
  const drag = roadLoad(a0, vmax, power);

  let v = finalSustentada(s);
  let vSolo = v;
  let pico = v;
  let tanque = CONFIG.BOOST_MAX;
  let t = 0;
  while (tanque > 0 && t < 20) {
    const a = driveAcceleration(a0 * driveLaunchFactor(s, v), power, v) - drag * v * v - rollingResistance(v);
    v = Math.min(v + a * DT, vmax);
    vSolo += (v - vSolo) * RESPOSTA_LONGITUDINAL;
    tanque -= drain * DT;
    t += DT;
    if (vSolo > pico) pico = vSolo;
  }
  return pico;
}

/**
 * A ficha "real" do carro, medida na pista e não na planilha: final sustentada
 * e pico de nitro, 0–100 com e sem frasco, além dos atributos diretos do spec.
 */
/** `baseDriftGrip`: o do carro sem peças, para medir o quanto pneu e acerto soltaram a traseira. */
export function computeTrueStats(s: SpecParaDyno, baseDriftGrip = s.driftGrip ?? CONFIG.GRIP_DRIFT): DynoStats {
  const basePower = specificPower(s.accel, s.maxSpeed, s.cls);
  const drift = driftCharacter(s.driftGrip ?? CONFIG.GRIP_DRIFT, baseDriftGrip);
  return {
    driftTolerance: drift.spinSlip * 180 / Math.PI,
    driftAngle: drift.angle,
    trueMaxSpeed: finalSustentada(s),
    boostMaxSpeed: picoComNitro(s, basePower),
    time100: tempoAte100(s, basePower, false),
    time100Boost: tempoAte100(s, basePower, true),
    trueGrip: s.grip,
    trueLateralG: s.maxLateralG,
    trueBrake: s.brake || CONFIG.BRAKE_DECEL,
    mass: s.mass,
    hp: s.hp,
    accel: s.accel,
    steerRate: s.steerRate,
    cls: s.cls,
  };
}

/**
 * ÍNDICE DE BUILD ("PP" do TUNNING P1.2): um número único para comparar
 * builds. Cada tier instalado vale 25 pontos (build T4 completa = 800).
 * Não entra na física — é a linguagem de garagem, não a planilha.
 */
export function indiceDeBuild(somaDosTiers: number): number {
  return somaDosTiers * 25;
}

/** Uma linha do painel antes → depois. `melhor` colore o DEPOIS. */
export interface DynoRow {
  label: string;
  antes: string;
  depois: string;
  /** true = o depois melhorou; false = piorou; null = igual. */
  melhor: boolean | null;
  /** O que a linha mede, em uma frase (tooltip). */
  hint?: string;
}

/**
 * Monta as linhas do painel dyno: resistência, peso, 0–100 (com e sem nitro),
 * final (com e sem nitro), G lateral e o índice de build — os números que o
 * TUNNING pede para o jogador VER o que o dinheiro comprou, todos medidos na
 * pista (ver o cabeçalho). `antes`/`depois` são specs efetivos completos
 * (ex.: sem peças vs com peças + acerto).
 */
export function linhasDyno(
  antes: DynoStats,
  depois: DynoStats,
  ppAntes: number,
  ppDepois: number,
): DynoRow[] {
  const cmp = (a: number, b: number, maiorMelhor: boolean, epsilon = 0.005): boolean | null => {
    if (Math.abs(b - a) <= epsilon * Math.max(1, Math.abs(a))) return null;
    const subiu = b > a;
    return maiorMelhor ? subiu : !subiu;
  };
  const kmh = (ms: number) => `${(ms * 3.6).toFixed(1)} KM/H`;
  const seg = (t: number) => (t === Infinity ? 'N/A' : `${t.toFixed(2)}s`);
  const traseira = (a: number) => {
    const pct = Math.round((a - 1) * 100);
    return pct === 0 ? 'NORMAL' : pct > 0 ? `SOLTA +${pct}%` : `PRESA ${pct}%`;
  };

  return [
    {
      // hp no jogo é LATARIA (durabilidade), não potência — o rótulo
      // honesto é o mesmo que a garagem usa. "POTÊNCIA 420 PTS" no ônibus
      // ensinava errado: ele é o mais lento da frota.
      label: 'LATARIA (PV)',
      antes: `${antes.hp.toFixed(1)} PTS`,
      depois: `${depois.hp.toFixed(1)} PTS`,
      melhor: cmp(antes.hp, depois.hp, true, 0.001),
    },
    {
      label: 'PESO',
      antes: `${antes.mass.toFixed(2)} t`,
      depois: `${depois.mass.toFixed(2)} t`,
      melhor: cmp(antes.mass, depois.mass, false),
    },
    {
      label: '0–100',
      antes: seg(antes.time100),
      depois: seg(depois.time100),
      melhor: cmp(antes.time100, depois.time100, false, 0.002),
    },
    {
      label: '0–100 N2O',
      antes: seg(antes.time100Boost),
      depois: seg(depois.time100Boost),
      melhor: cmp(antes.time100Boost, depois.time100Boost, false, 0.002),
    },
    {
      label: 'FINAL',
      antes: kmh(antes.trueMaxSpeed),
      depois: kmh(depois.trueMaxSpeed),
      melhor: cmp(antes.trueMaxSpeed, depois.trueMaxSpeed, true, 0.002),
    },
    {
      label: 'FINAL N2O',
      antes: kmh(antes.boostMaxSpeed),
      depois: kmh(depois.boostMaxSpeed),
      melhor: cmp(antes.boostMaxSpeed, depois.boostMaxSpeed, true, 0.002),
    },
    {
      label: 'CURVA',
      hint: 'G lateral: o limite de curva. Já soma o grip dos pneus e da suspensão — é onde o grip aparece na pista.',
      antes: `${antes.trueLateralG.toFixed(2)} G`,
      depois: `${depois.trueLateralG.toFixed(2)} G`,
      melhor: cmp(antes.trueLateralG, depois.trueLateralG, true, 0.002),
    },
    {
      label: 'DRIFT · TOLERÂNCIA',
      hint: 'Limite de ângulo do drift. Se a traseira abrir rápido, o carro pode rodar antes.',
      antes: `${Math.round(antes.driftTolerance)}°`,
      depois: `${Math.round(depois.driftTolerance)}°`,
      melhor: cmp(antes.driftTolerance, depois.driftTolerance, true, 0.002),
    },
    {
      label: 'DRIFT · TRASEIRA',
      hint: 'Quanto a traseira sai e abre o ângulo. Solta = drift fácil de entrar; presa = difícil de entrar.',
      antes: traseira(antes.driftAngle),
      depois: traseira(depois.driftAngle),
      melhor: null,
    },
    {
      label: 'ÍNDICE',
      antes: `${ppAntes}`,
      depois: `${ppDepois}`,
      melhor: cmp(ppAntes, ppDepois, true, 0.0001),
    },
  ];
}
