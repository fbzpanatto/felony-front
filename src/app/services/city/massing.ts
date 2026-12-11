import { hash2 } from '../../models/utils';
import { Rect } from './geometry';

export type RoofVariant = 'tank' | 'penthouse' | 'helipad' | 'crown';
export type RoofRolls = [number, number, number, number, number];

export interface MassTier {
  readonly rect: Rect;
  readonly y0: number;
  readonly y1: number;
}

export interface MassPlan {
  readonly h: number;
  readonly tiers: readonly MassTier[];
  readonly variant: RoofVariant;
  readonly tone: number;
}

export interface MassLook {
  readonly rows: number;
  readonly floorM: number;
}

export interface MassInput {
  readonly cx: number;
  readonly cy: number;
  readonly qi: number;
  readonly cap: number;
  readonly h0: number;
  readonly gh: number;
  readonly f: Rect;
  readonly onZ: boolean;
  readonly dir: number;
  readonly look: MassLook | null;
}

const FLOOR_M = 3.5;
const MAX_H = 48;
const TALL_CAP = 26;
const MIN_TIER_H = 2 * FLOOR_M;
export const SKIN = 0.47;
const PODIUM_MIN_DEPTH = 14;
const PODIUM_SETBACK = 0.30;
const PODIUM_SETBACK_MIN = 4;
const PODIUM_SETBACK_MAX = 6;
const PODIUM_SETBACK_CAP = 0.4;
const STEP_SETBACK = 3.5;
const STEP_MIN_TOP_DEPTH = 8;
const SNAP_TOLERANCE = FLOOR_M;
const CROWN_MIN_H = 30;
const HELIPAD_MIN_SIDE = 10;
const HELIPAD_MIN_H = 21;

const S_HEIGHT = 41;
const S_LANDMARK = 43;
const S_TYPOLOGY = 47;
const S_TIERS = 53;
const S_ROOF = 61;
const S_CROWN = 67;

function roll(i: MassInput, salt: number): number {
  return hash2(i.cx * 101 + i.qi * 17 + salt, i.cy * 89 + salt * 7);
}

/** Consome exatamente o mesmo número de sorteios que o roofKit antigo, na mesma ordem. */
export function drawRoofRolls(rng: () => number, f: Rect): RoofRolls {
  const rolls: RoofRolls = [0, 0, 0, 0.5, 0.5];
  rolls[0] = rng();
  rolls[1] = rng();
  rolls[2] = rng();
  if (Math.min(f.sx, f.sz) > 4) {
    rolls[3] = rng();
    rolls[4] = rng();
  }
  return rolls;
}

function pickHeight(i: MassInput): { h: number; landmark: boolean } {
  const floor = i.gh + FLOOR_M;
  if (i.cap === TALL_CAP && roll(i, S_LANDMARK) < 0.10) {
    const tall = roll(i, S_LANDMARK + 100) < 0.5 ? 42 : 45.5;
    return { h: Math.min(MAX_H, tall), landmark: true };
  }
  const span = i.cap < TALL_CAP ? 0.25 : 0.75;
  const factor = 0.75 + span * roll(i, S_HEIGHT);
  const h = Math.max(floor, FLOOR_M * Math.round((i.h0 * factor) / FLOOR_M));
  return { h: i.cap < TALL_CAP ? Math.min(i.h0, h) : h, landmark: false };
}

function snapSplit(target: number, lo: number, hi: number, gh: number, look: MassLook | null): number | null {
  const unit = look ? look.rows * look.floorM : FLOOR_M;
  const floorM = look ? look.floorM : FLOOR_M;
  const byBlock = gh + Math.max(1, Math.round((target - gh) / unit)) * unit;
  if (byBlock >= lo && byBlock <= hi && Math.abs(byBlock - target) <= SNAP_TOLERANCE) return byBlock;
  const k = Math.max(Math.ceil((lo - gh) / floorM - 1e-6), Math.round((target - gh) / floorM));
  const s = gh + k * floorM;
  return s <= hi + 1e-6 ? s : null;
}

