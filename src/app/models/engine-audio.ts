import { vehicleAudio } from '../../../public/pvae/vehicle-audio.js';
import { VEHICLE_SPECS } from './constants';
import type { VehicleType } from './types';
import { clamp, damp, lerp, TAU } from './utils';

/**
 * Motor acústico puro do veículo do jogador.
 *
 * Assim como `daytime.ts` calcula céu e sol para o `GraphicsService`, este módulo
 * calcula a *curva do motor* — rotação, nota, filtro, carga, indução — para o
 * `AudioService` apenas escrever nos AudioParams. Não importa Angular nem Web
 * Audio (nem Three), então é determinístico e testável em Node.
 *
 * ## O problema que este módulo resolve
 *
 * A versão anterior derivava a nota de um dente-de-serra em função da *velocidade*:
 *
 *     const rpm  = Math.min(1, |speed| / 60);
 *     const gear = (rpm * N) % 1;          // 0..1 dentro da "marcha"
 *     const f    = base + gear * span + rpm * span2;
 *
 * `span` era o coeficiente dominante, então a cada volta do dente-de-serra a
 * frequência caía o `span` inteiro em um único `setTargetAtTime(τ = 0.06)` — no
 * fuoco, de ~410 Hz para ~190 Hz (2,2x, ~1360 cents) em 60 ms. Cada troca era,
 * portanto, um degrau audível ("som 1 → som 2"), não uma troca. Além disso:
 * a nota dependia só da velocidade (levantar o pé não mudava nada), a marcha
 * lenta parada era um tom fixo morto, e tudo só era atualizado quando a
 * velocidade variava mais de 0,9 m/s — congelando o som em cruzeiro.
 *
 * Aqui a nota é função de uma **rotação contínua e filtrada**, e a troca de
 * marcha é tratada como o evento físico que ela é:
 *
 *  1. a rotação sobe de `floor` até 1 dentro da marcha e cai para `floor` na
 *     troca — a queda é a relação real entre marchas, não um salto arbitrário;
 *  2. a queda é amortecida (embreagem/inércia), então a nota *desliza* para
 *     baixo em ~150 ms em vez de saltar em 60 ms;
 *  3. junto com a queda vem o **corte de torque** (o acelerador fecha na troca):
 *     o ganho mergulha e volta — é esse evento que faz o ouvido ler "trocou de
 *     marcha" em vez de "o som quebrou";
 *  4. uma parcela `lift` faz a nota acompanhar a velocidade *além* do giro, para
 *     o motor crescer de forma contínua ao longo da aceleração inteira;
 *  5. o motor é recalculado todo quadro: não existe deadband nem estado congelado.
 *
 * Todas as funções de quadro são livres de alocação (nenhum objeto, array ou
 * vetor criado por chamada).
 */

/** Formas de onda usadas pelo motor (evita depender do tipo DOM `OscillatorType`). */
export type EngineWave = 'sawtooth' | 'square' | 'triangle' | 'sine';

/** Arquétipos de motor. Cada carro aponta para um deles em `ENGINE_VOICE_BY_TYPE`. */
export type EngineVoiceId =
  | 'i4' | 'i4-modern' | 'i4-16v' | 'i4-screamer' | 'i4-turbo' | 'i4-moto'
  | 'i6-turbo' | 'v6-modern' | 'v6-prv'
  | 'v8-crossplane' | 'v8-modern' | 'v8-race' | 'v8-flatplane-tt' | 'v12'
  | 'flat4-turbo' | 'rotary-turbo' | 'diesel';

/**
 * Voz de um motor: o que o grafo de áudio precisa para soar como *aquele* motor.
 * Os valores são de projeto (não há gravação de referência), mas as proporções
 * seguem cada família real: marcha lenta baixa e muito torque embaixo nos V8
 * americanos, nota aguda e resposta rápida nos 4 cilindros de giro alto,
 * sub-grave e pouca rotação no diesel.
 */
