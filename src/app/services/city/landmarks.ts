import { plantedGround } from './tree-bed';
import { PORTO_SIGN, barrelRoof, letterRow, shedRoof } from './building-kit';
import type { Buckets } from './buckets';
import { CYPRESS, PALM, TreeKind, WILLOW } from './flora';
import { LAYER, Rect } from './geometry';
import type { GraphicsService } from '../graphics.service';
import type { Lot } from './lot';
import {
  Pt, blobGeo, boatGeo, bridgeGeo, discGeo, domeGeo2, floodBank, fountainGeo, fountainWater, gazeboGeo, goalGeo, inBlob, lilyGeo, marqueeGeo, nearPath, needleGeo, parterreGeo,
  pillarRow, pitchLines, reedGeo, ribFrames, ribbonGeo, rockGeo, slitRing, smoothPath, standGeo, tongueGeo, vPilotis, wedgeGeo,
} from './park-kit';
import { GROUND, Frame, lamp } from './squares';
import type { BuildingStyle } from './styles/style';

type Roll = (salt: number) => number;
type Clear = (u: number, v: number) => boolean;

const TURN = Math.PI / 2;
const TREE_GAP = 6.4;
const WATER_STRIP = 1.2;
const WATER_SCAN = 0.5;
const WATER_MAX_RADIUS = 1.3;
const GLADE = 3;
const GLADE_SHARE = 0.22;
const S_TURN = 1400, S_SCATTER = 1500, S_LOOK = 1700;

/** Lote inteiro em (u, v) com um quarto de volta sorteado: o mesmo parque não nasce igual duas vezes. */
/** Ground layers above the lot paint, 1.5 cm apart: closer layers z-fight at the game camera. */
const deck = (level: number): number => GROUND + 0.045 + level * 0.015;

export class Site {
  private readonly c: number;
  private readonly s: number;

  constructor(
    readonly bk: Buckets, readonly lot: Lot, readonly gfx: GraphicsService, readonly f: Frame,
    readonly su: number, readonly sv: number, readonly roll: Roll, readonly style: BuildingStyle, readonly quarter: number,
  ) {
    this.c = Math.round(Math.cos(quarter * TURN));
    this.s = Math.round(Math.sin(quarter * TURN));
  }

  x(u: number, v: number): number { return this.f.cx + u * this.c + v * this.s; }
  z(u: number, v: number): number { return this.f.cz - u * this.s + v * this.c; }

  rect(u: number, v: number, su: number, sv: number): Rect {
    const odd = this.s !== 0;
    return { x: this.x(u, v), z: this.z(u, v), sx: odd ? sv : su, sz: odd ? su : sv };
  }

  box(k: string, u: number, y: number, v: number, su: number, sy: number, sv: number): void {
    const r = this.rect(u, v, su, sv);
    this.bk.in(LAYER.mobiliario, () => this.bk.box(k, r.x, y, r.z, r.sx, sy, r.sz));
  }

  geo(k: string, g: Parameters<Buckets['geo']>[1], u: number, y: number, v: number, su: number, sy: number, sv: number, turn: number = 0): void {
    this.bk.in(LAYER.mobiliario, () => this.bk.geo(k, g, this.x(u, v), y, this.z(u, v), su, sy, sv, (this.quarter + turn) * TURN));
  }

  floor(k: string, u: number, v: number, su: number, sv: number, c: string): void {
    this.lot.paint(this.bk, k, this.rect(u, v, su, sv), c);
  }

  block(u: number, v: number, su: number, sv: number): void {
    const r = this.lot.surface(this.rect(u, v, su, sv));
    this.bk.solid(r.x, r.z, r.sx / 2, r.sz / 2);
  }

  plant(kind: TreeKind | null, u: number, v: number, scale: number, salt: number): void {
    const look = this.roll(S_LOOK + salt);
    const trunk = (2.1 + look * 0.5) * scale, wide = (2.5 + look * 0.8) * scale, tall = (2.5 + look * 0.6) * scale;
    const x = this.x(u, v), z = this.z(u, v);
    const y = plantedGround(this.bk, this.lot, x, z, GROUND + 0.02);
    if (kind) this.bk.plant(kind, salt, x, y, z, trunk, wide, tall, look * 6.28);
    else this.bk.tree(salt, x, y, z, trunk, wide, tall, look * 6.28);
    this.bk.solid(x, z, 0.25, 0.25);
  }

