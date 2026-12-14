import type { GraphicsService } from '../graphics.service';
import { parkedCar } from './building-kit';
import type { Buckets } from './buckets';
import type { Rect } from './geometry';
import type { Lot } from './lot';
import { Site, siteOf } from './landmarks';
import { cafeSetGeo, fenceRing, pitchLines, stringLights, sunbedRow, umbrellaGeo } from './park-kit';
import { bedRows } from './park-flora';
import { bench, GROUND } from './squares';
import type { BuildingStyle, StyleKey, Zone } from './styles/style';

type Yard = 'garden' | 'allotment' | 'terrace' | 'court' | 'pool' | 'parking';
type Roll = (salt: number) => number;

const MIN_SIDE = 7;
const S_YARD = 2400, S_SHRUB = 2500;
const CAR_KEYS: readonly string[] = ['carRed', 'carBlue', 'carWhite', 'carGrey', 'carYellow'];

const ZONE_YARDS: Readonly<Record<Zone, readonly Yard[]>> = {
  downtown: ['terrace', 'garden', 'parking', 'court'],
  commercial: ['terrace', 'garden', 'parking', 'court'],
  residential: ['garden', 'garden', 'allotment', 'court', 'pool', 'terrace'],
  suburb: ['garden', 'allotment', 'pool', 'garden'],
  industrial: ['parking', 'garden'],
  civic: ['garden', 'terrace'],
};

const STYLE_EXTRA: Readonly<Record<StyleKey, readonly Yard[]>> = {
  japanese: ['allotment', 'garden'], american: ['pool', 'court'], european: ['terrace', 'garden'], latin: ['pool', 'terrace'],
  german: ['allotment', 'garden'], russian: ['garden', 'court'], indian: ['terrace', 'garden'], chinese: ['garden', 'terrace'],
  korean: ['garden', 'allotment'], french: ['terrace', 'garden'], portuguese: ['terrace', 'garden'],
};

function garden(s: Site, roll: Roll): void {
  s.floor('lawnGreen', 0, 0, s.su, s.sv, 'green');
  s.floor('sidewalk', 0, 0, s.su, 1.3, 'paved');
  const seatU = (roll(S_YARD + 40) - 0.5) * (s.su - 4);
  const seatV = -1.12;
  bench(s.bk, s.lot, { cx: s.x(seatU, seatV), cz: s.z(seatU, seatV), alongX: s.quarter === 0 }, 0, 0, 1);
  const n = Math.min(6, Math.floor(s.su / 5));
  for (let i = 0; i < n; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const u = -s.su / 2 + (i + 0.5) * (s.su / n);
    s.plant(null, u, side * Math.min(s.sv / 2 - 1.8, 3 + roll(S_YARD + i) * 2), 1.1, i);
  }
  for (let i = 0; i < 5; i++) {
    const u = (roll(S_SHRUB + i) - 0.5) * (s.su - 3), v = (i % 2 === 0 ? 1 : -1) * (1.5 + roll(S_SHRUB + 20 + i) * (s.sv / 2 - 2.4));
    if (v < 0 && Math.abs(u - seatU) < 1.7 && v > -2.25) continue;
    s.bk.bush(i, s.x(u, v), GROUND, s.z(u, v), 1, 0.9, 1, roll(S_SHRUB + 40 + i) * 6.28);
  }
}

function allotment(s: Site): void {
  s.floor('parkSoil', 0, 0, s.su, s.sv, 'green');
  const n = Math.max(2, Math.min(7, Math.floor((s.su - 2) / 1.5)));
  const fit = Math.min(1.3, (s.sv - 1) / 3.6);
  s.geo('shopWood', bedRows(n, false), 0, GROUND, 0, 1, 1, fit);
  s.geo('treeGreen', bedRows(n, true), 0, GROUND, 0, 1, 1, fit);
  s.block(0, 0, n * 1.5, 3.4 * fit);
  s.plant(null, s.su / 2 - 1.4, s.sv / 2 - 1.4, 0.9, 7);
}

function terrace(s: Site, style: BuildingStyle, roll: Roll): void {
  s.floor('parkTile', 0, 0, s.su, s.sv, 'paved');
  const n = Math.max(1, Math.min(3, Math.floor((s.su - 2) / 2.8)));
  s.geo('shopWood', cafeSetGeo(n), 0, GROUND, 0, 1, 1, 1);
  const top = roll(S_YARD) < 0.5 ? 'umbrellaCream' : style.key === 'latin' ? 'umbrellaBlue' : 'umbrellaRed';
  for (let i = 0; i < n; i++) {
    const u = (i - (n - 1) / 2) * 2.6;
    s.geo('shopFrame', umbrellaGeo(false), u, GROUND, 0, 1, 1, 1);
    s.geo(top, umbrellaGeo(true), u, GROUND, 0, 1.25, 1, 1.25);
  }
  s.block(0, 0, n * 2.6, 1.2);
  const reach = s.su * 0.9;
  for (const v of [-s.sv / 4, s.sv / 4]) {
    s.geo('shopFrame', stringLights(false), 0, GROUND + 3.4, v, reach, 1, 1);
    s.geo('signAmber', stringLights(true), 0, GROUND + 3.4, v, reach, 1, 1);
  }
  for (const e of [-1, 1]) for (const v of [-s.sv / 4, s.sv / 4]) s.box('shopFrame', e * reach / 2, (GROUND + 3.4) / 2 + 0.25, v, 0.08, 3.4, 0.08);
  s.plant(null, -s.su / 2 + 1.6, -s.sv / 2 + 1.6, 0.85, 4);
  s.plant(null, s.su / 2 - 1.6, s.sv / 2 - 1.6, 0.85, 5);
}

