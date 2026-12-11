import { clamp, lerp } from './utils';

/**
 * Relógio do jogo: uma única fonte de verdade para hora, céu, iluminação e horário
 * de pico. Gráficos, HUD e tráfego leem daqui — nada de duplicar tabelas de cor ou
 * de densidade em cada serviço.
 *
 * A hora é sempre um número em [0, 24). CONFIG.DAY_LENGTH segundos reais = 24 h de jogo.
 */

export interface SkyKey {
  h: number;      // hora do keyframe
  top: number;    // cor do zênite
  bot: number;    // cor do horizonte (é ela que dá o sunset)
  sun: number;    // cor da luz direcional
  i: number;      // intensidade do sol
  amb: number;    // intensidade do hemisférico
  fogN: number;
  fogF: number;
  n: number;      // fator de noite (0 dia … 1 noite) — acende faróis e janelas
  gnd: number;    // cor do chão do hemisférico (preenchimento vindo de baixo)
}

/**
 * Keyframes em ordem crescente de hora. A interpolação é circular: depois do último
 * volta ao primeiro somando 24 h, então madrugada e noite ligam sem salto.
 */
const SKY_KEYS_LEGACY: readonly SkyKey[] = [
  { h: 0.0,  top: 0x05070f, bot: 0x0b1020, sun: 0x33406b, i: 0.10, amb: 0.45, fogN: 50,  fogF: 165, n: 1.00, gnd: 0x4a5670 },
  { h: 4.8,  top: 0x10203f, bot: 0x3a3560, sun: 0x4a5688, i: 0.16, amb: 0.50, fogN: 60,  fogF: 182, n: 0.92, gnd: 0x4a5670 },
  { h: 6.0,  top: 0x2f5a8f, bot: 0xff9e6b, sun: 0xffb27a, i: 0.55, amb: 0.56, fogN: 80,  fogF: 212, n: 0.55, gnd: 0x4a5670 },
  { h: 7.0,  top: 0x5b93c9, bot: 0xffc79a, sun: 0xffd3ac, i: 1.05, amb: 0.80, fogN: 96,  fogF: 250, n: 0.18, gnd: 0x4a5670 },
  { h: 9.0,  top: 0x77bced, bot: 0xd8ecff, sun: 0xfff3e0, i: 1.45, amb: 1.05, fogN: 120, fogF: 300, n: 0.00, gnd: 0x4a5670 },
  { h: 12.0, top: 0x5fb0f0, bot: 0xcfe9ff, sun: 0xfffaf0, i: 1.48, amb: 1.06, fogN: 130, fogF: 320, n: 0.00, gnd: 0x4a5670 },
  { h: 15.5, top: 0x6fb6ea, bot: 0xe4e9f2, sun: 0xfff0d8, i: 1.32, amb: 0.96, fogN: 125, fogF: 310, n: 0.00, gnd: 0x4a5670 },
  { h: 17.6, top: 0x6a9fd8, bot: 0xff9c60, sun: 0xffa470, i: 1.15, amb: 0.85, fogN: 105, fogF: 265, n: 0.06, gnd: 0x4a5670 },
  { h: 18.6, top: 0x3f5f9e, bot: 0xff6038, sun: 0xff7444, i: 0.75, amb: 0.66, fogN: 88,  fogF: 230, n: 0.34, gnd: 0x4a5670 },
  { h: 19.4, top: 0x22315f, bot: 0xff4d5e, sun: 0xd0567a, i: 0.35, amb: 0.48, fogN: 72,  fogF: 200, n: 0.62, gnd: 0x4a5670 },
  { h: 20.3, top: 0x101a3a, bot: 0x5a2a55, sun: 0x6e6bab, i: 0.15, amb: 0.33, fogN: 60,  fogF: 182, n: 0.88, gnd: 0x4a5670 },
  { h: 21.5, top: 0x070a18, bot: 0x0b1020, sun: 0x33406b, i: 0.12, amb: 0.45, fogN: 55,  fogF: 175, n: 1.00, gnd: 0x4a5670 },
];

export const LIGHT_V2: boolean = typeof localStorage === 'undefined' || localStorage.getItem('light') !== '0';

