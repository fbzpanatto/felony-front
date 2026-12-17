import { STREET_CONFIG } from './street-config';
import { hash3, nearestRoad } from './utils';

/** Espaçamento das linhas da grade, em metros: o centro do chunk (node.i continua sendo índice de chunk). */
export const ROAD_LINE = STREET_CONFIG.CHUNK;
/** Semente do padrão de ruas. Único lugar onde ela existe — a semente por partida entrará aqui. */
export const ROAD_SEED = 0x9E3779B1;

export interface StreetPoint { x: number; z: number; alongX: boolean; }

const CELL = 3;
const MID_W: readonly number[] = [92, 335, 743, 998, 813, 402, 121, 22, 2];
// map version: hash3, salts, pins, catalog order, MID_W x2 big rule, CDF formula, caps (1,2)/(2,1)
const S_FV = (ROAD_SEED ^ 0x1F3D5B79) | 0;
const S_FH = (ROAD_SEED ^ 0x2C6A8E14) | 0;
const S_EV = (ROAD_SEED ^ 0x3B0F7D25) | 0;
const S_EH = (ROAD_SEED ^ 0x4E91C3A6) | 0;
const S_BV = (ROAD_SEED ^ 0x5D27B9E8) | 0;
const S_BH = (ROAD_SEED ^ 0x6A84F01B) | 0;
const SEARCH_R = 3;
const SEARCH_N = 7;
const STEP_MAX = 3;
const WALK_MAX = 64;
// permutation of 0..SEARCH_N-1, nearest rows first; the result never depends on this order
const NEAR_ORDER: readonly number[] = [3, 2, 4, 1, 5, 0, 6];

const SQ_LABEL = new Int8Array(9);

function maskWeight(m: number): number {
  for (let q = 0; q < 9; q++) SQ_LABEL[q] = q;
  let changed = true;
  while (changed) {
    changed = false;
    for (let u = 1; u <= 2; u++) {
      for (let v = 0; v < 3; v++) {
        if (((m >> ((u - 1) * 3 + v)) & 1) === 1) continue;
        const p = v * 3 + u - 1, q = v * 3 + u;
        const lo = Math.min(SQ_LABEL[p], SQ_LABEL[q]);
        if (SQ_LABEL[p] !== lo) { SQ_LABEL[p] = lo; changed = true; }
        if (SQ_LABEL[q] !== lo) { SQ_LABEL[q] = lo; changed = true; }
      }
    }
    for (let w = 1; w <= 2; w++) {
      for (let s = 0; s < 3; s++) {
        if (((m >> (6 + (w - 1) * 3 + s)) & 1) === 1) continue;
        const p = (w - 1) * 3 + s, q = w * 3 + s;
        const lo = Math.min(SQ_LABEL[p], SQ_LABEL[q]);
        if (SQ_LABEL[p] !== lo) { SQ_LABEL[p] = lo; changed = true; }
        if (SQ_LABEL[q] !== lo) { SQ_LABEL[q] = lo; changed = true; }
      }
    }
  }
  let blocks = 0;
  let big = false;
  for (let l = 0; l < 9; l++) {
    if (SQ_LABEL[l] !== l) continue;
    let minX = 3, maxX = -1, minZ = 3, maxZ = -1, count = 0;
    for (let q = 0; q < 9; q++) {
      if (SQ_LABEL[q] !== l) continue;
      const qx = q % 3, qz = (q - qx) / 3;
      if (qx < minX) minX = qx;
      if (qx > maxX) maxX = qx;
      if (qz < minZ) minZ = qz;
      if (qz > maxZ) maxZ = qz;
      count++;
    }
    const width = maxX - minX + 1, depth = maxZ - minZ + 1;
    if (width * depth !== count) return 0;
    blocks++;
    if (width >= 2 && depth >= 2) big = true;
  }
  for (let u = 1; u <= 2; u++) {
    for (let v = 0; v < 3; v++) {
      const present = SQ_LABEL[v * 3 + u - 1] !== SQ_LABEL[v * 3 + u];
      if (present !== (((m >> ((u - 1) * 3 + v)) & 1) === 1)) return 0;
    }
  }
  for (let w = 1; w <= 2; w++) {
    for (let s = 0; s < 3; s++) {
      const present = SQ_LABEL[(w - 1) * 3 + s] !== SQ_LABEL[w * 3 + s];
      if (present !== (((m >> (6 + (w - 1) * 3 + s)) & 1) === 1)) return 0;
    }
  }
  return MID_W[blocks - 1] * (big ? 2 : 1);
}

interface CatalogTables { masks: Uint16Array; weights: Float64Array; }