export function sportsCourt(s: Site, roll: Roll): void {
  s.floor('lawnGreen', 0, 0, s.su, s.sv, 'green');
  const len = Math.min(s.su - 1, 22), wid = Math.min(s.sv - 1, 11);
  s.floor(roll(S_YARD) < 0.5 ? 'courtClay' : 'courtBlue', 0, 0, len, wid, 'court');
  s.geo('pitchLine', pitchLines(Math.round(len - 2), Math.round(wid - 1.4)), 0, GROUND + 0.1, 0, 1, 1, 1);
  s.box('shopFrame', 0, GROUND + 0.45, 0, 0.05, 0.9, wid - 0.6);
  s.geo('courtFence', fenceRing(), 0, GROUND, 0, len, 3, wid);
  s.block(0, 0, len, wid);
}

function pool(s: Site): void {
  s.floor('poolDeck', 0, 0, s.su, s.sv, 'paved');
  const len = Math.min(s.su - 3, 15), wid = Math.min(s.sv - 3.4, 6.5);
  s.box('poolDeck', 0, GROUND + 0.1, 0, len + 0.6, 0.2, wid + 0.6);
  s.box('poolWater', 0, GROUND + 0.17, 0, len, 0.08, wid);
  s.block(0, 0, len + 0.6, wid + 0.6);
  const edge = wid / 2 + 1.4;
  if (s.sv / 2 > edge + 0.7) s.geo('umbrellaCream', sunbedRow(Math.max(1, Math.min(5, Math.floor(len / 1.4)))), 0, GROUND, -edge, 1, 1, 1);
  s.plant(null, -s.su / 2 + 1.5, s.sv / 2 - 1.5, 1, 2);
  s.plant(null, s.su / 2 - 1.5, s.sv / 2 - 1.5, 1, 3);
}

function parking(s: Site, roll: Roll): void {
  s.floor('lotAsphalt', 0, 0, s.su, s.sv, 'paved');
  const cols = Math.max(2, Math.floor((s.su - 1) / 2.9));
  const y = GROUND;
  for (let c = 0; c < cols; c++) {
    const u = (c - (cols - 1) / 2) * 2.9;
    s.floor('lotLine', u + 1.45, -s.sv / 2 + 2.8, 0.1, 5.2, 'paved');
    if (roll(S_YARD + c) < 0.36) continue;
    const key = CAR_KEYS[Math.floor(roll(S_YARD + 30 + c) * CAR_KEYS.length)];
    s.geo(key, parkedCar(false), u, y, -s.sv / 2 + 2.8, 1, 1, 1);
    s.geo('shopGlass', parkedCar(true), u, y, -s.sv / 2 + 2.8, 1, 1, 1);
    s.block(u, -s.sv / 2 + 2.8, 1.9, 4.3);
  }
}

/** Miolo da quadra: é o que o jogador vê por cima, então cada pátio precisa de uma cara. */
export function buildCourtyard(bk: Buckets, lot: Lot, gfx: GraphicsService, r: Rect, alongX: boolean, zone: Zone, style: BuildingStyle, roll: Roll, streetGarden = false): void {
  const su = alongX ? r.sx : r.sz, sv = alongX ? r.sz : r.sx;
  if (Math.min(su, sv) < MIN_SIDE) return;
  const s = siteOf(bk, lot, gfx, { cx: r.x, cz: r.z, alongX: true }, su, sv, roll, style, alongX ? 0 : 1);
  if (streetGarden) { garden(s, roll); return; }
  const list = [...ZONE_YARDS[zone], ...(zone === 'industrial' ? [] : STYLE_EXTRA[style.key])];
  const yard = list[Math.floor(roll(S_YARD + 90) * list.length) % list.length];
  switch (yard) {
    case 'garden': garden(s, roll); break;
    case 'allotment': allotment(s); break;
    case 'terrace': terrace(s, style, roll); break;
    case 'court': if (sv >= 12) sportsCourt(s, roll); else garden(s, roll); break;
    case 'pool': if (sv >= 10) pool(s); else garden(s, roll); break;
    case 'parking': parking(s, roll); break;
  }
}