  scatter(max: number, gap: number, clear: Clear, scale: number, kind: TreeKind | null = null): void {
    const step = Math.max(gap, Math.sqrt((this.su * this.sv) / max));
    const nu = Math.floor(this.su / step), nv = Math.floor(this.sv / step);
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const salt = i * 41 + j;
        if (this.roll(S_SCATTER + 1200 + Math.floor(i / GLADE) * 53 + Math.floor(j / GLADE)) < GLADE_SHARE) continue;
        const u = -this.su / 2 + (i + 0.5) * (this.su / nu) + (this.roll(S_SCATTER + salt) - 0.5) * step * 0.7;
        const v = -this.sv / 2 + (j + 0.5) * (this.sv / nv) + (this.roll(S_SCATTER + 400 + salt) - 0.5) * step * 0.7;
        if (!clear(u, v)) continue;
        this.plant(kind, u, v, scale * (0.85 + 0.45 * this.roll(S_SCATTER + 800 + salt)), salt);
      }
    }
  }

  lamp(u: number, v: number, du: number, dv: number): void {
    const x = this.x(u, v), z = this.z(u, v);
    lamp(this.bk, this.gfx, x, z, du * this.c + dv * this.s, -du * this.s + dv * this.c);
  }
}

export function siteOf(bk: Buckets, lot: Lot, gfx: GraphicsService, f: Frame, su: number, sv: number, roll: Roll, style: BuildingStyle, quarter: number = Math.floor(roll(S_TURN) * 4)): Site {
  return new Site(bk, lot, gfx, f, su, sv, roll, style, quarter);
}

function water(s: Site, cu: number, cv: number, r: number, seed: number): void {
  s.geo('parkPath', blobGeo(seed), cu, deck(1), cv, r * 1.12, 1, r * 1.12);
  s.geo('parkWater', blobGeo(seed), cu, deck(2), cv, r, 1, r);
  s.geo('parkWaterDeep', blobGeo(seed), cu, deck(3), cv, r * 0.66, 1, r * 0.66);
  const hit = r * 0.74;
  s.bk.solid(s.x(cu, cv), s.z(cu, cv), hit, hit);
}

function waterReach(cu: number, cv: number, r: number, seed: number, v: number, dir: number): number {
  let d = 0;
  while (inBlob(cu + dir * (d + WATER_SCAN), v, cu, cv, r, seed)) d += WATER_SCAN;
  return d;
}

/** Strips inscribed in the water blob: the shore stays drivable, the water does not. */
function waterSolids(s: Site, cu: number, cv: number, r: number, seed: number): void {
  const half = r * WATER_MAX_RADIUS;
  const strips = Math.ceil((2 * half) / WATER_STRIP);
  const h = (2 * half) / strips;
  for (let i = 0; i < strips; i++) {
    const v0 = cv - half + i * h, vMid = v0 + h / 2, v1 = v0 + h;
    if (!inBlob(cu, v0, cu, cv, r, seed) || !inBlob(cu, v1, cu, cv, r, seed)) continue;
    let left = Infinity, right = Infinity;
    for (const v of [v0, vMid, v1]) {
      left = Math.min(left, waterReach(cu, cv, r, seed, v, -1));
      right = Math.min(right, waterReach(cu, cv, r, seed, v, 1));
    }
    if (left + right < WATER_SCAN) continue;
    const box = s.rect(cu + (right - left) / 2, vMid, left + right, h);
    s.bk.solid(box.x, box.z, box.sx / 2, box.sz / 2);
  }
}

function shoreLife(s: Site, cu: number, cv: number, r: number, seed: number): void {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.28 + s.roll(1800 + i) * 0.8;
    const d = r * (0.9 + 0.05 * Math.sin(2 * a + seed * 1.7));
    if (i % 2 === 0) s.geo('treeSage', reedGeo(), cu + Math.cos(a) * d, GROUND + 0.07, cv + Math.sin(a) * d, 1.3, 1, 1.3);
    else s.geo('treeDeep', lilyGeo(), cu + Math.cos(a) * d * 0.78, deck(4), cv + Math.sin(a) * d * 0.78, 2.2, 1, 2.2);
  }
}

