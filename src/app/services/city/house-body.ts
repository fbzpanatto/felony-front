import { HOUSE_LOOKS } from '../../models/palette';
import {
  CORNER_SEAM, Faces, Placer, ShopSink, WALL_T, WindowKind, cached, curtainPanel, doorFrame, doorLeaf, doorLight, doorMetal, doorSurround, framePanel, gableEnds, gablePrism, gableRoof, hipRoof, latticeGeo, panePanel,
  ringGeo, shedPrism, shedRoof, shutterPanel, solarGeo, wallPanel, windowBox, sweptHipRoof, timberPanel,
} from './building-kit';
import type { Rect } from './geometry';
import { trimTone } from '../graphics/architectural-wall-colors';
import type { BuildingStyle } from './styles/style';
import { SIDEWALK_H } from '../../models/city-levels';
import { ENTRY_RISE, houseEntry } from './house-entry';

export type HouseType = 'gableU' | 'gableV' | 'hip' | 'shed' | 'modern' | 'cross' | 'machiya' | 'dormer' | 'mansard' | 'saltbox';

export interface HouseSpec {
  readonly rect: Rect;
  readonly onZ: boolean;
  readonly dir: number;
  readonly seed: number;
  readonly floors: number;
  readonly type?: HouseType;
  readonly look?: number;
  readonly porch?: boolean;
  readonly flush?: boolean;
  readonly party?: readonly [left: boolean, right: boolean];
  readonly style?: BuildingStyle;
  readonly reservationGeometry?: boolean;
}

interface House {
  readonly p: Placer;
  readonly floors: number;
  readonly h: number;
  readonly wall: string;
  readonly trim: string;
  readonly roof: string;
  readonly door: number;
  readonly doorHole: readonly [number, number];
  readonly ridgeOver: number;
  readonly kind: WindowKind;
}

export const HOUSE_BASE = SIDEWALK_H;
export const HOUSE_FLOOR_H = 3.0;
export const HOUSE_TYPES: readonly HouseType[] = ['gableU', 'gableV', 'hip', 'shed', 'modern', 'cross', 'machiya', 'dormer', 'mansard', 'saltbox'];

const WINDOW_KINDS: readonly WindowKind[] = ['std', 'tall', 'wide', 'square'];
const OVERHANG = 0.5;
const NIGHT_PANES = 0.55;
const BAY = 3;
const KOSHI_LAP = 0.16;
const KOSHI_OUT = 0.14;

function walls(h: House, kind: WindowKind, shutters: boolean, spec: HouseSpec): number {
  const { p, floors, wall } = h;
  const { party, reservationGeometry } = spec;
  const style = spec.style?.key;
  const frame = reservationGeometry || !style ? h.trim
    : style === 'chinese' ? 'cnTimberRed'
      : style === 'japanese' || style === 'korean' || style === 'german' ? 'houseTrimWood'
        : style === 'portuguese' ? 'centralBlue' : 'centralBronze';
  const height = h.h - HOUSE_BASE;
  const cols = Math.max(2, Math.min(4, Math.round(p.w / BAY)));
  const skip = Math.floor(p.roll(2) * cols);
  const hole = p.frontSign > 0 ? skip : cols - 1 - skip;
  const side = Math.max(1, Math.min(4, Math.round(p.d / BAY)));
  const faces: [number, number, number, number, number, number, number][] = [
    [cols, hole, p.w, 0, p.d / 2, 0, 1],
    [cols, -1, p.w, 0, -p.d / 2, 0, -1],
    [side, -1, p.d, -p.w / 2, 0, -1, 0],
    [side, -1, p.d, p.w / 2, 0, 1, 0],
  ];
  faces.forEach(([n, gap, span, u, v, nu, nv], i) => {
    if (nu !== 0 && party?.[nu < 0 ? 0 : 1]) {
      p.box(wall, u - nu * WALL_T / 2, HOUSE_BASE + height / 2, v, WALL_T, height, span - 2 * CORNER_SEAM);
      return;
    }
    p.piece(wall, wallPanel(kind, n, floors, gap, true, true), u, HOUSE_BASE, v, span, height, 1, nu, nv);
    p.piece(frame, framePanel(kind, n, floors, gap), u, HOUSE_BASE, v, span, height, 1, nu, nv);
    const curtain = curtainPanel(kind, n, floors, i, gap);
    if (curtain) p.piece('shopCurtain', curtain, u, HOUSE_BASE, v, span, height, 1, nu, nv);
    const night = panePanel(kind, n, floors, i + 4, NIGHT_PANES, gap);
    if (night) p.piece('windowGlow', night, u, HOUSE_BASE, v, span, height, 1.04, nu, nv);
    if (shutters && i < 2) p.piece(h.trim, shutterPanel(kind, n, floors, gap), u, HOUSE_BASE, v, span, height, 1, nu, nv);
  });
  return -p.w / 2 + (skip + 0.5) * (p.w / cols);
}

