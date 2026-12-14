import { architecturalWallColor, trimTone } from '../graphics/architectural-wall-colors';
import { CORNER_SEAM, Placer, WALL_T, WindowKind, block, cached, curtainPanel, archHeadPanel, framePanel, merged, panePanel, wallPanel, windowBox } from './building-kit';
import type { BuildingStyle, Zone } from './styles/style';
import type { LobbyProfile, StorefrontPilot } from './storefront';

export interface Job {
  readonly zone?: Zone;
  readonly openCorners?: boolean;
  readonly entranceLayerGap?: number;
  readonly p: Placer;
  readonly floors: number;
  readonly h: number;
  readonly wall: string;
  readonly trim: string;
  readonly accent: string;
  readonly left: boolean;
  readonly right: boolean;
  readonly back: boolean;
  readonly freeLeft: boolean;
  readonly freeRight: boolean;
  readonly muralSide?: -1 | 1;
  readonly style: BuildingStyle;
  readonly frame?: string;
  readonly windowSurface?: string;
  readonly storefrontPilot?: StorefrontPilot;
  readonly storefrontDepth?: number;
  readonly streetFrontage?: boolean;
  readonly reservationGeometry?: boolean;
  readonly lobbyFinish?: LobbyProfile;
  readonly exteriorWallOnly?: boolean;
  readonly simpleUpperSideWindows?: boolean;
  readonly showCurtains?: boolean;
}

export const GROUND_H = 3.7;

export function recessedCore(job: Job, depth: number, upperRecess = false): void {
  const { p, h } = job;
  const groundH = upperRecess ? h : Math.min(GROUND_H, h);
  p.box(job.windowSurface ?? 'shopGlass', 0, groundH / 2, -depth / 2, p.w - 2 * WALL_T, groundH, p.d - 2 * WALL_T - depth);
  if (h > groundH) p.box(job.windowSurface ?? 'shopGlass', 0, (h + groundH) / 2, 0, p.w - 2 * WALL_T, h - groundH, p.d - 2 * WALL_T);
}

export function officeJob(job: Job): Job {
  const wall = architecturalWallColor(job.accent);
  return { ...job, wall, trim: trimTone(wall) };
}
export const BAY_M = 3.3;
const NIGHT_PANES = 0.5;
const MASKS = 4;

export function bayCols(span: number, bay: number): number {
  return Math.max(1, Math.min(7, Math.round(span / bay)));
}

/** Acabamento de fachada contorna o prédio: só na frente, duas faces parecem dois prédios. */
export function eachFace(job: Job, visit: (span: number, u: number, v: number, nu: number, nv: number) => void, w: number = job.p.w, d: number = job.p.d, all: boolean = false): void {
  visit(w, 0, d / 2, 0, 1);
  if (all || job.back) visit(w, 0, -d / 2, 0, -1);
  if (all || job.left) visit(d, -w / 2, 0, -1, 0);
  if (all || job.right) visit(d, w / 2, 0, 1, 0);
}

/** Quanto uma faixa contínua passa de cada ponta da face para fechar a quina com a face vizinha. */
export function wrapEnds(job: Job, nu: number, reach: number): readonly [number, number] {
  const lo = nu === 0 ? job.left : job.back;
  const hi = nu === 0 ? job.right : true;
  return [lo ? reach : 0, hi ? reach : 0];
}

function masonrySpan(job: Job, span: number): number {
  return job.openCorners ? span : span - 2 * CORNER_SEAM;
}

export function face(job: Job, kind: WindowKind, bay: number, span: number, u: number, v: number, nu: number, nv: number, y: number, h: number, rows: number, open: boolean, skip: number = -1): void {
  const { p, wall } = job;
  if (rows <= 0) return;
  if (!open) {
    if (nu === 0) p.box(wall, u, y + h / 2, v - nv * WALL_T / 2, span - 2 * CORNER_SEAM, h, WALL_T);
    return;
  }
  if (u * nu >= p.w / 2 && !(nu < 0 ? job.freeLeft : job.freeRight)) {
    p.box(wall, u - nu * WALL_T / 2, y + h / 2, v, WALL_T, h, span - 2 * CORNER_SEAM);
    return;
  }
  const cols = bayCols(span, bay);
  const width = masonrySpan(job, span);
  p.piece(wall, wallPanel(kind, cols, rows, skip, job.exteriorWallOnly, job.openCorners), u, y, v, width, h, 1, nu, nv);
  if (cols === 1 && rows === 1 && skip === 0) return;
  const upperSide = nv !== 1 && y >= GROUND_H;
  const flatTrim = upperSide && kind !== 'arched' && kind !== 'ribbon';
  p.piece(job.frame ?? (kind === 'ribbon' ? 'shopFrame' : job.trim), framePanel(kind, cols, rows, skip, flatTrim), u, y, v, span, h, 1, nu, nv);
  if (kind === 'arched') p.piece(wall, archHeadPanel(kind, cols, rows, skip, upperSide && job.simpleUpperSideWindows ? 4 : undefined), u, y, v, width, h, 1, nu, nv);
  const mask = Math.floor(p.roll(3 + nu * 2 + nv * 3) * MASKS);
  const curtain = job.showCurtains === false ? null : curtainPanel(kind, cols, rows, mask, skip);
  if (curtain) p.piece('shopCurtain', curtain, u, y, v, span, h, 1, nu, nv);
  const night = panePanel(kind, cols, rows, mask + MASKS, NIGHT_PANES, skip);
  if (night) p.piece('windowGlow', night, u, y, v, span, h, 1.04, nu, nv);
}

