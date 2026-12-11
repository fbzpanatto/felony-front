import { Pt, Pt3, StylizedRigSpec, StylizedWheelSlot } from '../types';
import { cubicSamples, profileTopAt } from '../kit';
import { WheelArch, WheelArchStyle, wheelArches } from '../arches';

export const TOP_COLS = 34;
const BASE_STATIONS = 64;
const END_STATIONS = 10;
const MIN_STATION_GAP = 0.008;
const CAP_SHARE = 0.90;
const FACE_REACH = 0.72;
const SHOULDER_SHARE = 0.86;
const FLARE_REACH_Z = 1.75;
const FLARE_REACH_Y = 1.6;
const NORMAL_DZ = 0.01;
const NORMAL_DU = 0.008;
const NORMAL_DY = 0.006;
const SIDE_STEP = 0.03;
const FOLD_RADIUS = 0.004;
const FOLD_FADE = 0.3;
const FOLD_SAMPLES = [-0.04, -0.012, -0.004, 0, 0.004, 0.012, 0.04];
const RIDGE_SAMPLES = [-2, -1, -0.5, 0, 0.5, 1, 2];
const TUMBLE_STEPS = 16;

export interface HullDome {
  halfWidth: number;
  height: number;
  frontZ: number;
  rearZ: number;
}

/** Vinco ao longo da lateral: `amp` positivo ressalta e negativo cava. */
export interface HullRidge {
  y: number;
  amp: number;
  sigma: number;
}

/** Vinco ao longo do capô, à distância `x` do eixo. */
export interface HullCrease {
  x: number;
  amp: number;
  sigma: number;
  rearZ: number;
  frontZ: number;
}

/**
 * Dobra da chapa: dois planos que se encontram numa linha viva, ao contrário da
 * bolha suave de `ridges`. `at` é a altura na lateral e a distância do eixo no topo;
 * `slope` inclina a linha ao longo de z; `reachA` e `reachB` são os alcances para
 * cada lado (acima e abaixo, ou para dentro e para fora).
 */
export interface HullFold {
  at: number;
  slope?: number;
  amp: number;
  reachA: number;
  reachB: number;
  zFrom: number;
  zTo: number;
  fade?: number;
}

/** A seção estreita acima de `y`: lateral e topo inclinam juntos até a cabine, sem degrau. */
export interface HullTumble {
  y: number;
  slope: number;
}

export interface HullShape {
  noseInset: number;
  frontFlare: number;
  rearFlare: number;
  ridges: readonly HullRidge[];
  sideFolds?: readonly HullFold[];
  topFolds?: readonly HullFold[];
  hoodCrease?: HullCrease;
  tumble?: HullTumble;
  powerUp: number;
  powerLow: number;
  noseLen: number;
  nosePower: number;
  widthNoseLen: number;
  widthNosePower: number;
  tailLen: number;
  tailPower: number;
  tailWidthPower?: number;
  rockerY: number;
  sectionBottom: number;
  linerX: number;
  archStyle: WheelArchStyle;
  dome?: HullDome;
  topLine(rearZ: number, noseZ: number): Pt[];
  widthLine(hw: number, rearZ: number, noseZ: number): Pt[];
  centerLine(rearZ: number, noseZ: number): Pt[];
}

export interface Hull {
  shape: HullShape;
  spec: StylizedRigSpec;
  half: number;
  hw: number;
  noseZ: number;
  rearZ: number;
  roof: number;
  arches: WheelArch[];
  topLine: Pt[];
  widthLine: Pt[];
  centerLine: Pt[];
}

export function lineAt(line: readonly Pt[], z: number): number {
  if (z <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) {
    if (z <= line[i][0]) {
      const [z0, y0] = line[i - 1];
      const [z1, y1] = line[i];
      return y0 + ((y1 - y0) * (z - z0)) / Math.max(1e-9, z1 - z0);
    }
  }
  return line[line.length - 1][1];
}

/** Encadeia trechos de bézier cúbica numa polilinha. */
export function bezierLine(start: Pt, ...spans: readonly (readonly [Pt, Pt, Pt])[]): Pt[] {
  const out: Pt[] = [start];
  let from = start;
  for (const [c1, c2, to] of spans) {
    out.push(...cubicSamples(from, c1, c2, to, 8));
    from = to;
  }
  return out;
}

export function hullFor(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[], shape: HullShape): Hull {
  const half = spec.len / 2;
  const noseZ = half - shape.noseInset;
  const rearZ = -noseZ;
  const hw = spec.wid / 2;
  return {
    shape,
    spec,
    half,
    hw,
    noseZ,
    rearZ,
    roof: spec.hgt,
    arches: wheelArches(slots, shape.rockerY, shape.archStyle),
    topLine: shape.topLine(rearZ, noseZ),
    widthLine: shape.widthLine(hw, rearZ, noseZ),
    centerLine: shape.centerLine(rearZ, noseZ),
  };
}