function shell(h: House): void {
  const { p } = h;
  p.box('shopGlass', 0, h.h / 2, 0, p.w - 2 * WALL_T, h.h, p.d - 2 * WALL_T);
  const plinth = HOUSE_BASE + ENTRY_RISE / 2;
  p.box(h.trim, 0, plinth / 2, 0, p.w + 0.1, plinth, p.d + 0.1);
}

function front(h: House, porch: boolean, contemporary: boolean, spec: HouseSpec): void {
  const { p } = h;
  const v = p.d / 2;
  if (spec.reservationGeometry) {
    p.piece(h.wall, doorSurround(h.doorHole[0], h.doorHole[1]), h.door, HOUSE_BASE, v, 1, 1, 1, 0, 1);
    p.piece(h.trim, doorFrame(), h.door, HOUSE_BASE, v, 1, 1, 1, 0, 1);
    p.piece('houseDoor', doorLeaf(), h.door, HOUSE_BASE, v, 1, 1, 1, 0, 1);
    p.piece('shopSteel', doorMetal(), h.door, HOUSE_BASE, v, 1, 1, 1, 0, 1);
    p.piece('shopSkylight', doorLight(), h.door, HOUSE_BASE, v, 1, 1, 1, 0, 1);
  } else {
    houseEntry(p, h.door, HOUSE_BASE, v, ...h.doorHole, h.wall, h.trim, spec.style?.key, porch);
    const [partyLeft, partyRight] = spec.party ?? [false, false];
    const [left, right] = p.frontSign > 0 ? [partyLeft, partyRight] : [partyRight, partyLeft];
    const door = p.frontSign * h.door, opening = Math.min(1.42, h.doorHole[0] * 0.8) / 2 + 0.065;
    const high = h.kind === 'tall' ? 0.34 : 0.62;
    const low = cached(`house-plinth-${p.w}-${p.d}-${door}-${opening}-${high}-${left}-${right}`, () => {
      const f = new Faces();
      const x = p.w / 2, z = p.d / 2, reach = 0.029;
      const l = -x - (left ? 0 : reach), r = x + (right ? 0 : reach);
      const front = (a: number, b: number): void =>
        f.poly([[a, 0, z + reach], [b, 0, z + reach], [b, high, z + reach], [a, high, z + reach]]);
      front(l, door - opening);
      front(door + opening, r);
      f.poly([[r, 0, -z - reach], [l, 0, -z - reach], [l, high, -z - reach], [r, high, -z - reach]]);
      if (!left) f.poly([[l, 0, -z - reach], [l, 0, z + reach], [l, high, z + reach], [l, high, -z - reach]]);
      if (!right) f.poly([[r, 0, z + reach], [r, 0, -z - reach], [r, high, -z - reach], [r, high, z + reach]]);
      return f.build();
    });
    const style = spec.style?.key;
    const wainscot = style === 'japanese' || style === 'chinese' || style === 'korean' ? 'houseTrimWood' : 'centralStone';
    p.piece(wainscot, low, 0, HOUSE_BASE, 0, 1, 1, 1, 0, 1);
  }
  if (!porch) {
    const canopy = cached(`house-door-canopy-${contemporary}`, () => {
      const f = new Faces();
      const tip = contemporary ? 0.49 : 0.44;
      const edge = contemporary ? 0 : -0.7;
      f.poly([[-0.5, 0.5, -0.5], [-tip, edge, 0.5], [tip, edge, 0.5], [0.5, 0.5, -0.5]]);
      f.poly([[-tip, edge - 0.45, 0.5], [tip, edge - 0.45, 0.5], [tip, edge, 0.5], [-tip, edge, 0.5]]);
      f.poly([[0.5, 0, -0.5], [tip, edge - 0.45, 0.5], [-tip, edge - 0.45, 0.5], [-0.5, 0, -0.5]]);
      f.poly([[-0.5, 0, -0.5], [-tip, edge - 0.45, 0.5], [-tip, edge, 0.5], [-0.5, 0.5, -0.5]]);
      f.poly([[0.5, 0, -0.5], [0.5, 0.5, -0.5], [tip, edge, 0.5], [tip, edge - 0.45, 0.5]]);
      return f.build();
    });
    p.piece(contemporary ? h.trim : h.roof, canopy, h.door, HOUSE_BASE + 2.6, v + 0.42, 1.7, 0.1, 0.9, 0, 1);
    return;
  }
  const w = 2.3;
  const depth = 1.5;
  p.box(h.trim, h.door, (HOUSE_BASE + ENTRY_RISE) / 2, v + depth / 2, w, HOUSE_BASE + ENTRY_RISE, depth);
  for (const s of [-1, 1]) p.box('shopWood', h.door + s * (w / 2 - 0.14), HOUSE_BASE + 1.3, v + depth - 0.16, 0.14, 2.6, 0.14);
  p.piece(h.roof, shedRoof(), h.door, HOUSE_BASE + 2.55, v + depth / 2 + 0.05, w + 0.4, 0.42, depth + 0.3, 0, 1);
}

