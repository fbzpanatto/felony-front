import { Pt, Pt3, SIDES } from '../types';
import { PartBin, conformPatch, loftSurface, orientLoft, roundCorners } from '../kit';
import { C, GLASS_TINT } from './materials';
import { offsetOutline } from './patches';
import { Hull, hullTop, lineAt } from './hull';
import { A_PILLAR_W } from './standard';

const STATIONS = 48;
const COLS = 18;
const FRAME_LIFT = 0.005;
const GLASS_LIFT = 0.010;
const FRAME_GROW_V = 0.024;
const FRAME_W = 0.022;
const WINDOW_SAMPLES = 36;
const WINDOW_ROWS = 40;
const WINDOW_COLS = 16;
const SEAL_FOOT = 0.016;
const SEAL_LIFT = 0.003;
const SEAL_FADE = 0.08;
const PILLAR_HALF = 0.036;
const BASE_SAMPLES = 10;
const SEAT_MARGIN = 0.014;
const NORMAL_STEP = 0.004;
const CORNER = 0.05;
const WIPER_RISE = 0.05;
const WIPER_SKEW = 0.05;
const TAIL_FLARE_START = 0.5;
const TAIL_FLARE_LEN = 0.6;
const WIPER_W = 0.016;
const PILLAR_BLEND = 0.15;
const PILLAR_STEP = 0.02;
const PILLAR_SOFT = 0.03;

export interface CabinPane {
  baseV: number;
  topV: number;
  topZ: number;
  limitZ?: number;
  /** Folga entre a base do vidro e a lataria, formando o painel do cowl. */
  seat?: number;
}

export interface CabinWindow {
  topV: number;
  beltY: number;
  beltSlope?: number;
  rearTopZ: number;
  rearBottomZ: number;
  pillarZ?: number;
  pillarHalf?: number;
  pillarLean?: number;
  frontV?: number;
  /** Largura de pintura da coluna A, entre a moldura do para-brisa e a do vidro lateral. */
  aPillar?: number;
  bodyPillar?: boolean;
  corner?: number;
  seal?: number;
  /** largura da borracha desenhada fora do vidro lateral */
  frame?: number;
}

export interface CabinShape {
  baseY: number;
  halfWidth: number;
  lean: number;
  power: number;
  screenSweep: number;
  rearSweep: number;
  frontZ: number;
  rearZ: number;
  roofFrontZ: number;
  roofRearZ: number;
  roofPeakZ: number;
  roofDip: number;
  skinBias?: number;
  tailFlare?: number;
  screen: CabinPane;
  rearScreen: CabinPane;
  window: CabinWindow;
  roofLine(roof: number): Pt[];
}

export interface Cabin {
  hull: Hull;
  shape: CabinShape;
  roof: Pt[];
}

export function cabinFor(hull: Hull, shape: CabinShape): Cabin {
  return { hull, shape, roof: shape.roofLine(hull.roof) };
}

function roofAt(c: Cabin, z: number): number {
  return Math.max(c.shape.baseY + 1e-3, lineAt(c.roof, z));
}

function smooth(t: number): number {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
}

function widthAt(c: Cabin, z: number): number {
  const s = c.shape;
  const u = (z - s.roofPeakZ) / 2;
  const flare = 1 + (s.tailFlare ?? 0) * smooth((s.roofRearZ - TAIL_FLARE_START - z) / TAIL_FLARE_LEN);
  return s.halfWidth * (1 - 0.06 * u * u) * flare;
}

function sweepAt(c: Cabin, z: number, x: number): number {
  const s = c.shape;
  const u = x / s.halfWidth;
  const front = smooth((z - s.roofFrontZ + 0.2) / 0.7);
  const rear = smooth((s.roofRearZ - z + 0.2) / 0.7);
  return u * u * (rear * s.rearSweep - front * s.screenSweep);
}

function leanAt(c: Cabin, y: number): number {
  return 1 - c.shape.lean * Math.max(0, y - c.shape.baseY) / (c.hull.roof - c.shape.baseY);
}

/**
 * Superfície da cabine em (z, v): v = 0 no eixo do teto e |v| = 1 na base da
 * seção. Vidros e colunas são desenhados nesse espaço, então as bordas correm
 * paralelas às linhas da própria carroceria.
 */
