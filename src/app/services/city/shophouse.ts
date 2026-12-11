import { hash2 } from '../../models/utils';
import type { DistrictProgram } from '../../models/types';
import { FLOOR_H, Placer, ShopSink } from './building-kit';
import {
  GROUND_H, finishRooftop, buildApartment, buildCivic, buildOffice, buildParking, buildPencil, buildPitched, buildShop, buildWarehouse,
} from './facade-parts';
import type { Job } from './facade-parts';
import { trimTone } from '../graphics/architectural-wall-colors';
import type { Rect } from './geometry';
import { gateGeo, stringLights } from './park-kit';
import { marketCorner } from './market-corner';
import { centralOffice } from './central-office';
import { freightDepot, memorial, observatory, terraceFlats } from './district-buildings';
import { gardenVilla, rowHomes, setbackTower, slabBlock } from './residential-buildings';
import { bank, cinema, cornerRestaurant, logisticsCenter, shoppingParade, supermarket, workshop } from './commercial-buildings';
import { busTerminal, hospital, library, policeStation, theater, waterTower } from './public-buildings';
import { ZONE_RECIPES } from './zone-buildings';
import { haussmannSink } from './styles/haussmann-pilot';
import { JAPANESE } from './styles/japanese';
import type { BuildingStyle, BuildingType, Mix, Recipe, Zone } from './styles/style';
import type { LobbyProfile, StorefrontPilot } from './storefront';

export type { ShopSink } from './building-kit';
export { FLOOR_H } from './building-kit';
export { GROUND_H } from './facade-parts';
export type { BuildingType } from './styles/style';

export const SHOPHOUSE: boolean = typeof localStorage === 'undefined' || localStorage.getItem('shophouse') !== '0';

export interface ShopRow {
  readonly rect: Rect;
  readonly onZ: boolean;
  readonly dir: number;
  readonly seed: number;
  readonly cap: number;
  readonly program: DistrictProgram;
  readonly theme: number;
  readonly style?: BuildingStyle;
  readonly zone?: Zone;
  readonly cornerSide?: number;
  readonly muralStreetSide?: -1 | 1;
  readonly streetFrontage?: boolean;
}

export interface ShopPlan {
  readonly zone?: Zone;
  readonly type: BuildingType;
  readonly rect: Rect;
  readonly floors: number;
  readonly alley?: boolean;
  readonly cornerSide?: number;
  readonly cornerArc?: number;
  readonly muralSide?: -1 | 1;
  readonly storefrontPilot?: StorefrontPilot;
  readonly centralOfficePilot?: boolean;
  readonly streetLobby?: boolean;
  readonly reservationGeometry?: boolean;
  readonly streetFrontage?: boolean;
}

export const MAX_FLOORS = 7;
export const MAX_OVERHANG = 1.9;

const DOUBLE_DEPTH = 20;
const INDUSTRIAL_THEME = 0.16;
const MIN_TAIL = 6;
const WAREHOUSE_H = 6.4;
const CONTAINERS_H = 3.2;
const ALLEY_W = 3.4;
const ALLEY_SHARE = 0.24;
const ALLEY_ROOM = 12;

const SIZES: Readonly<Partial<Record<BuildingType, readonly [number, number]>>> = {
  shop: [7, 13], pencil: [5.5, 7.5], apartment: [13, 22], office: [14, 24], warehouse: [15, 26], parking: [15, 22],
  pitched: [7, 12], civic: [18, 40], tower: [14, 22], hotel: [14, 22], mall: [28, 46], market: [18, 34], school: [20, 40],
  museum: [18, 40], stadium: [30, 46], factory: [18, 34], silos: [11, 20], containers: [14, 30], temple: [12, 34], clockTower: [8, 12],
  walkup: [9, 17], mainStreet: [7, 14], artDeco: [15, 24], diner: [9, 14], haussmann: [13, 24], palazzo: [11, 20], gabled: [6, 9],
  freightDepot: [14, 30], terraceFlats: [12, 24], observatory: [14, 30], memorial: [10, 26],
  rowHomes: [12, 24], gardenVilla: [10, 18], slabBlock: [18, 30], setbackTower: [16, 26], supermarket: [18, 32],
  cinema: [14, 24], bank: [14, 24], cornerRestaurant: [8, 14], shoppingParade: [16, 30], workshop: [12, 22], logisticsCenter: [20, 36],
  hospital: [20, 36], library: [16, 28], theater: [18, 30], policeStation: [14, 24], busTerminal: [20, 36], waterTower: [12, 20],
  fachwerk: [8, 16], rathaus: [18, 32], russianBlock: [14, 26], orthodoxHall: [18, 34], haveli: [12, 24], chhatriHall: [18, 34],
  chineseShop: [9, 18], guildHall: [18, 32], hanok: [12, 22], hanokHall: [18, 32], frenchCafe: [10, 18], chateau: [18, 34],
  pombaline: [9, 17], azulejoHall: [18, 32],
  colonial: [9, 18], casario: [6, 10], modernist: [14, 24],
};