function chimney(h: House, base: number, top: number): void {
  const { p } = h;
  const u = (p.roll(4) - 0.5) * (p.w - 2.4);
  const v = (p.roll(5) - 0.5) * (p.d - 2.4);
  p.box('houseChimney', u, (base + top) / 2, v, 0.75, top - base, 0.75);
  p.box(h.trim, u, top + 0.05, v, 0.95, 0.1, 0.95);
}

function eaves(h: House, y = h.h + 0.07): void {
  const { p } = h;
  p.box(h.trim, 0, y, 0, p.w + 0.14, 0.16, p.d + 0.14);
}

function pipe(h: House): void {
  const { p } = h;
  p.box('shopPipe', p.w / 2 + 0.08, h.h / 2, -p.d / 2 + 0.2, 0.1, h.h, 0.1);
}

function gable(h: House, along: boolean, rise: number): number {
  const { p } = h;
  const len = along ? p.w : p.d;
  const span = along ? p.d : p.w;
  const outer = span + 2 * (along ? OVERHANG : h.ridgeOver);
  const full = rise * (outer / span);
  const drop = full - rise;
  const nu = along ? 0 : 1;
  const nv = along ? 1 : 0;
  const ridge = len + 2 * h.ridgeOver;
  p.piece(h.wall, gableEnds(), 0, h.h, 0, len, rise, span, nu, nv);
  p.piece(h.roof, gableRoof(), 0, h.h - drop, 0, ridge, full, outer, nu, nv);
  if (along) p.box(h.trim, 0, h.h + rise + 0.03, 0, ridge - 0.08, 0.1, 0.3);
  else p.box(h.trim, 0, h.h + rise + 0.03, 0, 0.3, 0.1, ridge - 0.08);
  return h.h + rise;
}

function hip(h: House, rise: number, ridge: number, swept: boolean = false): number {
  const { p } = h;
  const along = p.w >= p.d;
  const su = p.w + 2 * h.ridgeOver, sv = p.d + 2 * OVERHANG;
  const outer = Math.min(su, sv);
  const full = rise * (outer / Math.min(p.w, p.d));
  const drop = full - rise;
  eaves(h, swept ? undefined : h.h - 0.08 - (h.ridgeOver ? 0.04 : drop));
  p.piece(h.roof, swept ? sweptHipRoof() : hipRoof(ridge), 0, h.h - drop, 0, along ? su : sv, full, along ? sv : su, along ? 0 : 1, along ? 1 : 0);
  return h.h + rise;
}

function dormers(h: House, rise: number): void {
  const { p } = h;
  const count = p.w > 8 ? 2 : 1;
  const v = p.d / 4 + 0.15;
  const y = h.h + rise * Math.max(0, 0.5 - 1.8 / p.d);
  for (let i = 0; i < count; i++) {
    const u = count === 1 ? 0 : (i === 0 ? -1 : 1) * p.w * 0.22;
    p.box(h.wall, u, y + 0.55, v, 1.5, 1.1, 1.3);
    p.box('shopGlass', u, y + 0.55, v + 0.66, 0.9, 0.7, 0.04);
    p.box('shopFrame', u, y + 0.55, v + 0.69, 0.06, 0.76, 0.03);
    p.piece(h.wall, gablePrism(), u, y + 1.1, v, 1.3, 0.6, 1.5, 1, 0);
    p.piece(h.roof, gableRoof(), u, y + 1.04, v, 1.6, 0.72, 1.8, 1, 0);
  }
}