function fountain(s: Site, u: number, v: number, size: number): void {
  s.geo('parkTile', discGeo(), u, deck(1), v, size * 2.1, 1, size * 2.1);
  s.geo('marble', fountainGeo(), u, GROUND + 0.04, v, size, size * 0.8, size);
  s.geo('parkWater', fountainWater(), u, GROUND + 0.04, v, size, size * 0.8, size);
  s.block(u, v, size * 1.6, size * 1.6);
}

function rocks(s: Site, u: number, v: number, count: number, spread: number): void {
  for (let i = 0; i < count; i++) {
    const a = s.roll(1900 + i) * 6.28, d = spread * Math.sqrt(s.roll(1950 + i));
    const size = 0.9 + 1.5 * s.roll(1990 + i);
    s.geo('parkRock', rockGeo(i), u + Math.cos(a) * d, GROUND, v + Math.sin(a) * d, size, size, size * 1.2, i % 4);
  }
  s.block(u, v, spread, spread);
}

export function bigLake(s: Site): void {
  const seed = Math.floor(s.roll(1401) * 5);
  const r = Math.min(s.su, s.sv) * 0.33;
  const loop = smoothPath(Array.from({ length: 10 }, (_, i): Pt => {
    const a = (i / 10) * 6.28;
    return [Math.cos(a) * r * 1.3 * (1 + 0.14 * Math.sin(2 * a + seed * 1.7)), Math.sin(a) * r * 1.3 * (1 + 0.14 * Math.sin(2 * a + seed * 1.7))];
  }), 40, true);
  s.geo('lawnLight', blobGeo(seed + 2), 0, deck(0), 0, r * 1.45, 1, r * 1.45);
  s.geo('parkPath', ribbonGeo(`lakeLoop-${seed}-${Math.round(r)}`, loop, 2.4), 0, deck(1), 0, 1, 1, 1);
  water(s, 0, 0, r, seed);
  shoreLife(s, 0, 0, r, seed);
  const island = r * 0.22;
  s.geo('lawnLight', blobGeo(seed + 1), r * 0.2, deck(4), -r * 0.16, island, 1, island);
  s.plant(WILLOW, r * 0.2, -r * 0.16, 1.3, 3);
  const dock = r * 0.95;
  s.box('shopWood', dock - 3, GROUND + 0.28, 0, 7, 0.12, 1.5);
  for (const e of [-1, 1]) for (const f of [0, 3, 6]) s.box('shopWood', dock - f, GROUND + 0.13, e * 0.6, 0.14, 0.3, 0.14);
  s.geo('boatWhite', boatGeo(), dock - 7.5, GROUND + 0.07, 2, 1.3, 1, 1.3, 1);
  s.geo('boatRed', boatGeo(), dock - 4.2, GROUND + 0.07, -2.4, 1.3, 1, 1.3, 3);
  s.geo('boatWhite', boatGeo(), -r * 0.4, GROUND + 0.07, r * 0.42, 1.3, 1, 1.3, 2);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.28 + 0.4;
    s.plant(WILLOW, Math.cos(a) * r * 1.5, Math.sin(a) * r * 1.42, 1.15, 40 + i);
  }
  s.scatter(110, TREE_GAP - 1.2, (u, v) => !inBlob(u, v, 0, 0, r, seed, 6) && !nearPath(u, v, loop, 3), 1.5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * 6.28 + 0.8;
    s.lamp(Math.cos(a) * r * 1.62, Math.sin(a) * r * 1.62, -Math.sign(Math.cos(a)), 0);
  }
}

