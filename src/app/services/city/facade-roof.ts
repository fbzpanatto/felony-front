import type * as THREE from 'three';
import { AC_REACH, Placer, Rect4, acBodies, acFans, acLayoutCount, chimneyPots, copingGeo, fanDisc, laundryCloths, laundryFrame, padRow, pergolaGeo, planterRow, ringGeo, shutterGeo, solarGeo, ventRun } from './building-kit';
import type { RoofLife } from './styles/style';
import { rooftopTank } from './rooftop-tank';
import type { Job } from './facade-core';

export const PARAPET_H = 0.85;
export const PARAPET_T = 0.26;
const ROOF_STRIP = 0.62;
const COPING_REACH = 0.16;
const COPING_FLUSH = 0;
const COPING_STEP = 0.07;
const COPING_H = 0.26;

export function parapet(job: Job, w: number, d: number, h: number): void {
  const { p, wall, trim } = job;
  const ring = ringGeo(Math.round((PARAPET_T / w) * 200) / 200, Math.round((PARAPET_T / d) * 200) / 200);
  p.piece(wall, ring, 0, h, 0, w, PARAPET_H - 0.1, d, 0, 1);
  const cap = (free: boolean): number => free ? COPING_REACH : COPING_FLUSH;
  const l = cap(job.freeLeft), r = cap(job.freeRight), f = COPING_REACH, b = cap(job.back);
  const sw = w + l + r, sd = d + f + b;
  const q = (n: number): number => Math.round(n * 400) / 400;
  const step = (reach: number): number => Math.min(reach, COPING_STEP);
  const ux = (x: number): number => q((x - (r - l) / 2) / sw);
  const vz = (z: number): number => q((z - (f - b) / 2) / sd);
  const lower: Rect4 = [ux(-w / 2 - step(l)), ux(w / 2 + step(r)), vz(-d / 2 - step(b)), vz(d / 2 + step(f))];
  const lip = 0.012;
  const inU = (x: number, up: boolean): number => (up ? Math.ceil : Math.floor)(((x - (r - l) / 2) / sw) * 400) / 400;
  const inV = (z: number, up: boolean): number => (up ? Math.ceil : Math.floor)(((z - (f - b) / 2) / sd) * 400) / 400;
  const inner: Rect4 = [inU(-w / 2 + PARAPET_T + lip, true), inU(w / 2 - PARAPET_T - lip, false), inV(-d / 2 + PARAPET_T + lip, true), inV(d / 2 - PARAPET_T - lip, false)];
  p.piece(trim, copingGeo(lower, inner, 0.45), (r - l) / 2, h + PARAPET_H - 0.1, (f - b) / 2, sw, COPING_H, sd, 0, 1);
}

function roofEdgeLife(job: Job, kind: RoofLife, nu: number, nv: number): void {
  const { p, h } = job;
  const y = h + 0.1;
  const u = nu * (p.w / 2 - ROOF_STRIP);
  const v = nv * (p.d / 2 - ROOF_STRIP);
  const room = (nu === 0 ? p.w : p.d) - 2 * ROOF_STRIP - 0.7;
  const put = (key: string, g: THREE.BufferGeometry): void => p.piece(key, g, u, y, v, 1, 1, 1, nu, nv);
  if (kind === 'planters') {
    const n = Math.min(5, Math.floor(room / 1.5));
    if (n < 1) return;
    put('roofPlanter', planterRow(n, false));
    put('roofPlant', planterRow(n, true));
  } else if (kind === 'vents') {
    const n = Math.min(5, Math.floor(room / 1.6));
    if (n >= 2) put('roofVent', ventRun(n));
  } else if (kind === 'pads') {
    const n = Math.min(9, Math.floor((room - 1.4) / 0.9));
    if (n >= 3) p.piece('roofPad', padRow(n), u, y + 0.04, v, 1, 1, 1, nu, nv);
  } else if (kind === 'pots') {
    const n = Math.min(3, Math.floor(room / 2.2));
    if (n >= 1) put('roofPot', chimneyPots(n));
  } else {
    const span = Math.min(5, Math.floor(room));
    if (span < 2) return;
    put('roofVent', laundryFrame(span));
    put(p.roll(115) < 0.5 ? 'roofLinen' : 'roofLinenBlue', laundryCloths(span, Math.floor(p.roll(116) * 3)));
  }
}