function buildGable(h: House, along: boolean): number {
  const span = along ? h.p.d : h.p.w;
  return gable(h, along, Math.min(2.6, span * 0.3));
}

function buildShed(h: House): number {
  const { p } = h;
  const rise = Math.min(2.2, p.d * 0.24);
  p.piece(h.wall, shedPrism(), 0, h.h, 0, p.w, rise, p.d, 0, 1);
  const outer = p.d + 2 * OVERHANG;
  const full = rise * (outer / p.d);
  p.piece(h.roof, shedRoof(), 0, h.h - (full - rise) / 2, 0, p.w + 2 * h.ridgeOver, full, outer, 0, 1);
  return h.h + rise;
}

function buildSaltbox(h: House): number {
  const { p } = h;
  const ridge = -0.15 * p.d;
  const rise = Math.min(2.4, p.d * 0.24);
  for (const side of [-1, 1]) {
    const run = p.d / 2 - side * ridge;
    const center = ridge + side * run / 2;
    p.piece(h.wall, shedPrism(), 0, h.h, center, p.w, rise, run, 0, side);
    const drop = OVERHANG * rise / run;
    p.piece(h.roof, shedRoof(), 0, h.h - drop, center + side * OVERHANG / 2,
      p.w + 2 * h.ridgeOver, rise + drop, run + OVERHANG, 0, side);
  }
  return h.h + rise;
}

function buildModern(h: House): number {
  const { p } = h;
  const t = 0.22;
  p.slab(h.roof, 0, h.h + 0.05, 0, p.w - t, 0.1, p.d - t, 'edges');
  const ring = ringGeo(Math.round(t / p.w * 200) / 200, Math.round(t / p.d * 200) / 200);
  p.piece(h.wall, ring, 0, h.h, 0, p.w, 0.6, p.d, 0, 1);
  p.piece(h.trim, ring, 0, h.h + 0.6, 0, p.w + 0.1, 0.08, p.d + 0.1, 0, 1);
  p.box('shopUnit', (p.roll(6) - 0.5) * (p.w - 3), h.h + 0.5, (p.roll(7) - 0.5) * (p.d - 3), 1, 0.8, 1);
  if (p.w > 7) p.piece('shopSolar', solarGeo(), -p.w * 0.2, h.h + 0.1, p.d * 0.1, 2.6, 0.7, 1.6, 0, 1);
  return h.h + 0.7;
}

function buildCross(h: House): number {
  const { p } = h;
  const rise = Math.min(2.6, p.d * 0.3);
  const top = gable(h, true, rise);
  const span = Math.min(p.w * 0.45, 4.6);
  const len = p.d * 0.56;
  const wing = Math.min(rise * 0.92, span * 0.52);
  const u = (p.roll(8) > 0.5 ? 1 : -1) * (p.w / 2 - span / 2 - 0.2);
  const v = p.d / 2 - len / 2;
  p.piece(h.wall, gablePrism(), u, h.h, v, len, wing, span, 1, 0);
  const eave = h.ridgeOver > 0 ? 0.8 : 0.4;
  p.piece(h.roof, gableRoof(), u, h.h - 0.14, v + 0.2, len + 0.5, wing * 1.14, span + eave, 1, 0);
  return top;
}

function buildMachiya(h: House): number {
  const { p } = h;
  const top = gable(h, true, Math.min(2.2, p.d * 0.24));
  const v = p.d / 2;
  const y = HOUSE_BASE + HOUSE_FLOOR_H;
  if (h.floors > 1) p.piece(h.roof, shedRoof(), 0, y - 0.12, v + 0.42, p.w + 0.2, 0.55, 1.2, 0, 1);
  const cols = Math.max(2, Math.min(4, Math.round(p.w / BAY)));
  const bay = p.w / cols;
  const height = h.h - HOUSE_BASE;
  for (let c = 0; c < cols; c++) {
    const u = -p.w / 2 + (c + 0.5) * bay;
    if (Math.abs(u - h.door) < bay / 2) continue;
    const win = windowBox(h.kind, c, cols, 0, h.floors);
    const width = win.w * p.w + KOSHI_LAP;
    const y0 = HOUSE_BASE + win.y0 * height - KOSHI_LAP / 2, y1 = HOUSE_BASE + win.y1 * height + KOSHI_LAP / 2;
    p.piece('shopWood', latticeGeo(width), u, y0, v + KOSHI_OUT, width, y1 - y0, 1, 0, 1);
  }
  return top;
}