export function centralPark(s: Site): void {
  const { su, sv } = s;
  const lawnR = Math.min(su, sv) * 0.25;
  const lawnU = -su * 0.12, lawnV = -sv * 0.08;
  const pondU = su * 0.27, pondV = sv * 0.26, pondR = Math.min(su, sv) * 0.15;
  const terraceU = su * 0.28, terraceV = -sv * 0.22;
  s.geo('lawnLight', blobGeo(4), lawnU, deck(0), lawnV, lawnR, 1, lawnR);
  const loop = smoothPath([[lawnU - lawnR * 1.3, lawnV], [lawnU - lawnR * 0.7, lawnV - lawnR * 1.35], [lawnU + lawnR, lawnV - lawnR * 1.3], [terraceU, terraceV],
    [pondU - pondR * 1.4, pondV - pondR * 1.2], [lawnU + lawnR * 0.2, lawnV + lawnR * 1.45], [lawnU - lawnR * 1.1, lawnV + lawnR * 1.1]], 56, true);
  s.geo('parkPath', ribbonGeo(`centralLoop-${Math.round(su)}-${Math.round(sv)}`, loop, 2.6), 0, deck(1), 0, 1, 1, 1);
  const spur = smoothPath([[-su / 2, sv * 0.3], [-su * 0.2, sv * 0.36], [lawnU + lawnR * 0.2, lawnV + lawnR * 1.45]], 16);
  s.geo('parkPath', ribbonGeo(`centralSpur-${Math.round(su)}-${Math.round(sv)}`, spur, 2.2), 0, deck(1), 0, 1, 1, 1);
  water(s, pondU, pondV, pondR, 2);
  shoreLife(s, pondU, pondV, pondR, 2);
  s.geo('parkRock', bridgeGeo(), pondU - pondR * 0.1, GROUND + 0.5, pondV - pondR * 0.92, 8, 0.9, 2.4);
  fountain(s, terraceU, terraceV, 3.6);
  s.geo('domeWhite', gazeboGeo(false), lawnU - lawnR * 0.2, GROUND + 0.04, lawnV + lawnR * 1.95, 3.2, 3.6, 3.2);
  s.geo('houseRoofTeal', gazeboGeo(true), lawnU - lawnR * 0.2, GROUND + 0.04, lawnV + lawnR * 1.95, 3.2, 3.6, 3.2);
  s.block(lawnU - lawnR * 0.2, lawnV + lawnR * 1.95, 5.6, 5.6);
  rocks(s, -su * 0.34, sv * 0.04, 7, 4.6);
  rocks(s, su * 0.1, sv * 0.4, 4, 3);
  const clear: Clear = (u, v) => !inBlob(u, v, lawnU, lawnV, lawnR, 4, 3) && !inBlob(u, v, pondU, pondV, pondR, 2, 3.6) && !nearPath(u, v, loop, 3) && !nearPath(u, v, spur, 2.8)
    && Math.hypot(u - terraceU, v - terraceV) > 9 && Math.hypot(u - lawnU + lawnR * 0.2, v - lawnV - lawnR * 1.95) > 5 && Math.hypot(u + su * 0.34, v - sv * 0.04) > 6;
  s.scatter(130, TREE_GAP - 1.2, clear, 1.6);
  s.lamp(terraceU - 7, terraceV, 1, 0);
  s.lamp(lawnU + lawnR, lawnV - lawnR * 1.6, 0, 1);
}

function oca(s: Site, u: number, v: number, r: number): void {
  s.geo('domeWhite', domeGeo2(), u, GROUND, v, r, r * 0.42, r);
  s.geo('shopFrame', slitRing(18), u, GROUND + r * 0.1, v, r, r * 0.42, r);
  s.block(u, v, r * 1.5, r * 1.5);
}