const SKY_KEYS_V2: readonly SkyKey[] = [
  { ...SKY_KEYS_LEGACY[0], gnd: 0x66728c },
  { ...SKY_KEYS_LEGACY[1], gnd: 0x66728c },
  { ...SKY_KEYS_LEGACY[2], gnd: 0x66728c },
  { h: 7.0,  top: 0x4a86c6, bot: 0xffc79a, sun: 0xffd0a2, i: 1.18, amb: 0.90, fogN: 96,  fogF: 250, n: 0.18, gnd: 0x66728c },
  { h: 9.0,  top: 0x4f9fe8, bot: 0xcfe9ff, sun: 0xffeed6, i: 1.70, amb: 1.17, fogN: 120, fogF: 300, n: 0.00, gnd: 0x66728c },
  { h: 12.0, top: 0x2f86dd, bot: 0xc6e6ff, sun: 0xfff3dc, i: 1.76, amb: 1.20, fogN: 130, fogF: 320, n: 0.00, gnd: 0x66728c },
  { h: 15.5, top: 0x4a9be4, bot: 0xdcebf7, sun: 0xffebd0, i: 1.58, amb: 1.10, fogN: 125, fogF: 310, n: 0.00, gnd: 0x4e7d86 },
  { h: 17.6, top: 0x6a9fd8, bot: 0xff9658, sun: 0xffc4a0, i: 1.45, amb: 1.12, fogN: 105, fogF: 265, n: 0.06, gnd: 0x81788c },
  { ...SKY_KEYS_LEGACY[8], gnd: 0x6a4f9c },
  { ...SKY_KEYS_LEGACY[9], gnd: 0x4f4a8f },
  { ...SKY_KEYS_LEGACY[10], gnd: 0x4a5a86 },
  { ...SKY_KEYS_LEGACY[11], gnd: 0x66728c },
];

export const SKY_KEYS: readonly SkyKey[] = LIGHT_V2 ? SKY_KEYS_V2 : SKY_KEYS_LEGACY;

/** Estado do céu já interpolado. Reaproveitado a cada quadro, sem alocar. */
export interface SkySample {
  topR: number; topG: number; topB: number;
  botR: number; botG: number; botB: number;
  sunR: number; sunG: number; sunB: number;
  i: number; amb: number; fogN: number; fogF: number; night: number;
  gndR: number; gndG: number; gndB: number;
}

export function makeSkySample(): SkySample {
  return {
    topR: 0, topG: 0, topB: 0, botR: 0, botG: 0, botB: 0,
    sunR: 0, sunG: 0, sunB: 0, i: 1, amb: 1, fogN: 100, fogF: 300, night: 0,
    gndR: 0, gndG: 0, gndB: 0,
  };
}

const ch = (hex: number, shift: number) => ((hex >> shift) & 0xff) / 255;

const _keyPairOut = { a: SKY_KEYS[0], b: SKY_KEYS[0], f: 0 };
/** Índice do keyframe anterior e a fração até o próximo, com volta em 24 h. */
function keyPair(hour: number) {
  const h = ((hour % 24) + 24) % 24;
  let k = SKY_KEYS.length - 1;
  for (let i = 0; i < SKY_KEYS.length; i++) {
    if (SKY_KEYS[i].h > h) { k = i - 1; break; }
  }
  if (k < 0) k = SKY_KEYS.length - 1;                       // antes do primeiro: vem do último
  const a = SKY_KEYS[k];
  const b = SKY_KEYS[(k + 1) % SKY_KEYS.length];
  let span = b.h - a.h;
  if (span <= 0) span += 24;
  let d = h - a.h;
  if (d < 0) d += 24;

  _keyPairOut.a = a;
  _keyPairOut.b = b;
  _keyPairOut.f = span > 0 ? clamp(d / span, 0, 1) : 0;
  return _keyPairOut;
}

