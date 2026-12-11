import { CONFIG } from '../../models/constants';
import type { DistrictProgram } from '../../models/types';
import { hash2 } from '../../models/utils';
import type { Lot } from './lot';
import { CITY_STYLES } from './styles/catalog';
import type { BuildingStyle, Zone } from './styles/style';

export type OpenUse = 'meadow' | 'lake' | 'grove' | 'garden' | 'playground' | 'gas' | 'carLot' | 'court' | 'central' | 'ibirapuera' | 'football' | 'formal';
export type Heart = 'lake' | 'grove' | 'meadow' | 'pocket' | 'central' | 'ibirapuera' | 'football' | 'formal' | null;

type Shares = ReadonlyArray<readonly [OpenUse, number]>;

const STYLE_CHUNKS = CONFIG.DISTRICT_CHUNKS * 2;
const STYLES = CITY_STYLES;
const INDUSTRIAL_THEME = 0.16;
const DOWNTOWN_THEME = 0.5;
const HOUSE_DISTRICT = 0.45;
const LOW_CAP = 5;
const BIG_LOT = 30;
const S_HEART = 311, S_OPEN = 313, S_POCKET = 317;

const LOW_LOT_USES: Readonly<Record<Zone, Shares>> = {
  downtown: [['garden', 0.16], ['carLot', 0.1], ['gas', 0.06]],
  commercial: [['garden', 0.12], ['meadow', 0.08], ['carLot', 0.14], ['gas', 0.14]],
  residential: [['meadow', 0.16], ['playground', 0.12], ['garden', 0.08], ['gas', 0.06]],
  suburb: [['meadow', 0.14], ['grove', 0.1], ['playground', 0.1]],
  industrial: [['carLot', 0.2], ['grove', 0.08]],
  civic: [['garden', 0.24], ['meadow', 0.16], ['lake', 0.08]],
};

const POCKET_USES: readonly OpenUse[] = ['grove', 'meadow', 'garden', 'playground', 'court', 'lake'];
const POCKET_YARDS: readonly OpenUse[] = ['carLot', 'grove', 'carLot', 'meadow'];
const HEARTS: ReadonlyArray<readonly [Exclude<Heart, null>, number]> = [
  ['pocket', 0.3], ['central', 0.2], ['football', 0.14], ['lake', 0.12], ['ibirapuera', 0.1], ['formal', 0.1], ['grove', 0.07], ['meadow', 0.07],
];

const HEART_DEBUG = typeof localStorage !== 'undefined' ? localStorage.getItem('heartDebug') as Heart : null;

export function styleAt(cx: number, cy: number): BuildingStyle {
  const i = Math.floor(cx / STYLE_CHUNKS), j = Math.floor(cy / STYLE_CHUNKS);
  return STYLES[(((i + 2 * j) % STYLES.length) + STYLES.length) % STYLES.length];
}

export function isHouseDistrict(cx: number, cy: number): boolean {
  const d = CONFIG.DISTRICT_CHUNKS;
  return hash2(Math.floor(cx / d) * 43 + 19, Math.floor(cy / d) * 59 - 23) < HOUSE_DISTRICT;
}

export function districtTheme(cx: number, cy: number): number {
  const d = CONFIG.DISTRICT_CHUNKS;
  return hash2(Math.floor(cx / d) * 37 + 5, Math.floor(cy / d) * 61 - 7);
}

export function zoneAt(cx: number, cy: number, program: DistrictProgram): Zone {
  if (program === 'civil') return 'civic';
  const theme = districtTheme(cx, cy);
  if (theme < INDUSTRIAL_THEME) return 'industrial';
  if (program === 'comercial') return theme < DOWNTOWN_THEME ? 'downtown' : 'commercial';
  return isHouseDistrict(cx, cy) ? 'suburb' : 'residential';
}

function zoneHash(cx: number, cy: number, qi: number, salt: number): number {
  return hash2(cx * 83 + qi * 29 + salt, cy * 97 - qi * 13 - salt * 3);
}

/** Chunk sem rua nenhuma: ninguém vê dali de dentro, então nunca vira carpete de telhado. */
export function heartAt(cx: number, cy: number, arms: number, zone: Zone): Heart {
  if (arms !== 0) return null;
  if (HEART_DEBUG) return HEART_DEBUG;
  const r = zoneHash(cx, cy, 0, S_HEART);
  if (zone === 'industrial') return r < 0.7 ? 'pocket' : r < 0.85 ? 'football' : 'grove';
  let at = 0;
  for (const [heart, share] of HEARTS) {
    at += share;
    if (r < at) return heart;
  }
  return 'pocket';
}

export function pocketUses(cx: number, cy: number, count: number, zone: Zone = 'residential'): OpenUse[] {
  const uses = zone === 'industrial' ? POCKET_YARDS : POCKET_USES;
  const first = Math.floor(zoneHash(cx, cy, 1, S_POCKET) * uses.length);
  return Array.from({ length: count }, (_, i) => uses[(first + i) % uses.length]);
}

export function openUseOf(lot: Lot, zone: Zone, cx: number, cy: number, qi: number): OpenUse | null {
  if (Math.min(lot.wx, lot.wz) >= BIG_LOT || lot.cap > LOW_CAP || lot.merged) return null;
  const r = zoneHash(cx, cy, qi, S_OPEN);
  let at = 0;
  for (const [use, share] of LOW_LOT_USES[zone]) {
    at += share;
    if (r < at) return use;
  }
  return null;
}