const FLOORS: Readonly<Partial<Record<BuildingType, readonly [number, number]>>> = {
  shop: [1, 5], pencil: [3, 7], apartment: [3, 6], office: [3, 7], warehouse: [1, 1], parking: [2, 4], pitched: [1, 2], civic: [2, 4],
  tower: [5, 7], hotel: [4, 7], mall: [2, 3], market: [1, 1], school: [2, 3], museum: [2, 3], stadium: [3, 3], factory: [1, 1],
  silos: [3, 5], containers: [1, 1], temple: [2, 3], clockTower: [4, 7], walkup: [3, 6], mainStreet: [1, 2], artDeco: [6, 7],
  freightDepot: [1, 1], terraceFlats: [2, 5], observatory: [2, 3], memorial: [2, 4],
  rowHomes: [2, 2], gardenVilla: [2, 2], slabBlock: [3, 5], setbackTower: [4, 7], supermarket: [1, 1],
  cinema: [2, 3], bank: [2, 3], cornerRestaurant: [1, 1], shoppingParade: [1, 1], workshop: [1, 1], logisticsCenter: [1, 1],
  hospital: [3, 6], library: [2, 3], theater: [2, 3], policeStation: [2, 3], busTerminal: [1, 1], waterTower: [3, 4],
  fachwerk: [2, 4], rathaus: [2, 3], russianBlock: [3, 6], orthodoxHall: [2, 3], haveli: [2, 4], chhatriHall: [2, 3],
  chineseShop: [2, 4], guildHall: [2, 3], hanok: [1, 1], hanokHall: [2, 2], frenchCafe: [2, 4], chateau: [2, 3],
  pombaline: [2, 5], azulejoHall: [2, 3],
  diner: [1, 1], haussmann: [4, 6], palazzo: [3, 5], gabled: [3, 5], colonial: [1, 3], casario: [2, 4], modernist: [4, 7],
};

export function pickType(mix: Mix, roll: number, previous?: BuildingType): BuildingType {
  const available = mix.filter(([type]) => type !== previous);
  if (available.length === 0) return mix[0][0];
  roll *= available.reduce((sum, [, share]) => sum + share, 0);
  let at = 0;
  for (const [type, share] of available) {
    at += share;
    if (roll < at) return type;
  }
  return available[available.length - 1][0];
}

export function floorsFit(cap: number): number {
  return Math.max(1, Math.floor((cap - GROUND_H) / FLOOR_H) + 1);
}

const DEFAULT_SIZE: readonly [number, number] = [8, 16];
const DEFAULT_FLOORS: readonly [number, number] = [1, 3];
export const sizeOf = (type: BuildingType): readonly [number, number] => SIZES[type] ?? DEFAULT_SIZE;
export const floorsOf = (type: BuildingType): readonly [number, number] => FLOORS[type] ?? DEFAULT_FLOORS;

function zoneOf(row: ShopRow): Zone {
  if (row.zone) return row.zone;
  if (row.program === 'civil') return 'civic';
  if (row.theme < INDUSTRIAL_THEME) return 'industrial';
  return row.program === 'comercial' ? 'commercial' : 'residential';
}

export function shopFloors(type: BuildingType, cap: number, seed: number): number {
  const [low, high] = floorsOf(type);
  const top = Math.min(high, floorsFit(cap));
  return Math.max(Math.min(low, top), top - Math.floor(hash2(seed + 11, 23) * 2.2));
}