export function cabinPoint(c: Cabin, z: number, v: number): Pt3 {
  const th = (Math.min(1, Math.abs(v)) * Math.PI) / 2;
  const e = 2 / c.shape.power;
  const y = c.shape.baseY + (roofAt(c, z) - c.shape.baseY) * Math.pow(Math.max(0, Math.cos(th)), e);
  const x = widthAt(c, z) * Math.pow(Math.sin(th), e) * leanAt(c, y);
  const dip = c.shape.roofDip * Math.exp(-((x / 0.14) * (x / 0.14)));
  const zw = z + sweepAt(c, z, x);
  return [v < 0 ? -x : x, y - dip * smooth((roofAt(c, z) - c.shape.baseY - 0.3) / 0.2), zw];
}

function cabinOffset(c: Cabin, z: number, v: number, lift: number): Pt3 {
  const p = cabinPoint(c, z, v);
  const a = cabinPoint(c, z + NORMAL_STEP, v);
  const b = cabinPoint(c, z - NORMAL_STEP, v);
  const d = cabinPoint(c, z, v + NORMAL_STEP);
  const e = cabinPoint(c, z, v - NORMAL_STEP);
  const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2];
  const vx = d[0] - e[0], vy = d[1] - e[1], vz = d[2] - e[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  if (nx * p[0] + ny * (p[1] - c.shape.baseY) < 0) { nx = -nx; ny = -ny; nz = -nz; }
  return [p[0] + nx * lift, p[1] + ny * lift, p[2] + nz * lift];
}

function surfaceMap(c: Cabin, lift: number): (z: number, v: number) => Pt3 {
  return (z, v) => cabinOffset(c, z, v, lift);
}

export function addCabinSkin(body: PartBin, c: Cabin): void {
  const rows: Pt3[][] = [];
  for (let i = 0; i <= STATIONS; i++) {
    const z = c.shape.rearZ + ((c.shape.frontZ - c.shape.rearZ) * i) / STATIONS;
    const row: Pt3[] = [];
    for (let j = -COLS; j <= COLS; j++) row.push(cabinPoint(c, z, Math.sign(j) * (1 - (1 - Math.abs(j) / COLS) ** (c.shape.skinBias ?? 1))));
    rows.push(row);
  }
  body.add(orientLoft(loftSurface(rows), [0, c.shape.baseY, -0.4], -1), C.paint);
}

/** Estação z em que a coluna v sai de dentro do casco. */
function seatZ(c: Cabin, v: number, zOut: number, zIn: number, margin: number): number {
  const gap = (z: number): number => {
    const p = cabinPoint(c, z, v);
    return p[1] - hullTop(c.hull, p[2], p[0]) - margin;
  };
  if (gap(zIn) > 0) return zIn;
  let out = zOut;
  let inside = zIn;
  for (let i = 0; i < 18; i++) {
    const mid = (out + inside) / 2;
    if (gap(mid) > 0) out = mid;
    else inside = mid;
  }
  return out;
}

function paneOutline(c: Cabin, pane: CabinPane, limitZ: number, grow: number, margin: number): Pt[] {
  const topZ = pane.topZ;
  const top = pane.topV + grow;
  const base = pane.baseV + grow;
  const edge = topZ + Math.sign(limitZ - topZ) * -grow;
  const seatMargin = pane.seat ?? margin;
  const seat: Pt[] = [];
  for (let i = 0; i <= BASE_SAMPLES; i++) {
    const v = base * (i / BASE_SAMPLES * 2 - 1);
    seat.push([seatZ(c, v, edge, limitZ, seatMargin), v]);
  }
  return roundCorners([[edge, -top], ...seat, [edge, top]], CORNER, 3);
}

function beltV(c: Cabin, z: number, y: number): number {
  const height = roofAt(c, z) - c.shape.baseY;
  const t = Math.min(0.999, Math.max(1e-3, (y - c.shape.baseY) / height));
  return (Math.acos(Math.pow(t, c.shape.power / 2)) * 2) / Math.PI;
}

/** Coluna v em que a cabine entra no casco, na estação z. */
function seamV(c: Cabin, z: number): number {
  let out = c.shape.window.topV;
  let inside = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (out + inside) / 2;
    const p = cabinPoint(c, z, mid);
    if (p[1] > hullTop(c.hull, p[2], p[0])) out = mid;
    else inside = mid;
  }
  return out;
}