function buildMansard(h: House): number {
  const { p } = h;
  const rise = 1.1;
  const su = p.w + 2 * h.ridgeOver, sv = p.d + 2 * OVERHANG;
  const along = su >= sv;
  eaves(h);
  p.piece(h.roof, hipRoof(0.72), 0, h.h - 0.1, 0, along ? su : sv, rise * 2.4, along ? sv : su, along ? 0 : 1, along ? 1 : 0);
  return h.h + rise * 2.2;
}

export function houseLook(seed: number, style?: BuildingStyle): readonly [string, string, string] {
  const looks = style?.houseLooks ?? HOUSE_LOOKS;
  return looks[Math.abs(seed) % looks.length];
}

export function houseBody(sink: ShopSink, spec: HouseSpec): number {
  const p = new Placer(sink, spec.rect, spec.onZ, spec.dir, spec.seed);
  const [wall, trim, roof] = houseLook(spec.look ?? spec.seed, spec.style);
  const floors = Math.max(1, spec.floors);
  const types = spec.style?.houseTypes ?? HOUSE_TYPES;
  const type = spec.type && types.includes(spec.type) ? spec.type : p.pick(types, 30);
  const h: House = { p, floors, h: HOUSE_BASE + floors * HOUSE_FLOOR_H, wall, trim: trimTone(wall), roof, door: 0, doorHole: [0, 0], ridgeOver: spec.flush ? 0 : OVERHANG, kind: 'std' };
  shell(h);
  const kind = p.pick(WINDOW_KINDS, 3);
  const shutters = kind !== 'wide' && spec.style?.key !== 'german' && p.roll(9) < 0.4;
  const [partyLeft, partyRight] = spec.party ?? [false, false];
  const door = walls(h, kind, shutters, spec);
  if (spec.style?.key === 'german') {
    for (const [span, u, v, nu, nv] of [[p.w, 0, p.d / 2, 0, 1], [p.w, 0, -p.d / 2, 0, -1], [p.d, -p.w / 2, 0, -1, 0], [p.d, p.w / 2, 0, 1, 0]]) {
      if (nu < 0 ? partyLeft : nu > 0 && partyRight) continue;
      p.piece(trim, timberPanel(Math.max(2, Math.min(4, Math.round(span / BAY))), floors), u, HOUSE_BASE, v, span, h.h - HOUSE_BASE, 1, nu, nv);
    }
  }
  const cols = Math.max(2, Math.min(4, Math.round(p.w / BAY)));
  const { w: holeU } = windowBox(kind, 0, cols, 0, floors);
  const headShare = floors > 1 ? (1 + windowBox(kind, 0, cols, 0, 1).y0) / floors : 1;
  const house: House = { ...h, door, kind, doorHole: [holeU * p.w, headShare * (h.h - HOUSE_BASE)] };
  front(house, spec.porch !== false && type !== 'modern' && p.roll(10) < 0.45, type === 'modern' || type === 'shed', spec);
  if (!partyRight) pipe(house);
  const rise = Math.min(2.6, Math.min(p.w, p.d) * 0.3);
  let top = 0;
  switch (type) {
    case 'gableU': top = buildGable(house, true); break;
    case 'gableV': top = buildGable(house, false); break;
    case 'hip': top = hip(house, Math.min(2, Math.min(p.w, p.d) * 0.26), 0.3, spec.style?.key === 'chinese' || spec.style?.key === 'korean'); break;
    case 'shed': top = buildShed(house); break;
    case 'saltbox': top = buildSaltbox(house); break;
    case 'modern': top = buildModern(house); break;
    case 'cross': top = buildCross(house); break;
    case 'machiya': top = buildMachiya(house); break;
    case 'dormer':
      top = buildGable(house, true);
      dormers(house, rise);
      break;
    case 'mansard': top = buildMansard(house); break;
  }
  if (type !== 'modern' && type !== 'machiya' && p.roll(11) < 0.5) chimney(house, house.h, top + 0.5);
  if (p.roll(12) < 0.5) {
    const side = p.roll(13) > 0.5 ? 1 : -1;
    if (!(side < 0 ? partyLeft : partyRight)) p.box('shopUnit', side * (p.w / 2 + 0.17), HOUSE_BASE + 0.45, -p.d / 4, 0.34, 0.6, 0.85);
  }
  return door;
}