export function ibirapuera(s: Site): void {
  const { su, sv } = s;
  const lakeU = su * 0.2, lakeV = sv * 0.22, lakeR = Math.min(su, sv) * 0.24;
  s.geo('lawnLight', blobGeo(5), -su * 0.12, deck(0), sv * 0.02, Math.min(su, sv) * 0.2, 1, Math.min(su, sv) * 0.2);
  water(s, lakeU, lakeV, lakeR, 3);
  shoreLife(s, lakeU, lakeV, lakeR, 3);
  const walk = smoothPath([[-su * 0.44, -sv * 0.3], [-su * 0.2, -sv * 0.08], [-su * 0.02, -sv * 0.3], [su * 0.2, -sv * 0.16], [su * 0.42, -sv * 0.3]], 40);
  const marqueeY = GROUND + 3.9;
  s.geo('parkTile', ribbonGeo(`ibiraFloor-${Math.round(su)}`, walk, 8.4), 0, deck(1), 0, 1, 1, 1);
  s.geo('domeWhite', marqueeGeo(walk, 7), 0, marqueeY, 0, 1, 1, 1);
  s.geo('domeWhite', pillarRow(walk, 7, 3.9, 4), 0, GROUND, 0, 1, 1, 1);
  const trail = smoothPath([[-su * 0.2, -sv * 0.08], [-su * 0.1, sv * 0.2], [lakeU - lakeR * 1.25, lakeV + lakeR], [lakeU, lakeV + lakeR * 1.4], [su * 0.44, sv * 0.46]], 34);
  s.geo('parkPath', ribbonGeo(`ibiraTrail-${Math.round(su)}`, trail, 2.4), 0, deck(2), 0, 1, 1, 1);
  const ocaU = -su * 0.27, ocaV = -sv * 0.3, ocaR = 7.5;
  oca(s, ocaU, ocaV, ocaR);
  const audU = su * 0.28, audV = -sv * 0.33;
  s.geo('domeWhite', wedgeGeo(), audU, GROUND, audV, 13, 9, 11);
  s.geo('tongueRed', tongueGeo(), audU - 1, GROUND + 0.2, audV + 5, 7, 5, 8);
  s.block(audU, audV, 13, 11);
  const pavU = -su * 0.26, pavV = sv * 0.24, pavL = 24, pavW = 11;
  s.geo('domeWhite', vPilotis(6), pavU, GROUND, pavV, pavL, 4, pavW);
  s.box('domeWhite', pavU, GROUND + 5.9, pavV, pavL, 3.8, pavW);
  s.box('windowGlass', pavU, GROUND + 5.9, pavV, pavL + 0.06, 2, pavW + 0.06);
  s.block(pavU, pavV, pavL, pavW);
  const obeliskU = su * 0.42, obeliskV = -sv * 0.02;
  s.box('marble', obeliskU, GROUND + 0.3, obeliskV, 4, 0.6, 4);
  s.geo('marble', needleGeo(), obeliskU, GROUND + 0.6, obeliskV, 1.8, 17, 1.8);
  s.block(obeliskU, obeliskV, 4, 4);
  const open: Clear = (u, v) => !inBlob(u, v, lakeU, lakeV, lakeR, 3.4) && !nearPath(u, v, walk, 7) && !nearPath(u, v, trail, 2.8) && Math.hypot(u - ocaU, v - ocaV) > ocaR + 2
    && !(Math.abs(u - audU) < 9.5 && Math.abs(v - audV) < 14) && !(Math.abs(u - pavU) < pavL / 2 + 2 && Math.abs(v - pavV) < pavW / 2 + 2) && Math.hypot(u - obeliskU, v - obeliskV) > 5;
  s.scatter(120, TREE_GAP - 1.2, open, 1.5);
  s.scatter(20, 12, (u, v) => open(u + 3, v - 3) && Math.abs(u) > su * 0.1, 1.2, PALM);
  s.lamp(-su * 0.02, -sv * 0.08, 0, 1);
}

function parterre(s: Site, u: number, v: number, su: number, sv: number): void {
  s.floor('lawnLight', u, v, su, sv, 'green');
  s.geo('hedgeLeaf', parterreGeo(), u, GROUND + 0.03, v, su, 0.5, sv);
  s.block(u, v, su, sv);
}