export function roofLife(job: Job): void {
  const { p } = job;
  const [first, second] = p.farEdges(110);
  roofEdgeLife(job, p.pick(job.style.roofLife, 111), first[0], first[1]);
  if (p.roll(112) < 0.45) roofEdgeLife(job, p.pick(job.style.roofLife, 113), second[0], second[1]);
}

export function finishRooftop(job: Job): void {
  const { p } = job;
  for (const base of p.roof.decks) {
    const spot = (salt: number, w: number, d: number, height: number): readonly [number, number] | null =>
      p.roof.place((p.roll(salt) - 0.5) * (p.w - 5), (p.roll(salt + 1) - 0.5) * (p.d - 5), w, d, base, height);
    const chimney = p.roll(40) > 0.68 ? spot(38, 1.15, 1.15, 2.32) : null;
    if (chimney) {
      const [u, v] = chimney;
      p.box('houseChimney', u, base + 1.1, v, 0.9, 2.2, 0.9);
      p.box('shopRoofLight', u, base + 2.26, v, 1.15, 0.12, 1.15);
    }
    const vents = p.roll(42) > 0.55 ? spot(46, 1.1, 0.4, 1.1) : null;
    if (vents) {
      const [u, v] = vents;
      p.box('shopPipe', u - 0.35, base + 0.5, v, 0.22, 1, 0.22);
      p.box('shopFrame', u - 0.35, base + 1.05, v, 0.4, 0.1, 0.4);
      p.box('shopPipe', u + 0.35, base + 0.4, v, 0.22, 0.8, 0.22);
      p.box('shopFrame', u + 0.35, base + 0.85, v, 0.4, 0.1, 0.4);
    }
    const aerial = p.roll(44) > 0.8 ? spot(48, 1.2, 0.1, 3.2) : null;
    if (aerial) {
      const [u, v] = aerial;
      p.box('shopFrame', u, base + 1.6, v, 0.06, 3.2, 0.06);
      p.box('shopFrame', u, base + 2.8, v, 1.2, 0.05, 0.05);
      p.box('shopFrame', u, base + 3.1, v, 0.8, 0.05, 0.05);
    }
  }
}

/** Finished top for a tier or rooftop room: deck, low parapet and coping. A bare slab reads as a scale model. */
type RoofCapJob = Pick<Job, 'p' | 'wall' | 'trim'> & { readonly style: Pick<Job['style'], 'roofDecks'> };

export function roofCap(job: RoofCapJob, u: number, v: number, w: number, d: number, y: number, rise: number = 0.5): void {
  const { p } = job;
  const q = (n: number): number => Math.round(n * 200) / 200;
  const reach = 0.14;
  p.slab(p.pick(job.style.roofDecks, 80), u, y + 0.05, v, w - PARAPET_T, 0.1, d - PARAPET_T, 'edges');
  p.piece(job.wall, ringGeo(q(PARAPET_T / w), q(PARAPET_T / d)), u, y, v, w, rise, d, 0, 1);
  p.piece(job.trim, ringGeo(q((PARAPET_T + reach) / (w + reach)), q((PARAPET_T + reach) / (d + reach))), u, y + rise, v, w + reach, 0.12, d + reach, 0, 1);
}

export function flatRoof(job: Job, life: boolean = true): void {
  const { p, h } = job;
  p.slab(p.pick(job.style.roofDecks, 80), 0, h + 0.05, 0, p.w - PARAPET_T, 0.1, p.d - PARAPET_T, 'edges');
  const inner = (span: number): number => Math.round((0.22 / span) * 200) / 200;
  const w = p.w - 2 * PARAPET_T, d = p.d - 2 * PARAPET_T;
  p.piece('shopFlash', ringGeo(inner(w), inner(d)), 0, h + 0.1, 0, w, 0.03, d, 0, 1);
  parapet(job, p.w, p.d, h);
  if (life) {
    roofLife(job);
    p.roof.decks.push(h + 0.1);
  }
}

export function acUnit(p: Placer, u: number, v: number, base: number, size: number): void {
  const spot = p.roof.place(u, v, size, size, base, 0.86);
  if (!spot) return;
  [u, v] = spot;
  p.box('shopUnit', u, base + 0.4, v, size, 0.8, size);
  p.piece('shopFrame', fanDisc(), u, base + 0.82, v, size * 0.76, 0.04, size * 0.76, 0, 1);
}