/** 0.47*s (not s/2) keeps the back skins at 0.94*rect coplanar between tiers. */
function setbackRect(f: Rect, s: number, onZ: boolean, dir: number): Rect {
  const shift = SKIN * s;
  return onZ
    ? { x: f.x, z: f.z - dir * shift, sx: f.sx, sz: f.sz - s }
    : { x: f.x - dir * shift, z: f.z, sx: f.sx - s, sz: f.sz };
}

function podiumTower(i: MassInput, h: number): MassTier[] | null {
  const depth = i.onZ ? i.f.sz : i.f.sx;
  if (depth < PODIUM_MIN_DEPTH) return null;
  const floors = roll(i, S_TIERS) < 0.5 ? 3 : 4;
  const split = snapSplit(FLOOR_M * floors, i.gh + MIN_TIER_H, h - MIN_TIER_H, i.gh, i.look);
  if (split === null) return null;
  const setback = Math.min(Math.max(PODIUM_SETBACK * depth, PODIUM_SETBACK_MIN), PODIUM_SETBACK_MAX, PODIUM_SETBACK_CAP * depth);
  return [
    { rect: i.f, y0: i.gh, y1: split },
    { rect: setbackRect(i.f, setback, i.onZ, i.dir), y0: split, y1: h },
  ];
}

function stepped(i: MassInput, h: number): MassTier[] | null {
  const depth = i.onZ ? i.f.sz : i.f.sx;
  const maxTiers = 1 + Math.floor((depth - STEP_MIN_TOP_DEPTH) / STEP_SETBACK);
  if (maxTiers < 2) return null;
  const count = Math.min(roll(i, S_TIERS) < 0.5 ? 2 : 3, maxTiers);
  const fractions = count === 2 ? [0.55] : [0.40, 0.72];
  const splits: number[] = [];
  let prev = i.gh;
  for (const fr of fractions) {
    const split = snapSplit(i.gh + (h - i.gh) * fr, prev + MIN_TIER_H, h - MIN_TIER_H, i.gh, i.look);
    if (split === null) break;
    splits.push(split);
    prev = split;
  }
  if (splits.length === 0) return null;
  const tiers: MassTier[] = [];
  let y0 = i.gh;
  for (let k = 0; k <= splits.length; k++) {
    tiers.push({ rect: k === 0 ? i.f : setbackRect(i.f, STEP_SETBACK * k, i.onZ, i.dir), y0, y1: k < splits.length ? splits[k] : h });
    y0 = tiers[k].y1;
  }
  return tiers;
}

function pickVariant(i: MassInput, h: number, top: Rect): RoofVariant {
  const r = roll(i, S_ROOF);
  if (r < 0.30) return h >= CROWN_MIN_H ? 'crown' : 'tank';
  if (r < 0.45) return h >= HELIPAD_MIN_H && Math.min(top.sx, top.sz) >= HELIPAD_MIN_SIDE ? 'helipad' : 'penthouse';
  if (r < 0.75) return 'penthouse';
  return 'tank';
}

export function planMassing(i: MassInput): MassPlan {
  const { h: tall, landmark } = pickHeight(i);
  let tiers: MassTier[] | null = null;
  if (tall >= 21) {
    const t = roll(i, S_TYPOLOGY);
    if (landmark || (t >= 0.35 && t < 0.70)) tiers = podiumTower(i, tall);
    else if (t >= 0.70) tiers = stepped(i, tall);
  }
  const resolved = tiers ?? [{ rect: i.f, y0: i.gh, y1: tall }];
  const top = resolved[resolved.length - 1];
  return { h: top.y1, tiers: resolved, variant: pickVariant(i, top.y1, top.rect), tone: roll(i, S_CROWN) };
}
