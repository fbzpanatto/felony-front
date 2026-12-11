import { FacadeLook } from '../graphics.service';
import { Buckets } from './buckets';
import { LAYER, Rect } from './geometry';
import { MassPlan, MassTier } from './massing';
import { SIDEWALK_H } from '../../models/city-levels';

export const MAX_BAYS = 10;
export function countBays(face: number, bayM: number): number {
  return Math.max(1, Math.min(MAX_BAYS, Math.round(face / bayM)));
}

export interface ReliefInput {
  readonly plan: MassPlan;
  readonly look: FacadeLook;
  readonly baseKey: string;
}

type Piece = readonly [string, number, number, number, number, number, number];

interface Face {
  readonly axis: 'x' | 'z';
  readonly sign: number;
}

const MAX_BOXES = 72;
const SKIN = 0.47;
const PLANE_GAP = 0.05;
const LEDGE_H = 0.10;
const PILLAR = 0.22;

const FACES: readonly Face[] = [
  { axis: 'x', sign: 1 },
  { axis: 'x', sign: -1 },
  { axis: 'z', sign: 1 },
  { axis: 'z', sign: -1 },
];

function plane(r: Rect, face: Face): number {
  return SKIN * (face.axis === 'x' ? r.sx : r.sz);
}

function faceLength(r: Rect, face: Face): number {
  return 2 * SKIN * (face.axis === 'x' ? r.sz : r.sx);
}

function faceBox(key: string, r: Rect, face: Face, n: number, t: number, y: number, sn: number, st: number, sy: number): Piece {
  const out = face.sign * (plane(r, face) + n);
  return face.axis === 'x'
    ? [key, r.x + out, y, r.z + t, sn, sy, st]
    : [key, r.x + t, y, r.z + out, st, sy, sn];
}

function floorLines(look: FacadeLook, tier: MassTier): number[] {
  const height = tier.y1 - tier.y0;
  const floors = Math.max(1, Math.round(height / look.floorM));
  const floorH = height / floors;
  const ys: number[] = [];
  for (let k = 1; k < floors; k++) {
    const y = tier.y0 + k * floorH;
    ys.push(y);
  }
  return ys;
}

function pillars(tier: MassTier, baseKey: string): Piece[] {
  const height = tier.y1 - tier.y0;
  if (height <= 0.5) return [];
  const r = tier.rect;
  const pieces: Piece[] = [];
  const dx = SKIN * r.sx - (PILLAR / 2 - PLANE_GAP);
  const dz = SKIN * r.sz - (PILLAR / 2 - PLANE_GAP);
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      pieces.push([baseKey, r.x + sx * dx, tier.y0 + height / 2, r.z + sz * dz, PILLAR, height, PILLAR]);
    }
  }
  return pieces;
}

function groundPillars(tier: MassTier, baseKey: string): Piece[] {
  if (tier.y0 <= 0.5) return [];
  const height = tier.y0 - 0.5;
  const r = tier.rect;
  const pieces: Piece[] = [];
  const dx = SKIN * r.sx - (PILLAR / 2 - PLANE_GAP);
  const dz = SKIN * r.sz - (PILLAR / 2 - PLANE_GAP);
  for (const sx of [1, -1]) {
    for (const sz of [1, -1]) {
      pieces.push([baseKey, r.x + sx * dx, SIDEWALK_H + height / 2, r.z + sz * dz, PILLAR, height, PILLAR]);
    }
  }
  return pieces;
}

function ledges(tier: MassTier, ys: readonly number[], baseKey: string): Piece[] {
  const r = tier.rect;
  const pieces: Piece[] = [];
  for (const y of ys) {
    for (const face of FACES) {
      const span = faceLength(r, face) + (face.axis === 'z' ? 2 * LEDGE_H : 0);
      pieces.push(faceBox(baseKey, r, face, LEDGE_H / 2, 0, y, LEDGE_H, span, LEDGE_H));
    }
  }
  return pieces;
}

export function facadeRelief(bk: Buckets, i: ReliefInput): void {
  const pieces: Piece[] = [];
  for (const tier of i.plan.tiers) pieces.push(...pillars(tier, i.baseKey));
  if (i.plan.tiers.length > 0) pieces.push(...groundPillars(i.plan.tiers[0], i.baseKey));
  for (const tier of i.plan.tiers) pieces.push(...ledges(tier, floorLines(i.look, tier), i.baseKey));
  bk.in(LAYER.detalhe, () => {
    for (const p of pieces.slice(0, MAX_BOXES)) bk.box(...p);
  });
}