/** Coluna v da borda externa da moldura do para-brisa, na estação z. */
function screenEdgeV(c: Cabin, z: number): number {
  const pane = c.shape.screen;
  const z0 = pane.topZ - FRAME_GROW_V;
  const v0 = pane.topV + FRAME_GROW_V;
  const v1 = pane.baseV + FRAME_GROW_V;
  const z1 = seatZ(c, v1, z0, c.shape.frontZ, pane.seat ?? SEAT_MARGIN * 0.3);
  return v0 + (v1 - v0) * Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
}

/** Coluna v a uma distância `width` da borda do para-brisa, medida na perpendicular à borda. */
function pillarV(c: Cabin, z: number, width: number): number {
  const edge = screenEdgeV(c, z);
  const p = cabinPoint(c, z, edge);
  const q = cabinPoint(c, z + PILLAR_STEP, screenEdgeV(c, z + PILLAR_STEP));
  const dir = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const len = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const reach = (v: number): number => {
    const r = cabinPoint(c, z, v);
    const [dx, dy, dz] = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    return Math.hypot(dy * dir[2] - dz * dir[1], dz * dir[0] - dx * dir[2], dx * dir[1] - dy * dir[0]) / len;
  };
  let lo = edge;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (reach(mid) < width) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Coluna v da borda de cima do vidro: segue o teto e depois acompanha o para-brisa, mantendo a coluna A. */
function windowTopV(c: Cabin, z: number): number {
  const w = c.shape.window;
  const t = Math.min(1, Math.max(0, (z - c.shape.roofFrontZ) / (c.shape.frontZ - c.shape.roofFrontZ)));
  const rail = w.topV + ((w.frontV ?? w.topV) - w.topV) * t;
  const start = c.shape.screen.topZ - FRAME_GROW_V;
  if (z <= start) return rail;
  const pillar = pillarV(c, z, (w.aPillar ?? A_PILLAR_W) + (w.frame ?? FRAME_W));
  const gap = pillar - rail;
  return rail + ((gap + Math.hypot(gap, PILLAR_SOFT)) / 2) * smooth((z - start) / PILLAR_BLEND);
}

function tipZ(c: Cabin, bottom: (z: number) => number): number {
  let lo = c.shape.roofFrontZ;
  let hi = c.shape.frontZ;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (cabinPoint(c, mid, windowTopV(c, mid))[1] > bottom(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Altura da base do vidro: `seal` a prende à lataria, senão vale a linha de cintura. */
function windowBottom(c: Cabin): (z: number) => number {
  const w = c.shape.window;
  const seal = w.seal;
  if (seal !== undefined) return (z) => cabinPoint(c, z, seamV(c, z))[1] + seal;
  const front = tipZ(c, () => w.beltY);
  return (z) => w.beltY + (w.beltSlope ?? 0) * (front - z);
}

/**
 * Contorno do vidro lateral em (z, y). A lateral é quase plana, então aqui uma
 * reta fica reta no carro e a moldura sai com largura constante. Em (z, v) a
 * altura distorce perto do canto da seção e a borda do vidro ondula.
 */
function windowOutline(c: Cabin, rearTop: number, rearBottom: number, zCap: number, capLean: number = 0): Pt[] {
  const w = c.shape.window;
  const bottom = windowBottom(c);
  const front = tipZ(c, bottom);
  const tip = Math.min(zCap, front);
  const topAt = (z: number): number => cabinPoint(c, z, windowTopV(c, z))[1];
  const out: Pt[] = [];
  for (let i = 0; i <= WINDOW_SAMPLES; i++) {
    const z = rearTop + ((tip - rearTop) * i) / WINDOW_SAMPLES;
    out.push([z, topAt(z)]);
  }
  for (let i = tip === front ? 1 : 0; i <= WINDOW_SAMPLES; i++) {
    const z = tip - capLean + ((rearBottom - tip + capLean) * i) / WINDOW_SAMPLES;
    out.push([z, Math.min(topAt(z) - 1e-3, bottom(z))]);
  }
  return roundCorners(out, w.corner ?? CORNER, 3);
}

function sideMap(c: Cabin, lift: number, side: number): (z: number, y: number) => Pt3 {
  return (z, y) => cabinOffset(c, z, side * beltV(c, z, y), lift);
}

function addSidePatch(bin: PartBin, color: number, c: Cabin, outline: readonly Pt[], lift: number, side: number): void {
  bin.add(orientLoft(conformPatch(outline, sideMap(c, lift, side), WINDOW_ROWS, WINDOW_COLS), [0, c.shape.baseY, -0.4], -1), color);
}

/** Pé da borracha: desce da moldura e assenta na lataria, cobrindo o encontro da cabine com o casco. */
function addBeltSeal(trim: PartBin, c: Cabin): void {
  const w = c.shape.window;
  const front = tipZ(c, windowBottom(c));
  const rows = (side: number): Pt3[][] => Array.from({ length: WINDOW_SAMPLES + 1 }, (_, i) => {
    const z = front + ((w.rearBottomZ - front) * i) / WINDOW_SAMPLES;
    const fade = Math.min(1, Math.min(z - w.rearBottomZ, front - z) / SEAL_FADE);
    const [x, y, zw] = cabinPoint(c, z, seamV(c, z));
    const foot = x + SEAL_FOOT * fade;
    const lip = sideMap(c, FRAME_LIFT, 1)(z, y + (w.seal ?? 0) - FRAME_W);
    return [[side * lip[0], lip[1], lip[2]], [side * foot, hullTop(c.hull, zw, foot) + SEAL_LIFT, zw]];
  });
  for (const side of SIDES) trim.add(orientLoft(loftSurface(rows(side)), [0, c.shape.baseY, -0.4], -1), C.frame);
}

function addPatch(bin: PartBin, color: number, c: Cabin, outline: Pt[], lift: number, side: number): void {
  const map = surfaceMap(c, lift);
  const mirrored: (z: number, v: number) => Pt3 = (z, v) => map(z, side * v);
  bin.add(orientLoft(conformPatch(outline, mirrored, 18, 14), [0, c.shape.baseY, -0.4], -1), color);
}

export function addCabinGlass(trim: PartBin, glass: PartBin, c: Cabin): void {
  const s = c.shape;
  const screenLimit = s.frontZ;
  const rearLimit = s.rearScreen.limitZ ?? s.rearZ;
  const rearFrameLimit = s.rearScreen.limitZ === undefined ? s.rearZ : rearLimit - FRAME_GROW_V;
  addPatch(trim, C.frame, c, paneOutline(c, s.screen, screenLimit, FRAME_GROW_V, SEAT_MARGIN * 0.3), FRAME_LIFT, 1);
  addPatch(glass, GLASS_TINT.screen, c, paneOutline(c, s.screen, screenLimit, 0, SEAT_MARGIN), GLASS_LIFT, 1);
  addPatch(trim, C.frame, c, paneOutline(c, s.rearScreen, rearFrameLimit, FRAME_GROW_V, SEAT_MARGIN * 0.3), FRAME_LIFT, 1);
  addPatch(glass, GLASS_TINT.rear, c, paneOutline(c, s.rearScreen, rearLimit, 0, SEAT_MARGIN), GLASS_LIFT, 1);

  const w = s.window;
  const half = w.pillarHalf ?? PILLAR_HALF;
  const lean = w.pillarLean ?? 0;
  const frameW = w.frame ?? FRAME_W;
  const whole = windowOutline(c, w.rearTopZ, w.rearBottomZ, Infinity);
  if (w.seal !== undefined) addBeltSeal(trim, c);
  for (const side of SIDES) {
    if (w.pillarZ === undefined) {
      addSidePatch(trim, C.frame, c, offsetOutline(whole, frameW), FRAME_LIFT, side);
      addSidePatch(glass, GLASS_TINT.side, c, whole, GLASS_LIFT, side);
      continue;
    }
    const forward = windowOutline(c, w.pillarZ + half, w.pillarZ + half, Infinity);
    const rearward = windowOutline(c, w.rearTopZ, w.rearBottomZ, w.pillarZ - half, lean);
    if (w.bodyPillar) {
      addSidePatch(trim, C.frame, c, offsetOutline(forward, frameW), FRAME_LIFT, side);
      addSidePatch(trim, C.frame, c, offsetOutline(rearward, frameW), FRAME_LIFT, side);
    } else {
      addSidePatch(trim, C.frame, c, offsetOutline(whole, frameW), FRAME_LIFT, side);
    }
    addSidePatch(glass, GLASS_TINT.side, c, forward, GLASS_LIFT, side);
    addSidePatch(glass, GLASS_TINT.side, c, rearward, GLASS_LIFT, side);
  }
}

/** Montante fino sobre o vidro lateral, como o do quebra-vento. */
export function addWindowBar(trim: PartBin, c: Cabin, z: number, half: number): void {
  const w = c.shape.window;
  const v = beltV(c, z, windowBottom(c)(z));
  const outline: Pt[] = [[z - half, w.topV - FRAME_GROW_V], [z + half, w.topV - FRAME_GROW_V], [z + half, v], [z - half, v]];
  for (const side of SIDES) addPatch(trim, C.frame, c, outline, GLASS_LIFT + 0.002, side);
}

/** Divisa pintada sobre a pele da cabine, de (z0, v0) a (z1, v1): lá não há carta para `addSeam` cortar. */
export function addCabinLine(trim: PartBin, c: Cabin, [z0, v0]: Pt, [z1, v1]: Pt, half: number): void {
  const outline: Pt[] = [[z0, v0 - half], [z1, v1 - half], [z1, v1 + half], [z0, v0 + half]];
  for (const side of SIDES) addPatch(trim, C.frame, c, outline, FRAME_LIFT, side);
}

/** Palheta do vidro traseiro, para carros hatch. */
export function addRearWiper(trim: PartBin, c: Cabin): void {
  const z = seatZ(c, 0, c.shape.rearScreen.topZ, c.shape.rearScreen.limitZ ?? c.shape.rearZ, SEAT_MARGIN) + WIPER_RISE;
  const outline: Pt[] = [[z, -0.42], [z + WIPER_SKEW, 0.06], [z + WIPER_SKEW + WIPER_W, 0.06], [z + WIPER_W, -0.42]];
  addPatch(trim, C.wiper, c, outline, GLASS_LIFT + 0.004, 1);
}

/** Palhetas assentadas no para-brisa, logo acima da base do vidro. */
export function addWipers(trim: PartBin, c: Cabin): void {
  const v = c.shape.screen.baseV * 0.92;
  const edge = c.shape.frontZ;
  const zAt = (at: number): number => seatZ(c, at, c.shape.screen.topZ, edge, SEAT_MARGIN) - WIPER_RISE;
  for (const [v0, v1] of [[-v, -0.04], [0.04, v]] as const) {
    const za = zAt(v0);
    const zb = zAt(v1) - WIPER_SKEW;
    const outline: Pt[] = [[za, v0], [zb, v1], [zb + WIPER_W, v1], [za + WIPER_W, v0]];
    addPatch(trim, C.wiper, c, outline, GLASS_LIFT + 0.004, 1);
  }
}

/** v da coluna que passa pela meia largura x no topo da cabine. */
function roofV(c: Cabin, z: number, x: number): number {
  const u = Math.min(0.999, Math.abs(x) / (widthAt(c, z) * leanAt(c, c.hull.roof)));
  return (Math.asin(Math.pow(u, c.shape.power / 2)) * 2) / Math.PI;
}

/** Mapa (z, x) sobre o teto e a parte alta dos vidros. */
export function roofMap(c: Cabin, lift: number): (z: number, x: number) => Pt3 {
  return (z, x) => cabinOffset(c, z, Math.sign(x) * roofV(c, z, x), lift);
}

/** Faixa sobre o teto, entre os dois vidros. */
export function addRoofStripe(trim: PartBin, c: Cabin, color: number, x0: number, x1: number): void {
  const zHi = c.shape.screen.topZ + FRAME_GROW_V * 0.5 + 0.03;
  const zLo = c.shape.rearScreen.topZ - FRAME_GROW_V * 0.5 - 0.03;
  for (const s of SIDES) {
    const map: (z: number, x: number) => Pt3 = (z, x) => cabinOffset(c, z, s * roofV(c, z, x), FRAME_LIFT);
    trim.add(orientLoft(conformPatch([[zLo, x0], [zHi, x0], [zHi, x1], [zLo, x1]], map, 12, 4), [0, c.shape.baseY, -0.4], -1), color);
  }
}

/** Ponto da lateral da cabine na altura y, para ancorar peças como o retrovisor. */
export function cabinSideAnchor(c: Cabin, z: number, y: number): Pt3 {
  return cabinPoint(c, z, beltV(c, z, y));
}

/** Mapa (z, y) na lateral da cabine, para peças como a tampa do tanque na coluna traseira. */
export function cabinSideMap(c: Cabin, side: number, lift: number): (z: number, y: number) => Pt3 {
  return (z, y) => cabinOffset(c, z, side * beltV(c, z, y), lift);
}