export function planRow(row: ShopRow): ShopPlan[] {
  const { rect: r, onZ, seed, cap } = row;
  const len = onZ ? r.sx : r.sz;
  const style = row.style ?? JAPANESE;
  const zone = zoneOf(row);
  const mix = style.mixes[zone];
  if (zone === 'civic') {
    const picked = pickType(mix, hash2(seed * 5, 31));
    const type = floorsFit(cap) < floorsOf(picked)[0] ? 'civic' : picked;
    return [{ type, zone, rect: r, floors: shopFloors(type, cap, seed) }];
  }
  const fit = floorsFit(cap);
  const spans: { type: BuildingType; span: number; alley: boolean }[] = [];
  let left = len;
  for (let i = 0; left > 0.01; i++) {
    const eligible = mix.filter(([type]) => sizeOf(type)[0] <= left && floorsOf(type)[0] <= fit);
    let type = pickType(eligible.length ? eligible : mix, hash2(seed * 5 + i, 31), spans[i - 1]?.type);
    if (fit < floorsOf(type)[0]) type = style.fallback[i % 2];
    const [min, max] = sizeOf(type);
    if (left < min) type = style.fallback[0];
    const [lo, hi] = sizeOf(type);
    let span = lo + (hi - lo) * hash2(seed * 3 + i, 37);
    if (span > left || left - span < MIN_TAIL) span = left;
    if (max < 0) span = left;
    left -= span;
    const alley = zone !== 'industrial' && left > ALLEY_ROOM && hash2(seed * 7 + i, 41) < ALLEY_SHARE;
    if (alley) left -= ALLEY_W;
    spans.push({ type, span, alley });
  }
  let at = -len / 2;
  const even = shopFloors(spans[0].type, cap, seed * 3);
  return spans.map(({ type, span, alley }, i) => {
    const mid = at + span / 2;
    at += span + (alley ? ALLEY_W : 0);
    const rect = onZ ? { x: r.x + mid, z: r.z, sx: span, sz: r.sz } : { x: r.x, z: r.z + mid, sx: r.sx, sz: span };
    const corner = row.cornerSide === -1 && i === 0 || row.cornerSide === 1 && i === spans.length - 1;
    if (corner && span >= 8 && span <= 28) return { type: 'cornerRestaurant', zone, rect, floors: 1, alley, cornerSide: row.cornerSide };
    const [low, high] = floorsOf(type);
    const floors = style.evenRow ? Math.max(low, Math.min(high, even)) : shopFloors(type, cap, seed * 3 + i);
    return { type, zone, rect, floors: Math.min(floors, Math.max(1, fit)), alley };
  });
}

function wallHeight(type: BuildingType, floors: number): number {
  if (type === 'warehouse' || type === 'factory' || type === 'market' || type === 'freightDepot') return WAREHOUSE_H;
  if (type === 'supermarket' || type === 'cornerRestaurant' || type === 'shoppingParade' || type === 'workshop' || type === 'logisticsCenter' || type === 'busTerminal') return WAREHOUSE_H;
  if (type === 'containers') return CONTAINERS_H;
  if (type === 'hanok') return 5.2;
  return GROUND_H + (floors - 1) * FLOOR_H;
}

const RECIPES: Readonly<Partial<Record<BuildingType, Recipe>>> = {
  shop: buildShop, pencil: buildPencil, apartment: buildApartment, office: buildOffice, warehouse: buildWarehouse,
  freightDepot, terraceFlats, observatory, memorial,
  rowHomes, gardenVilla, slabBlock, setbackTower, supermarket, cinema, bank, cornerRestaurant, shoppingParade,
  workshop, logisticsCenter, hospital, library, theater, policeStation, busTerminal, waterTower,
  parking: buildParking, pitched: buildPitched, civic: buildCivic, ...ZONE_RECIPES,
};

const STREET_LOBBIES: Readonly<Partial<Record<BuildingType, LobbyProfile>>> = {
  tower: 'office', setbackTower: 'office', office: 'office', bank: 'civic',
  civic: 'civic', school: 'civic', library: 'civic', theater: 'civic', policeStation: 'civic',
  walkup: 'residential', terraceFlats: 'residential',
};

export function streetLobbyProfile(type: BuildingType): LobbyProfile | undefined {
  return STREET_LOBBIES[type];
}