export interface EngineVoice {
  /** Número de marchas: quantas vezes a rotação cicla de `floor` até o corte. */
  readonly gears: number;
  /** Rotação de marcha lenta, como fração do corte (0.12 ≈ 800 rpm de 6800). */
  readonly idle: number;
  /** Rotação em que a marcha cai depois da troca — é a relação entre marchas. */
  readonly floor: number;
  /** Quanto o acelerador levanta a rotação com o carro parado (blip de neutro). */
  readonly freeRev: number;
  /** Nota em marcha lenta parada (Hz do fundamental). */
  readonly hzIdle: number;
  /** Nota do corte sem o ganho de velocidade: no topo da última marcha a nota real é `hzRed * (1 + lift)`. */
  readonly hzRed: number;
  /** Quanto a nota acompanha a velocidade além do giro (0 = só giro, 0.4 = crescendo forte). */
  readonly lift: number;
  /** Forma de onda do harmônico (segundo oscilador). */
  readonly waveB: EngineWave;
  /** Ordem do harmônico em relação ao fundamental (1.5 = terça, 2 = oitava, 3 = metálico). */
  readonly ratioB: number;
  /** Ganho do harmônico relativo ao fundamental. */
  readonly mixB: number;
  /** Posição do terceiro oscilador em relação ao fundamental: 1.0 = uníssono desafinado (batimento, motor liso), 0.5 = sub-oitava (série harmônica cheia, é o que faz V8, boxer e diesel *roncarem*). */
  readonly ratioC: number;
  /** Desafinação, em cents, do terceiro oscilador. Em uníssono produz *batimento* (a irregularidade que dá vida ao motor); na sub-oitava, o rumble lento. */
  readonly detuneC: number;
  /** Ganho do parcial desafinado. */
  readonly mixC: number;
  /** Corte do passa-baixa em marcha lenta (Hz). */
  readonly cutLo: number;
  /** Corte do passa-baixa a plena carga (Hz) — é a "abertura" do som. */
  readonly cutHi: number;
  /** Frequência da ressonância, como múltiplo do fundamental (1 = peso, 2-3 = estridência). */
  readonly peakRatio: number;
  /** Ganho da ressonância (dB). */
  readonly peakDb: number;
  /** Camada de indução/ar: turbina nos turbo, ronco de admissão nos aspirados (0 = nenhuma). */
  readonly breath: number;
  /** Centro da banda de indução a plena carga (Hz). */
  readonly breathHz: number;
  /** Ganho do motor em marcha lenta. */
  readonly gainLo: number;
  /** Ganho do motor a plena carga. */
  readonly gainHi: number;
  /** Profundidade do corte de torque na troca (0 = nenhum, 1 = emudece). */
  readonly shiftCut: number;
  /** Rapidez do motor em ganhar/perder rotação (motor leve e de giro alto > pesado). */
  readonly revMult: number;
  /** Irregularidade da marcha lenta, como fração da rotação. */
  readonly lope: number;
  /** Frequência dessa irregularidade (Hz). */
  readonly lopeHz: number;
}

/** Voz base: cada arquétipo sobrescreve só o que o diferencia. */
// Filtro aberto e harmônicos com peso: medido no áudio gravado, uma fundamental
// com ressonância forte e filtro fechado concentrava 84% da energia no fundamental
// (som abafado). Motor de verdade tem a fundamental dominando, com 2ª/3ª ordens
// bem presentes — é isso que o ouvido lê como "motor" e não como "zumbido".
const BASE: EngineVoice = {
  gears: 5, idle: 0.12, floor: 0.70, freeRev: 0.30,
  hzIdle: 42, hzRed: 190, lift: 0.32,
  waveB: 'sawtooth', ratioB: 2.0, mixB: 0.50, ratioC: 1.0, detuneC: -10, mixC: 0.25,
  cutLo: 400, cutHi: 3800, peakRatio: 1.0, peakDb: 4,
  breath: 0.05, breathHz: 700,
  gainLo: 0.050, gainHi: 0.165, shiftCut: 0.45, revMult: 1.0,
  lope: 0.012, lopeHz: 7.5,
};

const v = (o: Partial<EngineVoice>): EngineVoice => ({ ...BASE, ...o });

/**
 * Paleta de motores: é aqui que mora a identidade sonora de cada carro — antes
 * eram 15 blocos `else if` quase idênticos dentro do `AudioService`.
 */