/** Amostra o céu na hora dada, escrevendo em `out` (sem alocação por quadro). */
export function sampleSky(hour: number, out: SkySample): SkySample {
  const { a, b, f } = keyPair(hour);
  out.topR = lerp(ch(a.top, 16), ch(b.top, 16), f);
  out.topG = lerp(ch(a.top, 8), ch(b.top, 8), f);
  out.topB = lerp(ch(a.top, 0), ch(b.top, 0), f);
  out.botR = lerp(ch(a.bot, 16), ch(b.bot, 16), f);
  out.botG = lerp(ch(a.bot, 8), ch(b.bot, 8), f);
  out.botB = lerp(ch(a.bot, 0), ch(b.bot, 0), f);
  out.sunR = lerp(ch(a.sun, 16), ch(b.sun, 16), f);
  out.sunG = lerp(ch(a.sun, 8), ch(b.sun, 8), f);
  out.sunB = lerp(ch(a.sun, 0), ch(b.sun, 0), f);
  out.gndR = lerp(ch(a.gnd, 16), ch(b.gnd, 16), f);
  out.gndG = lerp(ch(a.gnd, 8), ch(b.gnd, 8), f);
  out.gndB = lerp(ch(a.gnd, 0), ch(b.gnd, 0), f);
  out.i = lerp(a.i, b.i, f);
  out.amb = lerp(a.amb, b.amb, f);
  out.fogN = lerp(a.fogN, b.fogN, f);
  out.fogF = lerp(a.fogF, b.fogF, f);
  out.night = lerp(a.n, b.n, f);
  return out;
}

/** Fator de noite isolado (faróis, janelas acesas, postes). */
export const GOLDEN_HOUR = 17.6;
const GOLDEN_SPAN = 1.8;

export function goldenAmount(hour: number): number {
  const d = Math.abs(hour - GOLDEN_HOUR);
  return d >= GOLDEN_SPAN ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / GOLDEN_SPAN);
}

export function nightAmount(hour: number): number {
  const { a, b, f } = keyPair(hour);
  return lerp(a.n, b.n, f);
}

export const SUNRISE = 6.0;
export const SUNSET = 18.6;

const SUN_Y_FLOOR = 0.42;
const SUN_Y_NOON = 0.64;

/**
 * Direção DE ONDE vem a luz, normalizada. O sol descreve um arco de leste (+x) a
 * oeste (−x) entre SUNRISE e SUNSET; fora disso é a lua, no arco complementar.
 *
 * Na luz nova a elevação fica entre ~20° (rente ao horizonte, piso) e 47° (meio-dia);
 * a câmera de sombra tem ±88 m, então o piso evita sombra mais longa que a caixa.
 * Na luz antiga (`light=0`) a altura é limitada a 0,42 ≈ 23° pelo mesmo motivo (caixa de ±60 m).
 */
export function sunDir(hour: number, out: { x: number; y: number; z: number }) {
  const h = ((hour % 24) + 24) % 24;
  const day = h >= SUNRISE && h <= SUNSET;
  const t = day
    ? (h - SUNRISE) / (SUNSET - SUNRISE)
    : ((h < SUNRISE ? h + 24 : h) - SUNSET) / (24 - (SUNSET - SUNRISE));
  const a = Math.PI * t;
  const x = Math.cos(a) * (day ? 1 : -1);
  const y = LIGHT_V2
    ? SUN_Y_FLOOR + (SUN_Y_NOON - SUN_Y_FLOOR) * Math.sin(a)
    : Math.max(Math.sin(a), 0.42);
  const z = 0.6;
  const len = Math.hypot(x, y, z) || 1;
  out.x = x / len; out.y = y / len; out.z = z / len;
  return out;
}

export interface SkyBodyDir { x: number; y: number; z: number; }

/** Inclinação fixa do arco para +z, o lado que a câmera iso vê: o sol nasce a leste e se põe a oeste. */
const SKY_ARC_Z = 0.40;

/** Elevação aparente dos astros: rasante no nascer/pôr, ~17° no alto. */
const SKY_ELEV_MIN = (4 * Math.PI) / 180;
const SKY_ELEV_MAX = (17 * Math.PI) / 180;
const DAY_SPAN = SUNSET - SUNRISE;
const NIGHT_SPAN = 24 - DAY_SPAN;

const arcElevation = (arc: number): number =>
  SKY_ELEV_MIN + (SKY_ELEV_MAX - SKY_ELEV_MIN) * Math.sin(arc);

/** Escreve `out` a partir do ângulo do arco (0 = leste, π = oeste) e da elevação em radianos. */
function writeBody(out: SkyBodyDir, arc: number, elev: number): void {
  const ce = Math.cos(elev);
  const hx = Math.cos(arc);
  const hl = Math.hypot(hx, SKY_ARC_Z) || 1;
  out.x = (hx / hl) * ce;
  out.y = Math.sin(elev);
  out.z = (SKY_ARC_Z / hl) * ce;
}