export function buildUnit(sink: ShopSink, plan: ShopPlan, onZ: boolean, dir: number, seed: number, left: boolean, right: boolean, back: boolean, style: BuildingStyle = JAPANESE, freeLeft: boolean = left, freeRight: boolean = right): void {
  const haussmann = plan.type === 'haussmann' && (style.key === 'european' || style.key === 'french');
  const p = new Placer(haussmann ? haussmannSink(sink) : sink, plan.rect, onZ, dir, seed);
  const [wall, trim] = plan.type === 'civic' ? style.civicWall : p.pick(style.walls, 1);
  const recipe = style.recipes[plan.type] ?? RECIPES[plan.type] ?? buildShop;
  const muralSide = plan.muralSide;
  const mural = plan.type === 'pencil' && plan.floors >= 5 && p.d >= 5.5
    && (muralSide === -1 ? freeLeft : muralSide === 1 && freeRight);
  const job: Job = {
    p, zone: plan.zone, floors: plan.floors, h: wallHeight(plan.type, plan.floors), wall, trim: haussmann ? trim : trimTone(wall),
    accent: trim, left, right, back, freeLeft, freeRight, style, muralSide: mural ? muralSide : undefined,
    simpleUpperSideWindows: plan.type === 'pencil' || plan.type === 'gabled',
    windowSurface: haussmann ? 'haussmann_window' : undefined, storefrontPilot: plan.storefrontPilot,
    streetFrontage: plan.streetFrontage, reservationGeometry: plan.reservationGeometry, lobbyFinish: plan.streetLobby ? streetLobbyProfile(plan.type) : undefined,
  };
  if (plan.centralOfficePilot && plan.type === 'office') centralOffice(job);
  else if (plan.cornerSide && plan.type === 'cornerRestaurant') marketCorner(job, plan.cornerSide, plan.cornerArc);
  else recipe(job);
  finishRooftop(job);
}

function shopLine(sink: ShopSink, row: ShopRow, back: boolean): void {
  const plans = planRow(row);
  const heights = plans.map((plan) => wallHeight(plan.type, plan.floors) - (plan.type === 'haussmann' || plan.type === 'terraceFlats' ? FLOOR_H : 0));
  plans.forEach((plan, i) => {
    const after = i > 0 && plans[i - 1].alley === true;
    const prev = i > 0 && !after ? heights[i - 1] : 0;
    const next = i < plans.length - 1 && !plan.alley ? heights[i + 1] : 0;
    const muralSide = row.muralStreetSide;
    const streetEnd = muralSide === -1 ? i === 0 : muralSide === 1 && i === plans.length - 1;
    buildUnit(sink, { ...plan, muralSide: streetEnd ? muralSide : undefined, streetFrontage: row.streetFrontage },
      row.onZ, row.dir, row.seed * 5 + i + 1, prev < heights[i], next < heights[i], back, row.style,
      i === 0 || after, i === plans.length - 1 || plan.alley === true);
    if (plan.alley) alleyWay(sink, plan.rect, row);
  });
}

/** Viela: fura a fileira e mostra o pátio. Portão na calçada porque o lote inteiro é colisão. */
function alleyWay(sink: ShopSink, r: Rect, row: ShopRow): void {
  const rect: Rect = row.onZ
    ? { x: r.x + (r.sx + ALLEY_W) / 2, z: r.z, sx: ALLEY_W, sz: r.sz }
    : { x: r.x, z: r.z + (r.sz + ALLEY_W) / 2, sx: r.sx, sz: ALLEY_W };
  const p = new Placer(sink, rect, row.onZ, row.dir, row.seed);
  p.box('parkPathDark', 0, 0.55, 0, p.w, 0.06, p.d);
  p.piece('euIron', gateGeo(), 0, 0.55, p.d / 2 - 0.2, p.w, 2.2, 1, 0, 1);
  for (const v of [p.d * 0.3, 0, -p.d * 0.3]) {
    p.piece('shopFrame', stringLights(false), 0, 4.6, v, p.w, 1, 1, 0, 1);
    p.piece('signAmber', stringLights(true), 0, 4.6, v, p.w, 1, 1, 0, 1);
  }
}

export function shopRow(sink: ShopSink, row: ShopRow): void {
  const { rect: r, onZ, dir } = row;
  const depth = onZ ? r.sz : r.sx;
  if (depth < DOUBLE_DEPTH || row.program === 'civil') {
    shopLine(sink, row, true);
    return;
  }
  const half = depth / 2;
  const shift = dir * (half / 2);
  const front: Rect = onZ ? { x: r.x, z: r.z + shift, sx: r.sx, sz: half } : { x: r.x + shift, z: r.z, sx: half, sz: r.sz };
  const back: Rect = onZ ? { x: r.x, z: r.z - shift, sx: r.sx, sz: half } : { x: r.x - shift, z: r.z, sx: half, sz: r.sz };
  shopLine(sink, { ...row, rect: front }, false);
  shopLine(sink, { ...row, rect: back, dir: -dir, seed: row.seed + 101, cornerSide: 0, muralStreetSide: undefined }, false);
}