export function upperFaces(job: Job, kind: WindowKind, bay: number, front: boolean = true): void {
  const { p, h, floors } = job;
  const rows = floors - 1;
  const height = h - GROUND_H;
  if (front) face(job, kind, bay, p.w, 0, p.d / 2, 0, 1, GROUND_H, height, rows, true);
  face(job, kind, bay, p.w, 0, -p.d / 2, 0, -1, GROUND_H, height, rows, job.back);
  face(job, kind, bay, p.d, -p.w / 2, 0, -1, 0, GROUND_H, height, rows, job.left);
  face(job, kind, bay, p.d, p.w / 2, 0, 1, 0, GROUND_H, height, rows, job.right);
}

export function groundFaces(job: Job, kind: WindowKind = 'square', bay: number = BAY_M): void {
  const { p } = job;
  face(job, kind, bay, p.d, -p.w / 2, 0, -1, 0, 0, GROUND_H, 1, job.left);
  face(job, kind, bay, p.d, p.w / 2, 0, 1, 0, 0, GROUND_H, 1, job.right);
  const back = -p.d / 2;
  const cols = bayCols(p.w, bay);
  const skip = job.back ? Math.floor(p.roll(90) * cols) : -1;
  face(job, kind, bay, p.w, 0, back, 0, -1, 0, GROUND_H, 1, job.back, skip);
  if (!job.back) return;
  const { u, w } = windowBox(kind, skip, cols, 0, 1);
  const width = masonrySpan(job, p.w);
  const doorU = -p.frontSign * u * width;
  const doorH = 2.7;
  p.box('houseDoor', doorU, doorH / 2, back + 0.12, w * width, doorH, 0.12);
  p.box(job.wall, doorU, (doorH + GROUND_H) / 2, back + WALL_T / 2, w * width, GROUND_H - doorH, WALL_T);
}

export function corners(job: Job, t: number = 0.32): void {
  const { p, h, trim } = job;
  const out = (free: boolean): number => (free ? 0.03 : -0.02);
  const post = (su: number, sv: number): void => p.box(trim, su * (p.w / 2 - t / 2 + out(su > 0 ? job.freeRight : job.freeLeft)), h / 2, sv * (p.d / 2 - t / 2 + out(sv > 0 || job.back)), t, h, t);
  post(1, 1);
  if (job.left) post(-1, 1);
  if (job.back && job.right) post(1, -1);
  if (job.back && job.left) post(-1, -1);
  const side = p.roll(10) > 0.5 ? 1 : -1;
  if (side > 0 ? job.right : job.left) p.box('shopPipe', side * (p.w / 2 + 0.1), h / 2, -p.d / 2 + 0.9, 0.12, h, 0.12);
}

export function civicCornerPiers(job: Job, minY: number, maxY: number): void {
  const { p, left, right, freeLeft, freeRight, back } = job;
  if (!left && !right) return;
  const sides = left && right ? [-1, 1] : [left ? -1 : 1];
  const geometry = cached(`civic-piers-${p.w}-${p.d}-${sides}-${freeLeft}-${freeRight}-${back}`, () => merged(
    sides.flatMap(side => (back ? [-1, 1] : [1]).map(face => {
      const u = p.w / 2 + ((side < 0 ? freeLeft : freeRight) ? 0.065 : -0.045);
      const v = p.d / 2 + 0.065;
      return block(side * (u - 0.21), 0.5, face * (v - 0.21), 0.42, 1, 0.42);
    })),
  ));
  p.piece(job.wall, geometry, 0, minY, 0, 1, maxY - minY, 1, 0, 1);
}