function buildCatalog(): CatalogTables {
  const masks: number[] = [];
  const weights: number[] = [];
  for (let m = 0; m < 4096; m++) {
    const w = maskWeight(m);
    if (w === 0) continue;
    masks.push(m);
    weights.push(w);
  }
  return { masks: Uint16Array.from(masks), weights: Float64Array.from(weights) };
}

let CATALOG: Uint16Array = new Uint16Array(0);
let CAT_W: Float64Array = new Float64Array(0);

function px(m: number, u: number, v: number): boolean { return ((m >> ((u - 1) * 3 + v)) & 1) === 1; }
function pz(m: number, w: number, s: number): boolean { return ((m >> (6 + (w - 1) * 3 + s)) & 1) === 1; }

function sigOk(sig: number, m: number): boolean {
  const odd = sig >= 18;
  const r = sig % 18;
  const c1 = Math.floor(r / 6);
  const c2 = Math.floor((r % 6) / 2);
  const e = (r & 1) === 1;
  if (!odd) {
    if (c1 !== 0 && !(pz(m, 1, 0) && pz(m, 2, 0) && (px(m, 1, 1) || (c1 === 2 && px(m, 2, 1))))) return false;
    if (c2 !== 0 && !(px(m, 1, 0) && px(m, 2, 0) && (pz(m, 1, 1) || (c2 === 2 && pz(m, 2, 1))))) return false;
    if (e) return (!px(m, 1, 1) || !px(m, 1, 2)) && (!px(m, 2, 1) || !px(m, 2, 2));
    return true;
  }
  if (c1 !== 0 && !(pz(m, 1, 2) && pz(m, 2, 2) && (px(m, 2, 1) || (c1 === 2 && px(m, 1, 1))))) return false;
  if (c2 !== 0 && !(px(m, 1, 2) && px(m, 2, 2) && (pz(m, 2, 1) || (c2 === 2 && pz(m, 1, 1))))) return false;
  if (e) return (!pz(m, 1, 0) || !pz(m, 1, 1)) && (!pz(m, 2, 0) || !pz(m, 2, 1));
  return true;
}

interface SigTables { off: Int32Array; mask: Uint16Array; cdf: Float64Array; }

function buildSigTables(): SigTables {
  const off = new Int32Array(37);
  const masks: number[] = [];
  const cdf: number[] = [];
  for (let s = 0; s < 36; s++) {
    off[s] = masks.length;
    let tot = 0;
    for (let k = 0; k < CATALOG.length; k++) if (sigOk(s, CATALOG[k])) tot += CAT_W[k];
    let cum = 0;
    for (let k = 0; k < CATALOG.length; k++) {
      if (!sigOk(s, CATALOG[k])) continue;
      cum += CAT_W[k];
      masks.push(CATALOG[k]);
      cdf.push(Math.floor((cum * 4294967296) / tot));
    }
  }
  off[36] = masks.length;
  return { off, mask: Uint16Array.from(masks), cdf: Float64Array.from(cdf) };
}

let SIG_OFF: Int32Array = new Int32Array(0);
let SIG_MASK: Uint16Array = new Uint16Array(0);
let SIG_CDF: Float64Array = new Float64Array(0);

function ensureCellTables(): void {
  if (SIG_OFF.length !== 0) return;
  const cat = buildCatalog();
  CATALOG = cat.masks;
  CAT_W = cat.weights;
  const sig = buildSigTables();
  SIG_MASK = sig.mask;
  SIG_CDF = sig.cdf;
  // SIG_OFF last: its length is the "built" flag
  SIG_OFF = sig.off;
}

export function prebuildCellTables(): void {
  ensureCellTables();
}

function top(x: number, y: number, s: number): number { return hash3(x, y, s) >= 0.5 ? 1 : 0; }

function phiV(A: number): number {
  if (A === 0 || A === 4 || A === -4) return 2;
  return (A & 1) | (top(A, 0, S_FV) << 1);
}
function phiH(B: number): number {
  if (B === 0) return 2;
  return (B & 1) | (top(B, 0, S_FH) << 1);
}
function brokenV(A: number, b: number): boolean { return ((b + phiV(A)) & 3) === 0; }
function brokenH(a: number, B: number): boolean { return ((a + phiH(B)) & 3) === 0; }
function capE(A: number, b: number): number { return 1 + top(A, b, S_BV); }
function capN(a: number, B: number): number { return 1 + top(a, B, S_BH); }
function evV(a: number, b: number): boolean { return ((b + ((a & 1) | (top(a, 0, S_EV) << 1))) & 3) === 0; }
function evH(a: number, b: number): boolean { return ((a + (((b + 1) & 1) | (top(b, 0, S_EH) << 1))) & 3) === 0; }