export function acBank(job: Job, base: number): void {
  const { p } = job;
  const roomU = p.w / 2 - AC_REACH - ROOF_STRIP - 0.33;
  const roomV = p.d / 2 - AC_REACH - ROOF_STRIP - 0.33;
  const room = Math.min(roomU, roomV);
  const layout = Math.floor(p.roll(11) * acLayoutCount(room));
  const u = room > 0 ? (p.roll(20) - 0.5) * 2 * roomU : 0;
  const v = room > 0 ? (p.roll(21) - 0.5) * 2 * roomV : 0;
  const turn = Math.floor(p.roll(22) * 4);
  const nu = turn === 1 ? 1 : turn === 3 ? -1 : 0;
  const nv = turn === 0 ? 1 : turn === 2 ? -1 : 0;
  const geometry = acBodies(layout);
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const sizeU = Math.max(Math.abs(bounds.min.x), Math.abs(bounds.max.x)) * 2;
  const sizeV = Math.max(Math.abs(bounds.min.z), Math.abs(bounds.max.z)) * 2;
  const spot = p.roof.place(u, v, nu ? sizeV : sizeU, nu ? sizeU : sizeV, base, 0.86);
  if (!spot) return;
  p.piece('shopUnit', geometry, spot[0], base, spot[1], 1, 1, 1, nu, nv);
  p.piece('shopFrame', acFans(layout), spot[0], base, spot[1], 1, 1, 1, nu, nv);
}

export function roofKit(job: Job, base: number = job.h + 0.1): void {
  const { p } = job;
  const su = Math.max(0.5, p.w - 5);
  const sv = Math.max(0.5, p.d - 5);
  const spot = (salt: number, w: number, d: number, height: number): readonly [number, number] | null =>
    p.roof.place((p.roll(salt) - 0.5) * su, (p.roll(salt + 1) - 0.5) * sv, w, d, base, height);
  const room = p.roll(15) > 0.6 ? spot(34, 2.4, 2.2, 1.9) : null;
  if (room) {
    plantRoom(job, room[0], room[1], 2.2, 2, base, 1.7);
  }
  const extra = p.roll(12);
  if (extra >= 0.22 && extra < 0.42) {
    rooftopTank(p, 'shopTank', (p.roll(30) - 0.5) * su, (p.roll(31) - 0.5) * sv, base, 1.9, 2.4);
  } else if (extra < 0.22) {
    const pos = spot(30, 2.2, 0.7, 0.8);
    if (pos) p.box('shopUnit', pos[0], base + 0.4, pos[1], 2.2, 0.8, 0.7);
  } else if (extra < 0.58) {
    const w = Math.min(4, su), d = Math.min(3, sv);
    const pos = spot(30, w, d, 0.9);
    if (pos) p.piece('shopSolar', solarGeo(), pos[0], base, pos[1], w, 0.9, d, 0, 1);
  } else if (extra < 0.72) {
    const pos = spot(30, 2.2, 1.6, 0.6);
    if (pos) p.box('shopSkylight', pos[0], base + 0.3, pos[1], 2.2, 0.6, 1.6);
  } else if (extra < 0.85 && p.w > 8) {
    const pos = spot(30, 3, 3, 2.4);
    if (pos) p.piece('shopWood', pergolaGeo(), pos[0], base, pos[1], 3, 2.4, 3, 0, 1);
  }
  acBank(job, base);
  const aerial = p.roll(18) > 0.82 ? spot(36, 1.3, 0.1, 2.8) : null;
  if (aerial) {
    p.box('shopPipe', aerial[0], base + 1.4, aerial[1], 0.06, 2.8, 0.06);
    p.box('shopPipe', aerial[0], base + 2.4, aerial[1], 1.3, 0.05, 0.05);
  }
}

export function plantRoom(job: Job, u: number, v: number, w: number, d: number, base: number, height: number): void {
  const { p } = job;
  p.box(job.trim, u, base + 0.1, v, w + 0.14, 0.2, d + 0.14);
  p.box(job.wall, u, base + height / 2, v, w, height, d);
  p.box('shopFlash', u, base + height + 0.06, v, w + 0.3, 0.12, d + 0.3);
  p.piece('shopShutter', shutterGeo(), u + w * 0.25, base + 0.2, v + d / 2 + 0.07, Math.min(0.9, w * 0.35), Math.min(2.1, height - 0.4), 0.6, 0, 1);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    p.box('shopSteel', u + s * (w / 2 + 0.05), base + height * (0.45 + k * 0.14), v, 0.1, 0.08, d * 0.5);
  }
}