export const ENGINE_VOICES: Readonly<Record<EngineVoiceId, EngineVoice>> = {
  // 4 cilindros urbano: elástico, filtro fechado, sem cerimônia.
  i4: v({}),
  // 4 cilindros moderno: um pouco mais de giro e brilho que o urbano.
  'i4-modern': v({ hzIdle: 44, hzRed: 205, lift: 0.34, cutLo: 430, cutHi: 4300, mixB: 0.41, breathHz: 800, gainHi: 0.155, revMult: 1.1 }),
  // 4 cilindros 16v (GTI): metálico, rasgado, resposta rápida.
  'i4-16v': v({ idle: 0.13, hzIdle: 48, hzRed: 225, lift: 0.36, mixB: 0.52, mixC: 0.26, cutLo: 480, cutHi: 5000, peakRatio: 1.5, peakDb: 5, breath: 0.08, breathHz: 1000, gainHi: 0.170, revMult: 1.15, lope: 0.010, lopeHz: 8 }),
  // 4 cilindros de giro altíssimo (11.000 rpm): agudo, "abelha".
  'i4-screamer': v({ idle: 0.14, floor: 0.72, freeRev: 0.35, hzIdle: 55, hzRed: 300, lift: 0.40, mixB: 0.54, detuneC: -8, cutLo: 600, cutHi: 6000, peakRatio: 2.0, peakDb: 4, breath: 0.10, breathHz: 1100, gainLo: 0.045, gainHi: 0.140, shiftCut: 0.40, revMult: 1.25, lope: 0.008, lopeHz: 8.5 }),
  // 4 cilindros turbo central: base rouca + sopro de turbina.
  'i4-turbo': v({ idle: 0.13, floor: 0.72, hzIdle: 40, hzRed: 220, lift: 0.34, mixB: 0.50, mixC: 0.24, cutLo: 460, cutHi: 4700, peakRatio: 2.0, peakDb: 4, breath: 0.38, breathHz: 2200, gainHi: 0.150, shiftCut: 0.35, revMult: 1.1 }),
  // 4 cilindros de moto (600cc): altíssimo giro, uivo contínuo, resposta instantânea.
  'i4-moto': v({ gears: 6, idle: 0.16, floor: 0.78, freeRev: 0.45, hzIdle: 90, hzRed: 480, lift: 0.42, mixB: 0.55, detuneC: -6, cutLo: 1400, cutHi: 10000, peakRatio: 2.0, peakDb: 4, breath: 0.08, breathHz: 2400, gainLo: 0.042, gainHi: 0.130, shiftCut: 0.30, revMult: 1.5, lope: 0.008, lopeHz: 10 }),
  // 6 em linha biturbo (2JZ): liso e encorpado — harmônico de terça, como todo 6 em linha.
  'i6-turbo': v({ gears: 6, floor: 0.76, hzIdle: 40, hzRed: 230, lift: 0.34, ratioB: 1.5, mixB: 0.56, detuneC: -12, mixC: 0.30, cutLo: 460, cutHi: 4400, peakRatio: 1.5, peakDb: 5, breath: 0.35, breathHz: 1500, gainHi: 0.150, shiftCut: 0.38, revMult: 1.1 }),
  // V6 moderno: liso, giro alto, seis marchas apertadas.
  'v6-modern': v({ gears: 6, floor: 0.75, hzIdle: 42, hzRed: 235, lift: 0.36, ratioB: 1.5, mixB: 0.54, detuneC: -13, mixC: 0.28, cutLo: 460, cutHi: 4700, peakRatio: 1.5, peakDb: 5, breath: 0.14, breathHz: 1300, gainHi: 0.155, revMult: 1.15 }),
  // V6 PRV asmático (DMC-12): três marchas longas, pouca rotação, sem fôlego.
  'v6-prv': v({ gears: 3, floor: 0.60, freeRev: 0.24, hzIdle: 36, hzRed: 170, lift: 0.30, ratioB: 1.5, mixB: 0.46, ratioC: 0.5, detuneC: -18, mixC: 0.26, cutLo: 370, cutHi: 2500, peakDb: 4.5, breath: 0.05, breathHz: 600, gainLo: 0.042, gainHi: 0.120, shiftCut: 0.52, revMult: 0.8, lope: 0.016, lopeHz: 6 }),
  // V8 americano de virabrequim cruzado (1969): três marchas, giro baixo, borbulha.
  'v8-crossplane': v({ gears: 3, idle: 0.13, floor: 0.58, freeRev: 0.34, hzIdle: 30, hzRed: 180, lift: 0.28, ratioB: 1.5, mixB: 0.55, ratioC: 0.5, detuneC: -30, mixC: 0.24, cutLo: 250, cutHi: 2200, peakDb: 7, breath: 0.10, breathHz: 500, gainLo: 0.060, gainHi: 0.185, shiftCut: 0.55, revMult: 0.85, lope: 0.022, lopeHz: 5.5 }),
  // V8 moderno / polícia: grave e pesado, mas agressivo.
  'v8-modern': v({ idle: 0.13, floor: 0.68, hzIdle: 34, hzRed: 200, ratioB: 1.5, mixB: 0.51, ratioC: 0.5, detuneC: -22, mixC: 0.22, cutLo: 300, cutHi: 2700, peakDb: 6, breath: 0.12, breathHz: 700, gainLo: 0.055, gainHi: 0.170, shiftCut: 0.50, revMult: 0.95, lope: 0.018, lopeHz: 6 }),
  'v8-race': v({ gears: 6, idle: 0.128, floor: 0.73, hzIdle: 70, hzRed: 547, lift: 0,
    cutLo: 570, cutHi: 5400, peakRatio: 2, breath: 0, revMult: 1.2, shiftCut: 0.68 }),
  // V8 biturbo de virabrequim plano (F40): grito agudo, harmônico de oitava.
  'v8-flatplane-tt': v({ idle: 0.14, floor: 0.72, hzIdle: 45, hzRed: 270, lift: 0.36, mixB: 0.54, cutLo: 570, cutHi: 5500, peakRatio: 2.0, peakDb: 5, breath: 0.34, breathHz: 1900, gainHi: 0.165, shiftCut: 0.35, revMult: 1.2, lope: 0.010, lopeHz: 7 }),
  // V12: harmônico de terceira ordem, grito metálico.
  v12: v({ idle: 0.14, floor: 0.74, hzIdle: 62, hzRed: 335, lift: 0.38, ratioB: 3.0, mixB: 0.44, detuneC: -14, mixC: 0.26, cutLo: 900, cutHi: 6800, peakRatio: 3.0, peakDb: 3.5, breath: 0.12, breathHz: 1600, gainHi: 0.140, shiftCut: 0.38, revMult: 1.2, lope: 0.009, lopeHz: 7.5 }),
  // Boxer 4 turbo (rally): rumble assimétrico com sopro.
  'flat4-turbo': v({ idle: 0.13, floor: 0.70, hzIdle: 38, hzRed: 200, lift: 0.34, waveB: 'square', ratioB: 1.5, mixB: 0.49, ratioC: 0.5, detuneC: -25, mixC: 0.24, cutLo: 340, cutHi: 3200, peakDb: 7, breath: 0.30, breathHz: 1600, gainHi: 0.155, revMult: 1.1, lope: 0.014, lopeHz: 6.5 }),
  'rotary-turbo': v({ gears: 5, hzIdle: 32, hzRed: 267, lift: 0, waveB: 'triangle', ratioB: 3, mixB: 0.52,
    cutLo: 510, cutHi: 5600, peakRatio: 2, peakDb: 4, breath: 0.12, breathHz: 2400, revMult: 1.2 }),
  // Diesel pesado: pouca rotação, muita ressonância grave, seis marchas longas.
  diesel: v({ gears: 6, idle: 0.10, floor: 0.66, freeRev: 0.14, hzIdle: 22, hzRed: 105, lift: 0.30, waveB: 'square', ratioB: 1.5, mixB: 0.57, ratioC: 0.5, detuneC: -70, mixC: 0.26, cutLo: 190, cutHi: 1200, peakDb: 7, breath: 0.20, breathHz: 300, gainLo: 0.075, gainHi: 0.200, shiftCut: 0.55, revMult: 0.55, lope: 0.018, lopeHz: 5 }),
};