function cellSig(a: number, b: number): number {
  if (((a + b) & 1) === 0) {
    const c1 = brokenV(a, b) ? capE(a, b) : 0;
    const c2 = brokenH(a, b) ? capN(a, b) : 0;
    return c1 * 6 + c2 * 2 + (evV(a, b) ? 1 : 0);
  }
  const c1 = brokenV(a + 1, b) ? 3 - capE(a + 1, b) : 0;
  const c2 = brokenH(a, b + 1) ? 3 - capN(a, b + 1) : 0;
  return 18 + c1 * 6 + c2 * 2 + (evH(a, b) ? 1 : 0);
}

function cellMask(a: number, b: number): number {
  ensureCellTables();
  const s = cellSig(a, b);
  const h = hash3(a, b, ROAD_SEED) * 4294967296;
  let lo = SIG_OFF[s];
  let hi = SIG_OFF[s + 1] - 1;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (SIG_CDF[m] > h) hi = m;
    else lo = m + 1;
  }
  return SIG_MASK[lo];
}

const CK_EMPTY = 0x7fffffff;
const CK = new Int32Array(4096).fill(CK_EMPTY);
const CB = new Int32Array(4096);
const CM = new Uint16Array(4096);
let memoOn = true;

function resetCellMemo(): void { CK.fill(CK_EMPTY); }

function cellMaskCached(a: number, b: number): number {
  if (!memoOn || a !== (a | 0) || b !== (b | 0)) return cellMask(a, b);
  const k = (Math.imul(a, 73) + b) & 4095;
  if (CK[k] === a && CB[k] === b) return CM[k];
  const m = cellMask(a, b);
  CK[k] = a;
  CB[k] = b;
  CM[k] = m;
  return m;
}

export interface NodeRef { i: number; j: number; }
export interface StreetPoint2D extends StreetPoint { i: number; j: number; dist: number; }

export function segX(i: number, j: number): boolean {
  // Math.floor, not truncation: negative cells
  const a = Math.floor(i / CELL), u = i - CELL * a, b = Math.floor(j / CELL), v = j - CELL * b;
  if (u === 0) return v !== 1 || !brokenV(a, b);
  return ((cellMaskCached(a, b) >> ((u - 1) * 3 + v)) & 1) === 1;
}

export function segZ(i: number, j: number): boolean {
  const a = Math.floor(i / CELL), s = i - CELL * a, b = Math.floor(j / CELL), w = j - CELL * b;
  if (w === 0) return s !== 1 || !brokenH(a, b);
  return ((cellMaskCached(a, b) >> (6 + (w - 1) * 3 + s)) & 1) === 1;
}

export function armsAt(i: number, j: number): number {
  return (segX(i, j) ? 1 : 0) | (segX(i, j - 1) ? 2 : 0) | (segZ(i, j) ? 4 : 0) | (segZ(i - 1, j) ? 8 : 0);
}

function dirSign(d: number): number { return d > 0 ? 1 : d < 0 ? -1 : 0; }

function armDir(i: number, j: number, sx: number, sz: number): boolean {
  if (sx > 0) return segZ(i, j);
  if (sx < 0) return segZ(i - 1, j);
  if (sz > 0) return segX(i, j);
  if (sz < 0) return segX(i, j - 1);
  return false;
}

export function hasArm(i: number, j: number, dx: number, dz: number): boolean {
  const sx = dirSign(dx), sz = dirSign(dz);
  if ((sx !== 0) === (sz !== 0)) return false;
  return armDir(i, j, sx, sz);
}

export function nodeDegree(i: number, j: number): number {
  const a = armsAt(i, j);
  return (a & 1) + ((a >> 1) & 1) + ((a >> 2) & 1) + ((a >> 3) & 1);
}

export function isJunction(i: number, j: number): boolean {
  return hasJunctionArms(armsAt(i, j));
}

function hasJunctionArms(arms: number): boolean {
  return (arms & 3) !== 0 && (arms & 12) !== 0;
}

export function stepNode(i: number, j: number, dx: number, dz: number, out: NodeRef): boolean {
  out.i = i;
  out.j = j;
  const sx = dirSign(dx), sz = dirSign(dz);
  if ((sx !== 0) === (sz !== 0)) return false;
  if (!armDir(i, j, sx, sz)) return false;
  let ci = i, cj = j;
  for (let n = 0; n < STEP_MAX; n++) {
    ci += sx;
    cj += sz;
    if (isJunction(ci, cj)) break;
    if (!armDir(ci, cj, sx, sz)) break;
  }
  out.i = ci;
  out.j = cj;
  return true;
}