export function formalGarden(s: Site): void {
  const { su, sv } = s;
  s.floor('parkGravel', 0, 0, su, sv, 'paved');
  const house = 26, deep = 12;
  const hv = -sv / 2 + deep / 2 + 3;
  s.geo('windowGlass', barrelRoof(), 0, GROUND + 3, hv, house, 7, deep);
  s.geo('shopSteel', ribFrames(9), 0, GROUND + 3, hv, house, 7, deep);
  s.box('domeWhite', 0, GROUND + 1.5, hv, house, 3, deep);
  s.box('windowGlass', 0, GROUND + 1.6, hv, house + 0.08, 2.2, deep + 0.08);
  s.block(0, hv, house, deep);
  const rows = 2, cols = 3;
  const w = (su - 18) / cols, d = (sv - deep - 16) / rows;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const u = (i - (cols - 1) / 2) * (w + 3), v = hv + deep / 2 + 7 + (j + 0.5) * (d + 2);
      if (i === 1 && j === 0) continue;
      parterre(s, u, v, w - 2, d - 2);
    }
  }
  const midV = hv + deep / 2 + 7 + 0.5 * (d + 2);
  fountain(s, 0, midV, Math.min(4.4, (w - 2) / 3));
  const rowV0 = hv + deep / 2 + 6, rowV1 = rowV0 + rows * (d + 2) - 4;
  for (const e of [-1, 1]) {
    for (let i = 0; i < 5; i++) s.plant(null, e * (w + 3) / 2, rowV0 + (i / 4) * (rowV1 - rowV0), 1.05, 30 + i * 2 + (e > 0 ? 1 : 0));
  }
  const alleyU = su / 2 - 3.6;
  for (const e of [-1, 1]) {
    for (let i = 0; i < 7; i++) s.plant(CYPRESS, e * alleyU, -sv / 2 + 6 + (i + 0.5) * ((sv - 10) / 7), 1.1, i * 3 + (e > 0 ? 1 : 2));
  }
  for (let i = 0; i < 5; i++) {
    const u = (i - 2) * ((su - 14) / 5);
    s.plant(null, u, sv / 2 - 3.4, 1.3, 20 + i);
  }
  for (const e of [-1, 1]) {
    s.box('marble', e * 7, GROUND + 0.5, hv + deep / 2 + 3, 0.8, 1, 0.8);
    s.box('parkRock', e * 7, GROUND + 1.4, hv + deep / 2 + 3, 0.5, 0.9, 0.4);
    s.lamp(e * (su * 0.26), midV, -e, 0);
  }
}

/** Back of a stand by quarter turn: the side the rows climb toward. */
const BACK: readonly (readonly [number, number])[] = [[0, -1], [-1, 0], [0, 1], [1, 0]];
const WALL = 0.32, GATE_EVERY = 9;

/** Concrete terrace with bench rows, closed at the back by a pilot brick wall with a cream coping and gates. */
function stand(s: Site, key: string, u: number, v: number, len: number, height: number, depth: number, rows: number, turn: number): void {
  s.geo('standConcrete', standGeo(rows, false), u, GROUND, v, len, height, depth, turn);
  s.geo(key, standGeo(rows, true), u, GROUND, v, len, height, depth, turn);
  const [bu, bv] = BACK[turn];
  const along = bu === 0;
  const wu = u + bu * (depth / 2 + WALL / 2), wv = v + bv * (depth / 2 + WALL / 2);
  const top = height + 0.5;
  s.box('standBrick', wu, GROUND + top / 2, wv, along ? len + 2 * WALL : WALL, top, along ? WALL : len + 2 * WALL);
  s.box('shopTrimSand', wu, GROUND + top + 0.09, wv, along ? len + 2 * WALL + 0.16 : WALL + 0.16, 0.18, along ? WALL + 0.16 : len + 2 * WALL + 0.16);
  s.box('shopTrimSand', wu, GROUND + 0.25, wv, along ? len + 2 * WALL + 0.08 : WALL + 0.08, 0.5, along ? WALL + 0.08 : len + 2 * WALL + 0.08);
  const gates = Math.max(1, Math.floor(len / GATE_EVERY));
  const gateH = Math.min(2.6, height - 0.4);
  if (gateH < 1.8) return;
  for (let i = 0; i < gates; i++) {
    const t = -len / 2 + (i + 0.5) * (len / gates);
    const gu = along ? u + t : wu + bu * (WALL / 2 + 0.03), gv = along ? wv + bv * (WALL / 2 + 0.03) : v + t;
    s.box('houseDoor', gu, GROUND + gateH / 2, gv, along ? 2.2 : 0.06, gateH, along ? 0.06 : 2.2);
    s.box('shopTrimSand', gu, GROUND + gateH + 0.12, gv, along ? 2.6 : 0.1, 0.24, along ? 0.1 : 2.6);
  }
}

function floodlight(s: Site, u: number, v: number, turn: number): void {
  const top = GROUND + 20;
  s.box('floodSteel', u, top / 2, v, 0.5, top, 0.5);
  s.box('floodSteel', u, top, v, 4.4, 0.2, 1);
  s.geo('pitchLine', floodBank(), u, top - 1.1, v, 4, 1.2, 1, turn);
  s.block(u, v, 1, 1);
}