/** Qual arquétipo é cada veículo. */
export const ENGINE_VOICE_BY_TYPE: Readonly<Record<VehicleType, EngineVoiceId>> = Object.fromEntries(
  Object.entries(vehicleAudio).map(([id, entry]) => [id, entry.voice]),
) as Record<VehicleType, EngineVoiceId>;

/** Voz do veículo. Qualquer tipo desconhecido cai no 4 cilindros genérico. */
export function voiceOf(type: VehicleType): EngineVoice {
  return ENGINE_VOICES[ENGINE_VOICE_BY_TYPE[type]] || ENGINE_VOICES.i4;
}

/**
 * Estado dinâmico do motor + saída do quadro. Os campos de saída estão
 * exatamente nas unidades que o grafo de áudio consome (Hz, Hz, ganho linear),
 * então o `AudioService` escreve sem recalcular nada. Uma única instância é
 * mantida pelo serviço — não há estado em módulo (o que manteria dois carros
 * dividindo o mesmo motor).
 */
export interface EngineSample {
  // --- estado (persiste entre quadros) ---
  /** Rotação normalizada: `idle` parado, 1 no corte. */
  revs: number;
  /** Carga (acelerador) suavizada, 0..1. */
  load: number;
  /** Intensidade da camada de indução, 0..1 (multiplicar por `ENGINE_BREATH_GAIN`). */
  breath: number;
  /** Envelope do corte de torque da troca: 1 na troca, cai para 0. */
  shifting: number;
  /** Marcha engatada (só para detectar a troca; -1 = ainda não leu). */
  gear: number;
  /** Fase da irregularidade de marcha lenta (rad). */
  lopePhase: number;
  // --- saída do quadro ---
  /** Fundamental (Hz). */
  f0: number;
  /** Corte do passa-baixa (Hz). */
  cutoff: number;
  /** Ganho do motor (linear, já com o corte de torque). */
  gain: number;
  /** Centro da banda de indução (Hz). */
  breathHz: number;
  /** Frequência da ressonância (Hz). */
  peakHz: number;
}