export function stepOrthogonalNode(i: number, j: number, dx: number, dz: number, out: NodeRef): boolean {
  out.i = i;
  out.j = j;
  const sx = dirSign(dx), sz = dirSign(dz);
  if ((sx !== 0) === (sz !== 0) || !armDir(i, j, sx, sz)) return false;
  const forwardArm = sx > 0 ? 4 : sx < 0 ? 8 : sz > 0 ? 1 : 2;
  for (let n = 0; n < STEP_MAX; n++) {
    i += sx;
    j += sz;
    const arms = armsAt(i, j);
    if (hasJunctionArms(arms) || !(arms & forwardArm)) break;
  }
  out.i = i;
  out.j = j;
  return true;
}

const WALK_TMP: NodeRef = { i: 0, j: 0 };

export function walkNode(i: number, j: number, dx: number, dz: number, k: number, out: NodeRef): boolean {
  let ci = i, cj = j;
  for (let n = 0; n < k && n < WALK_MAX; n++) {
    if (!stepNode(ci, cj, dx, dz, WALK_TMP)) break;
    ci = WALK_TMP.i;
    cj = WALK_TMP.j;
  }
  out.i = ci;
  out.j = cj;
  return ci !== i || cj !== j;
}

function nearestJunctionScan(x: number, z: number, out: NodeRef): NodeRef {
  const i0 = Math.round(x / ROAD_LINE) - SEARCH_R;
  const j0 = Math.round(z / ROAD_LINE) - SEARCH_R;
  let best = Infinity, bi = 0, bj = 0, found = false;
  for (let ni = 0; ni < SEARCH_N; ni++) {
    const i = i0 + ni;
    const dx = x - i * ROAD_LINE;
    const dx2 = dx * dx;
    if (dx2 > best) continue;
    for (let nj = 0; nj < SEARCH_N; nj++) {
      const j = j0 + nj;
      const dz = z - j * ROAD_LINE;
      const d2 = dx2 + dz * dz;
      if (d2 > best) continue;
      if (!isJunction(i, j)) continue;
      best = d2;
      bi = i;
      bj = j;
      found = true;
    }
  }
  if (!found) {
    out.i = Math.round(x / ROAD_LINE);
    out.j = Math.round(z / ROAD_LINE);
    return out;
  }
  out.i = bi;
  out.j = bj;
  return out;
}

export function nearestJunction(x: number, z: number, out: NodeRef): NodeRef {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return nearestJunctionScan(x, z, out);
  const i0 = Math.round(x / ROAD_LINE) - SEARCH_R;
  const j0 = Math.round(z / ROAD_LINE) - SEARCH_R;
  let best = Infinity, bi = 0, bj = 0, found = false;
  for (let a = 0; a < SEARCH_N; a++) {
    const i = i0 + NEAR_ORDER[a];
    const dx = x - i * ROAD_LINE;
    const dx2 = dx * dx;
    if (dx2 > best) continue;
    for (let b = 0; b < SEARCH_N; b++) {
      const j = j0 + NEAR_ORDER[b];
      const dz = z - j * ROAD_LINE;
      const d2 = dx2 + dz * dz;
      if (d2 > best) continue;
      if (found && d2 === best && (i < bi || (i === bi && j <= bj))) continue;
      if (!isJunction(i, j)) continue;
      best = d2;
      bi = i;
      bj = j;
      found = true;
    }
  }
  if (!found) {
    out.i = Math.round(x / ROAD_LINE);
    out.j = Math.round(z / ROAD_LINE);
    return out;
  }
  out.i = bi;
  out.j = bj;
  return out;
}

let bxD = Infinity, bxI = 0, bxJ = 0;
let bzD = Infinity, bzI = 0, bzJ = 0;

function spanGap(v: number, lo: number): number {
  if (v < lo) return lo - v;
  const hi = lo + ROAD_LINE;
  if (v > hi) return v - hi;
  return 0;
}