function closure(u: number, power: number): number {
  const t = Math.min(1, Math.max(0, u));
  return Math.pow(1 - Math.pow(t, power), 1 / power);
}

interface Section {
  width: number;
  center: number;
  up: number;
  low: number;
}

export function sectionAt(h: Hull, z: number): Section {
  const s = h.shape;
  const tailU = ((h.rearZ + s.tailLen) - z) / s.tailLen;
  const tail = closure(tailU, s.tailPower);
  const heightEnd = z >= 0 ? closure((z - (h.noseZ - s.noseLen)) / s.noseLen, s.nosePower) : tail;
  const widthEnd = z >= 0 ? closure((z - (h.noseZ - s.widthNoseLen)) / s.widthNoseLen, s.widthNosePower) : closure(tailU, s.tailWidthPower ?? s.tailPower);
  const center = lineAt(h.centerLine, z);
  return {
    width: Math.max(1e-3, lineAt(h.widthLine, z) * widthEnd),
    center,
    up: Math.max(1e-3, (lineAt(h.topLine, z) - center) * heightEnd),
    low: Math.max(1e-3, (center - s.sectionBottom) * heightEnd),
  };
}

/** Bolha do para-lama: alarga a lateral em volta de cada caixa de roda. */
function flareAt(h: Hull, z: number, y: number): number {
  let best = 0;
  for (const arch of h.arches) {
    if (arch.side !== 1) continue;
    const dz = (z - arch.z) / (arch.rx * FLARE_REACH_Z);
    const dy = (y - arch.cy) / (arch.ry * FLARE_REACH_Y);
    const r = dz * dz + dy * dy;
    if (r >= 1) continue;
    const t = 1 - r;
    best = Math.max(best, (arch.z > 0 ? h.shape.frontFlare : h.shape.rearFlare) * t * t * (3 - 2 * t));
  }
  return best;
}

function foldLine(fold: HullFold, z: number): number {
  return fold.at + (fold.slope ?? 0) * z;
}

function foldAt(fold: HullFold, z: number, v: number): number {
  if (z <= fold.zFrom || z >= fold.zTo) return 0;
  const d = v - foldLine(fold, z);
  const reach = d >= 0 ? fold.reachA : fold.reachB;
  const u = Math.min(1, (Math.hypot(d, FOLD_RADIUS) - FOLD_RADIUS) / reach);
  const fade = Math.min(1, Math.min(z - fold.zFrom, fold.zTo - z) / (fold.fade ?? FOLD_FADE));
  return fold.amp * (1 - u) * (1 - u) * fade * fade * (3 - 2 * fade);
}

function sideOffset(h: Hull, z: number, y: number): number {
  let offset = flareAt(h, z, y);
  for (const ridge of h.shape.ridges) {
    const d = (y - ridge.y) / ridge.sigma;
    offset += ridge.amp * Math.exp(-d * d);
  }
  for (const fold of h.shape.sideFolds ?? []) offset += foldAt(fold, z, y);
  return offset;
}

function tumbleAt(h: Hull, y: number): number {
  const tumble = h.shape.tumble;
  return tumble ? 1 - tumble.slope * Math.max(0, y - tumble.y) : 1;
}

function sectionTop(h: Hull, s: Section, x: number): number {
  const t = Math.min(1, Math.abs(x) / s.width);
  return s.center + s.up * Math.pow(1 - Math.pow(t, h.shape.powerUp), 1 / h.shape.powerUp);
}