// Constantes de resposta (1/s). O modelo é dono da *forma* da curva; o serviço
// aplica só uma suavização curta por cima, para absorver o jitter do quadro.
const K_UP = 11;          // giro subindo (resposta ao acelerador)
const K_DOWN = 5.5;       // giro caindo por inércia
const K_SHIFT = 7.5;      // giro caindo durante a troca (embreagem / rev-match)
const K_LOAD_UP = 9;      // acelerador abrindo
const K_LOAD_DOWN = 5;    // acelerador fechando (freio-motor segura um pouco)
const K_SPOOL = 2.5;      // turbina ganhando pressão (~400 ms)
const K_RELEASE = 6;      // pressão caindo ao aliviar
const SHIFT_TAU = 0.055;  // ~165 ms de corte de torque
const SHIFT_HYST = 0.03;  // histerese da troca, em fração de marcha (evita tremer na fronteira)
const BREATH_GAIN = 0.06;
const LEVEL = 0.38;

/** Escala da camada de indução para unidades do grafo de áudio. */
export const ENGINE_BREATH_GAIN = BREATH_GAIN;

/** Faixa audível aceita para a fundamental, para nunca escrever valor absurdo no oscilador. */
export const ENGINE_HZ_MIN = 18;
export const ENGINE_HZ_MAX = 6000;

/** Uma amostra do motor, pronta para uso pelo serviço. */
export function makeEngineSample(): EngineSample {
  return {
    revs: 0, load: 0, breath: 0, shifting: 0, gear: -1, lopePhase: 0,
    f0: 0, cutoff: 0, gain: 0, breathHz: 0, peakHz: 0,
  };
}

/** Estado inicial do motor: usar na troca de veículo, para não haver estalo. */
export function resetEngineSample(out: EngineSample, voice: EngineVoice): EngineSample {
  out.revs = voice.idle;
  out.load = 0;
  out.breath = 0;
  out.shifting = 0;
  out.gear = -1;
  out.lopePhase = 0;
  out.f0 = voice.hzIdle;
  out.cutoff = voice.cutLo;
  out.gain = 0;
  out.breathHz = voice.breathHz;
  out.peakHz = voice.hzIdle * voice.peakRatio;
  return out;
}

/**
 * Avança o motor um quadro e escreve o resultado em `out`.
 *
 * `dt` é o passo real do quadro. Os amortecimentos são exponenciais, então o
 * modelo é estável com passos grandes; o passo é limitado só por segurança.
 */