export function football(s: Site): void {
  const { su, sv } = s;
  const seat = s.style.seats[Math.floor(s.roll(2201) * s.style.seats.length)];
  const length = Math.min(46, su - 22), width = Math.min(30, sv - 24);
  const tall = 9, deep = 8, low = 3.6, lowDeep = 3.6;
  const lane = 2;
  const outU = length / 2 + lane, outV = width / 2 + lane;
  s.floor('parkTile', 0, 0, su, sv, 'park');
  s.floor('pitchDark', 0, 0, length + 4, width + 4, 'park');
  const strips = 10;
  for (let i = 0; i < strips; i += 2) s.floor('pitchGreen', -length / 2 + (i + 0.5) * (length / strips), 0, length / strips, width, 'park');
  s.geo('pitchLine', pitchLines(length, width), 0, GROUND + 0.1, 0, 1, 1, 1);
  for (const e of [-1, 1]) {
    s.geo('pitchLine', goalGeo(false), e * length / 2, GROUND + 0.04, 0, 1.6, 2.2, 6, e > 0 ? 0 : 2);
    s.geo('bloomWhite', goalGeo(true), e * length / 2, GROUND + 0.04, 0, 1.6, 2.2, 6, e > 0 ? 0 : 2);
  }
  stand(s, seat, 0, -outV - deep / 2, length + 8, tall, deep, 10, 0);
  stand(s, seat, -outU - deep / 2, 0, width + 4, tall * 0.74, deep, 8, 1);
  stand(s, seat, 0, outV + lowDeep / 2, length + 8, low, lowDeep, 4, 2);
  stand(s, seat, outU + lowDeep / 2, 0, width + 4, low, lowDeep, 4, 3);
  const roofLow = GROUND + tall + 2.6, roofRise = 1.3, roofDeep = deep * 1.25;
  const roofV = -outV - deep + roofDeep / 2 - 0.3;
  s.geo('euZinc', shedRoof(), 0, roofLow, roofV, length + 6, roofRise, roofDeep, 0);
  s.box('tongueRed', 0, roofLow - 0.12, roofV + roofDeep / 2, length + 6.1, 0.42, 0.14);
  for (let i = 0; i < 6; i++) {
    const u = -length / 2 + (i + 0.5) * (length / 6), y0 = GROUND + tall;
    s.box('floodSteel', u, (y0 + roofLow + roofRise) / 2, -outV - deep + 0.45, 0.3, roofLow + roofRise - y0, 0.3);
  }
  const boardU = -outU - deep / 2, boardY = GROUND + tall * 0.74 + 1.9, boardW = width * 0.42;
  s.box('floodSteel', boardU - 0.3, (GROUND + tall * 0.74 + boardY) / 2, 0, 0.24, boardY - GROUND - tall * 0.74, 0.24);
  s.box('shopTrimSand', boardU, boardY, 0, 0.5, 3, boardW + 0.3);
  s.box('shopPlateDark', boardU + 0.2, boardY, 0, 0.12, 2.6, boardW);
  s.geo('pitchLine', letterRow(PORTO_SIGN, false), boardU + 0.27, boardY - 0.45, 0, boardW * 0.8, 1, 1, 1);
  const masts: Pt[] = [];
  for (const e of [-1, 1]) for (const f of [-1, 1]) {
    const u = e * (outU + (e < 0 ? deep : lowDeep) + 1.6), v = f * (outV + (f < 0 ? deep : lowDeep) + 1.6);
    floodlight(s, u, v, 0);
    masts.push([u, v]);
  }
  const blockU = -(deep - lowDeep) / 2, blockV = blockU;
  const spanU = 2 * outU + deep + lowDeep + 2 * WALL, spanV = 2 * outV + deep + lowDeep + 2 * WALL;
  const halfU = spanU / 2 + 3, halfV = spanV / 2 + 3;
  s.block(blockU, blockV, spanU, spanV);
  s.scatter(120, TREE_GAP - 1.2, (u, v) => (Math.abs(u) > su / 2 - 9 || Math.abs(v) > sv / 2 - 9)
    && (Math.abs(u - blockU) > halfU || Math.abs(v - blockV) > halfV) && masts.every(([mu, mv]) => Math.hypot(u - mu, v - mv) > 3.5), 1.3);
  s.bk.in(LAYER.piso, () => {
    for (const e of [-1, 1]) s.bk.quad('lightPool', s.x(e * length / 4, 0), GROUND + 0.12, s.z(e * length / 4, 0), length * 0.62, width * 1.1);
  });
}