/** Topo da seção estreitada: a largura depende da altura, então a altura sai por bisseção. */
function tumbledTop(h: Hull, s: Section, x: number): number {
  if (!h.shape.tumble) return sectionTop(h, s, x);
  let lo = s.center;
  let hi = s.center + s.up;
  for (let i = 0; i < TUMBLE_STEPS; i++) {
    const mid = (lo + hi) / 2;
    if (sectionTop(h, s, x / tumbleAt(h, mid)) > mid) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Meia largura externa da carroceria na altura y. */
export function hullX(h: Hull, z: number, y: number): number {
  const s = sectionAt(h, z);
  const dy = y - s.center;
  const up = dy >= 0;
  const power = up ? h.shape.powerUp : h.shape.powerLow;
  const t = Math.min(1, Math.abs(dy) / (up ? s.up : s.low));
  const base = s.width * Math.pow(1 - Math.pow(t, power), 1 / power);
  return (base + sideOffset(h, z, y) * Math.pow(base / s.width, 4)) * tumbleAt(h, y);
}

function domeAt(h: Hull, z: number, x: number): number {
  const dome = h.shape.dome;
  if (!dome) return 0;
  const u = Math.abs(x) / dome.halfWidth;
  if (u >= 1 || z <= dome.rearZ || z >= dome.frontZ) return 0;
  const zu = Math.min(1, Math.min(z - dome.rearZ, dome.frontZ - z) / 0.28);
  const edge = 1 - u * u * u * u;
  return dome.height * edge * edge * zu * zu * (3 - 2 * zu);
}

function creaseAt(h: Hull, z: number, x: number): number {
  let offset = 0;
  for (const fold of h.shape.topFolds ?? []) offset += foldAt(fold, z, Math.abs(x));
  const crease = h.shape.hoodCrease;
  if (!crease || z <= crease.rearZ || z >= crease.frontZ) return offset;
  const d = (Math.abs(x) - crease.x) / crease.sigma;
  const fade = Math.min(1, Math.min(z - crease.rearZ, crease.frontZ - z) / 0.2);
  return offset + crease.amp * Math.exp(-d * d) * fade;
}

/** Altura do topo da carroceria na posição (z, x). */
export function hullTop(h: Hull, z: number, x: number): number {
  return tumbledTop(h, sectionAt(h, z), x) + domeAt(h, z, x) + creaseAt(h, z, x);
}

/** Limite inferior da pele: soleira, boca do nariz ou contorno do arco. */
export function lowerEdge(h: Hull, z: number): number {
  const s = sectionAt(h, z);
  let y = Math.max(h.shape.rockerY, s.center - s.low + 1e-3);
  for (const arch of h.arches) {
    if (arch.side !== 1) continue;
    const zs = arch.outline.map((p) => p[0]);
    if (z < Math.min(...zs) || z > Math.max(...zs)) continue;
    y = Math.max(y, profileTopAt(arch.outline, z));
  }
  return Math.min(y, s.center + s.up * SHOULDER_SHARE - 1e-3);
}

export function stationsFor(h: Hull): number[] {
  const raw: number[] = [];
  const nose = h.noseZ - h.shape.noseLen;
  const tail = h.rearZ + h.shape.tailLen;
  for (let i = 0; i <= BASE_STATIONS; i++) raw.push(tail + ((nose - tail) * i) / BASE_STATIONS);
  for (let i = 1; i <= END_STATIONS; i++) {
    const f = Math.sin((i / END_STATIONS) * (Math.PI / 2));
    raw.push(nose + h.shape.noseLen * CAP_SHARE * f, tail - h.shape.tailLen * CAP_SHARE * f);
  }
  for (const arch of h.arches) {
    if (arch.side !== 1) continue;
    for (const p of arch.outline) raw.push(p[0]);
  }
  raw.sort((a, b) => a - b);
  // mede contra a última estação mantida: contra a anterior bruta, a base quase vertical do arco some inteira e fura a pele.
  let kept = -Infinity;
  return raw.filter((z, i) => {
    if (z - kept < MIN_STATION_GAP && i !== raw.length - 1) return false;
    kept = z;
    return true;
  });
}

interface RowFrame {
  width: number;
  xShoulder: number;
  yShoulder: number;
  yFloor: number;
}

function rowFrame(h: Hull, z: number): RowFrame {
  const s = sectionAt(h, z);
  const yShoulder = s.center + s.up * SHOULDER_SHARE;
  const power = h.shape.powerUp;
  return {
    width: s.width,
    xShoulder: s.width * Math.pow(1 - Math.pow(SHOULDER_SHARE, power), 1 / power),
    yShoulder,
    yFloor: s.center - s.low,
  };
}

/** Topo da pele em (z, u): u vai do eixo (0) ao ombro (1). */
function surfacePoint(h: Hull, z: number, u: number): Pt3 {
  const f = rowFrame(h, z);
  const base = f.xShoulder * u;
  const tumble = tumbleAt(h, sectionTop(h, sectionAt(h, z), base));
  const y = hullTop(h, z, base * tumble);
  return [(base + sideOffset(h, z, y) * Math.pow(base / f.width, 4)) * tumble, y, z];
}

function normalFrom(ax: number, ay: number, az: number, bx: number, by: number, bz: number, p: Pt3): Pt3 {
  const nx = ay * bz - az * by;
  const ny = az * bx - ax * bz;
  const nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz) || 1;
  const sign = nx * p[0] + ny * (p[1] - 0.5) >= 0 ? 1 : -1;
  return [(sign * nx) / len, (sign * ny) / len, (sign * nz) / len];
}

function topNormal(h: Hull, z: number, u: number): Pt3 {
  const a = surfacePoint(h, z + NORMAL_DZ, u);
  const b = surfacePoint(h, z - NORMAL_DZ, u);
  const c = surfacePoint(h, z, u + NORMAL_DU);
  const d = surfacePoint(h, z, Math.max(0, u - NORMAL_DU));
  return normalFrom(a[0] - b[0], a[1] - b[1], a[2] - b[2], c[0] - d[0], c[1] - d[1], c[2] - d[2], surfacePoint(h, z, u));
}

function sideNormal(h: Hull, z: number, y: number): Pt3 {
  const dxdz = (hullX(h, z + NORMAL_DZ, y) - hullX(h, z - NORMAL_DZ, y)) / (2 * NORMAL_DZ);
  const dxdy = (hullX(h, z, y + NORMAL_DY) - hullX(h, z, y - NORMAL_DY)) / (2 * NORMAL_DY);
  const len = Math.hypot(1, dxdz, dxdy);
  return [1 / len, -dxdy / len, -dxdz / len];
}

/**
 * Alturas fixas das colunas da lateral: a grade fica alinhada de uma estação
 * para outra, e o arco apenas corta as colunas. Sem isso a malha cisalha perto
 * da roda e o vinco vira ondulação no reflexo.
 */
function sideLevels(h: Hull): number[] {
  const levels: number[] = [];
  for (let y = h.shape.sectionBottom; y < 1.3; y += SIDE_STEP) levels.push(y);
  for (const ridge of h.shape.ridges) {
    for (const k of RIDGE_SAMPLES) levels.push(ridge.y + k * ridge.sigma);
  }
  return levels.sort((a, b) => b - a);
}

function rowHeights(h: Hull, z: number): number[] {
  const f = rowFrame(h, z);
  const yLow = lowerEdge(h, z);
  const folds = (h.shape.sideFolds ?? []).flatMap((fold) => FOLD_SAMPLES.map((k) => foldLine(fold, z) + k));
  const levels = [...sideLevels(h), ...folds].sort((a, b) => b - a);
  const clamped = levels.map((y) => Math.min(f.yShoulder, Math.max(yLow, y)));
  return [...clamped, yLow];
}

/** Colunas do topo em u; cada dobra leva amostras próprias para a linha ficar viva. */
function topColumns(h: Hull, z: number): number[] {
  const xShoulder = rowFrame(h, z).xShoulder;
  const section = sectionAt(h, z);
  const folds = (h.shape.topFolds ?? []).flatMap((fold) => FOLD_SAMPLES.map((k) => {
    const x = foldLine(fold, z) + k;
    return x / tumbleAt(h, tumbledTop(h, section, x)) / xShoulder;
  }));
  const base = Array.from({ length: TOP_COLS + 1 }, (_, j) => topU(j));
  return [...base, ...folds.map((u) => Math.min(1, Math.max(0, u)))].sort((a, b) => a - b);
}

function mirror(half: readonly Pt3[]): Pt3[] {
  return [...half.slice(1).reverse().map((p): Pt3 => [-p[0], p[1], p[2]]), ...half];
}

/** As colunas apertam perto do ombro, onde a curva da seção é mais fechada. */
function topU(j: number): number {
  return Math.sin((j / TOP_COLS) * (Math.PI / 2));
}

export function hullRow(h: Hull, z: number): Pt3[] {
  const top = topColumns(h, z).map((u) => surfacePoint(h, z, u));
  return mirror([...top, ...rowHeights(h, z).map((y): Pt3 => [hullX(h, z, y), y, z])]);
}

export function hullRowNormals(h: Hull, z: number): Pt3[] {
  const top = topColumns(h, z).map((u) => topNormal(h, z, u));
  return mirror([...top, ...rowHeights(h, z).map((y) => sideNormal(h, z, y))]);
}

function sectionFloor(h: Hull, z: number): number {
  const s = sectionAt(h, z);
  return s.center - s.low;
}

/** z da face do bico (dir = 1) ou da traseira (dir = -1) no ponto (x, y). */
export function faceZ(h: Hull, dir: number, x: number, y: number): number {
  let inside = dir > 0 ? h.noseZ - FACE_REACH : h.rearZ + FACE_REACH;
  let outside = dir > 0 ? h.noseZ : h.rearZ;
  for (let i = 0; i < 18; i++) {
    const mid = (inside + outside) / 2;
    if (hullX(h, mid, y) >= Math.abs(x) && sectionFloor(h, mid) <= y && hullTop(h, mid, x) >= y) inside = mid;
    else outside = mid;
  }
  return inside;
}