export function sampleEngine(
  voice: EngineVoice,
  maxSpeed: number,
  dt: number,
  speed: number,
  throttle: number,
  driving: boolean,
  out: EngineSample,
): EngineSample {
  const step = dt > 0 ? (dt < 0.1 ? dt : 0.1) : 1 / 60;

  // --- caixa de marchas: velocidade → posição contínua na marcha -------------
  const sp = clamp(Math.abs(speed) / (maxSpeed > 1 ? maxSpeed : 1), 0, 1.35);
  const gears = voice.gears;
  const gearPos = Math.min(sp * gears, gears);         // sp=1 fica no topo da última marcha
  const gearIdx = clamp(Math.floor(gearPos), 0, gears - 1);
  const inGear = Math.min(1, gearPos - gearIdx);       // 0..1 dentro da marcha

  // A rotação sobe de `idle` (primeira marcha, saindo da imobilidade) ou de
  // `floor` (as demais, já rodando) até o corte.
  const lo = gearIdx === 0 ? voice.idle : voice.floor;
  const revsGear = lo + inGear * (1 - lo);
  // Parado, o acelerador levanta a rotação sozinho (blip de neutro).
  const thr = clamp(throttle, 0, 1);
  const revsFree = voice.idle + thr * voice.freeRev;
  const revsTarget = driving && revsFree > revsGear ? revsFree : revsGear;

  // --- troca de marcha: evento com histerese, não salto de frequência --------
  if (out.gear < 0) {
    out.gear = gearIdx;
  } else if (gearIdx > out.gear && gearPos >= out.gear + 1 + SHIFT_HYST) {
    out.gear = gearIdx;
    out.shifting = 1;
  } else if (gearIdx < out.gear && gearPos <= out.gear - SHIFT_HYST) {
    out.gear = gearIdx;
    out.shifting = 1;
  }

  // --- rotação: amortecimento assimétrico (sobe rápido, cai por inércia) -----
  const k = revsTarget > out.revs ? K_UP * voice.revMult
    : (out.shifting > 0.01 ? K_SHIFT : K_DOWN * voice.revMult);
  out.revs = damp(out.revs, revsTarget, k, step);

  // --- carga (acelerador) ----------------------------------------------------
  const loadTarget = driving ? thr : 0;
  out.load = damp(out.load, loadTarget, loadTarget > out.load ? K_LOAD_UP : K_LOAD_DOWN, step);

  // --- irregularidade da marcha lenta: parado não é um tom morto -------------
  out.lopePhase += step * voice.lopeHz * TAU;
  if (out.lopePhase > TAU) out.lopePhase -= TAU;
  const lopeAmt = voice.lope * clamp(1 - sp * 12, 0, 1) * clamp(1 - out.load * 1.5, 0, 1);
  const revs = clamp(out.revs + Math.sin(out.lopePhase) * lopeAmt, 0, 1.2);

  // --- corte de torque da troca: cai na hora, volta em ~3 tau ----------------
  out.shifting = out.shifting > 0.001 ? out.shifting * Math.exp(-step / SHIFT_TAU) : 0;

  // --- nota: giro (com as trocas reais) + parcela que acompanha a velocidade -
  const revLine = (revs - voice.idle) / (1 - voice.idle);   // 0 em marcha lenta
  out.f0 = lerp(voice.hzIdle, voice.hzRed, clamp(revLine, 0, 1)) * (1 + voice.lift * Math.min(sp, 1));

  // --- filtro: abre com carga e com giro -------------------------------------
  out.cutoff = lerp(voice.cutLo, voice.cutHi, clamp(0.4 * revs + 0.6 * out.load, 0, 1));

  // --- ganho: marcha lenta → plena carga, com o corte de torque por cima -----
  const drive = clamp(0.5 * revs + 0.5 * out.load, 0, 1);
  out.gain = driving
    ? (voice.gainLo + (voice.gainHi - voice.gainLo) * drive) * (1 - voice.shiftCut * clamp(out.shifting, 0, 1)) * LEVEL
    : 0;

  // --- indução/turbina: sopra com carga e giro, com atraso de turbina --------
  const spool = voice.breath * out.load * clamp((revs - 0.25) / 0.75, 0, 1);
  out.breath = damp(out.breath, spool, spool > out.breath ? K_SPOOL : K_RELEASE, step);
  out.breathHz = voice.breathHz * (0.45 + 0.55 * clamp(revs, 0, 1));

  // --- ressonância: acompanha a nota (peso no V8, estridência no V12) --------
  out.peakHz = clamp(out.f0 * voice.peakRatio, 40, 8000);

  return out;
}

/** Velocidade máxima do veículo, que define onde fica o corte de giro. */
export function maxSpeedOf(type: VehicleType): number {
  return VEHICLE_SPECS[type].maxSpeed;
}