function searchStreets(x: number, z: number): void {
  bxD = Infinity; bxI = 0; bxJ = 0;
  bzD = Infinity; bzI = 0; bzJ = 0;
  const xi0 = Math.round(x / ROAD_LINE) - SEARCH_R;
  const xj0 = Math.floor(z / ROAD_LINE) - SEARCH_R;
  for (let ni = 0; ni < SEARCH_N; ni++) {
    const i = xi0 + ni;
    const lat = x - i * ROAD_LINE;
    const lat2 = lat * lat;
    if (lat2 > bxD) continue;
    for (let nj = 0; nj < SEARCH_N; nj++) {
      const j = xj0 + nj;
      if (!segX(i, j)) continue;
      const gap = spanGap(z, j * ROAD_LINE);
      const d2 = lat2 + gap * gap;
      if (d2 <= bxD) { bxD = d2; bxI = i; bxJ = j; }
    }
  }
  const zi0 = Math.floor(x / ROAD_LINE) - SEARCH_R;
  const zj0 = Math.round(z / ROAD_LINE) - SEARCH_R;
  for (let ni = 0; ni < SEARCH_N; ni++) {
    const i = zi0 + ni;
    const gapX = spanGap(x, i * ROAD_LINE);
    const gapX2 = gapX * gapX;
    if (gapX2 > bzD) continue;
    for (let nj = 0; nj < SEARCH_N; nj++) {
      const j = zj0 + nj;
      if (!segZ(i, j)) continue;
      const lat = z - j * ROAD_LINE;
      const d2 = lat * lat + gapX2;
      if (d2 <= bzD) { bzD = d2; bzI = i; bzJ = j; }
    }
  }
}

function lineStreetPoint(x: number, z: number, out: StreetPoint2D): StreetPoint2D {
  // reached only for non-finite input (searchStreets always finds a segment otherwise); uniform rounding == old 1D answer there
  const lx = nearestRoad(x, STREET_CONFIG.CHUNK);
  const lz = nearestRoad(z, STREET_CONFIG.CHUNK);
  if (Math.abs(z - lz) < Math.abs(x - lx)) {
    out.x = x; out.z = lz; out.alongX = true;
  } else {
    out.x = lx; out.z = z; out.alongX = false;
  }
  if (out.alongX) {
    out.i = Math.floor(x / ROAD_LINE);
    out.j = Math.round(out.z / ROAD_LINE);
    out.dist = Math.abs(z - out.z);
  } else {
    out.i = Math.round(out.x / ROAD_LINE);
    out.j = Math.floor(z / ROAD_LINE);
    out.dist = Math.abs(x - out.x);
  }
  return out;
}

function clampSpan(v: number, lo: number): number {
  const hi = lo + ROAD_LINE;
  return v < lo ? lo : v > hi ? hi : v;
}

export function nearestStreetPoint2D(x: number, z: number, out: StreetPoint2D): StreetPoint2D {
  searchStreets(x, z);
  if (bxD === Infinity && bzD === Infinity) return lineStreetPoint(x, z, out);
  if (bzD < bxD) {
    out.alongX = true;
    out.i = bzI;
    out.j = bzJ;
    out.z = bzJ * ROAD_LINE;
    out.x = clampSpan(x, bzI * ROAD_LINE);
    out.dist = Math.sqrt(bzD);
    return out;
  }
  out.alongX = false;
  out.i = bxI;
  out.j = bxJ;
  out.x = bxI * ROAD_LINE;
  out.z = clampSpan(z, bxJ * ROAD_LINE);
  out.dist = Math.sqrt(bxD);
  return out;
}

export function streetLine(x: number, z: number, alongX: boolean): number {
  searchStreets(x, z);
  if (alongX) return bzD === Infinity ? nearestRoad(z, STREET_CONFIG.CHUNK) : bzJ * ROAD_LINE;
  return bxD === Infinity ? nearestRoad(x, STREET_CONFIG.CHUNK) : bxI * ROAD_LINE;
}

export interface RoadCellsCatalogForTests {
  catalog: Uint16Array;
  sigOff: Int32Array;
  sigMask: Uint16Array;
  sigCdf: Float64Array;
}

export function _cellSigForTests(a: number, b: number): number { return cellSig(a, b); }
export function _cellMaskForTests(a: number, b: number): number { return cellMaskCached(a, b); }
export function _brokenVForTests(A: number, b: number): boolean { return brokenV(A, b); }
export function _brokenHForTests(a: number, B: number): boolean { return brokenH(a, B); }
export function _evVForTests(a: number, b: number): boolean { return evV(a, b); }
export function _evHForTests(a: number, b: number): boolean { return evH(a, b); }
export function _setCellMemoForTests(on: boolean): void {
  memoOn = on;
  resetCellMemo();
}
export function _cellMemoFilledForTests(): number {
  let n = 0;
  for (let k = 0; k < CK.length; k++) if (CK[k] !== CK_EMPTY) n++;
  return n;
}
export function _roadCellsCatalogForTests(): RoadCellsCatalogForTests {
  ensureCellTables();
  return { catalog: CATALOG, sigOff: SIG_OFF, sigMask: SIG_MASK, sigCdf: SIG_CDF };
}
export function _cellTablesBuiltForTests(): boolean { return SIG_OFF.length !== 0; }