/**
 * Posição APARENTE do sol e da lua no céu, em coordenadas do mundo (normalizadas).
 *
 * É independente de `sunDir()`: aquela é a direção da LUZ direcional, que tem piso de
 * elevação para a caixa de sombra. Aqui os astros seguem um arco visual de 4° a 17°,
 * que é o que cabe no enquadramento da câmera de 3ª pessoa — e o sol nasce a leste e
 * se põe a oeste, como se espera ver no céu.
 *
 * A lua usa o arco complementar: nasce quando o sol se põe e se põe quando o sol nasce.
 */
export function skyBodyDirs(hour: number, sun: SkyBodyDir, moon: SkyBodyDir): void {
  const h = ((hour % 24) + 24) % 24;
  // O arco do sol continua para fora de [0,1]: à noite ele fica abaixo do horizonte
  // (sin negativo), em vez de reaparecer no lado errado.
  const dayT = (h - SUNRISE) / DAY_SPAN;
  const nightT = (h >= SUNSET ? h - SUNSET : h + 24 - SUNSET) / NIGHT_SPAN;

  const sunArc = Math.PI * dayT;
  const moonArc = Math.PI * nightT;
  writeBody(sun, sunArc, arcElevation(sunArc));
  writeBody(moon, moonArc, arcElevation(moonArc));
}

let _lastClockTime = -1;
let _lastClockStr = '';

/** HH:MM a partir da hora fracionária. */
export function clockText(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  const hh = Math.floor(h);
  const mm = Math.floor((h - hh) * 60);
  const minKey = hh * 60 + mm;

  if (minKey !== _lastClockTime) {
    _lastClockTime = minKey;
    _lastClockStr = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  }
  return _lastClockStr;
}

export type DaySegment = 'MADRUGADA' | 'AMANHECER' | 'MANHÃ' | 'MEIO-DIA' | 'TARDE' | 'PÔR DO SOL' | 'ANOITECER' | 'NOITE';

const SEGMENTS: readonly { upto: number; name: DaySegment }[] = [
  { upto: 5.0,  name: 'MADRUGADA' },
  { upto: 7.0,  name: 'AMANHECER' },
  { upto: 11.0, name: 'MANHÃ' },
  { upto: 14.0, name: 'MEIO-DIA' },
  { upto: 17.3, name: 'TARDE' },
  { upto: 19.0, name: 'PÔR DO SOL' },
  { upto: 20.6, name: 'ANOITECER' },
  { upto: 24.0, name: 'NOITE' },
];

export function daySegment(hour: number): DaySegment {
  const h = ((hour % 24) + 24) % 24;
  for (const s of SEGMENTS) if (h < s.upto) return s.name;
  return 'NOITE';
}

const gauss = (h: number, c: number, w: number) => {
  const u = (h - c) / w;
  return Math.exp(-(u * u));
};

/** Rampa suave (smoothstep) de a até b. */
const ramp = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * Intensidade do trânsito em [0, 1].
 *
 * base   — atividade diurna: sobe entre 5h30 e 7h, cai entre 20h e 22h.
 * picos  — três gaussianas: ida ao trabalho/escola (~7h50), volta para casa (~17h50)
 *          e um repique de almoço (~12h10). Larguras em horas (desvio da gaussiana).
 *
 * Os centros seguem o padrão de pico observado em metrópoles: a ponta da manhã é
 * mais estreita (todo mundo tem a mesma hora de entrada) e a da tarde mais larga
 * (a saída se espalha entre 17h e 19h30).
 */
export function rushFactor(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  const base = 0.08 + 0.42 * ramp(h, 5.5, 7.0) * (1 - ramp(h, 20.0, 22.0));
  const peaks = 0.55 * gauss(h, 7.9, 1.05) + 0.52 * gauss(h, 17.9, 1.25) + 0.18 * gauss(h, 12.2, 0.90);
  return clamp(base + peaks, 0, 1);
}

export type RushLabel = 'PICO' | 'INTENSO' | 'MODERADO' | 'LIVRE';

export function rushLabel(rush: number): RushLabel {
  if (rush >= 0.82) return 'PICO';
  if (rush >= 0.60) return 'INTENSO';
  if (rush >= 0.32) return 'MODERADO';
  return 'LIVRE';
}
