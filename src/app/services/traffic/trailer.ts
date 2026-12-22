import type { StreetTyres } from '../game/street-tyres';
import { placeGroundY } from '../game/place-support';
import { CONFIG } from '../../models/constants';
import { clamp, wrapAngle } from '../../models/utils';
import { Vehicle } from '../../models/vehicle';
import { HITCH_LIMIT, SEMI_FIFTH_Z, SEMI_KINGPIN_Z, SEMI_TRAILER_AXLE_Z, SEMI_TRAILER_LEN } from '../../models/trailer-dimensions';

/** Ângulo máximo entre carreta e cavalo (canivete). */
export { HITCH_LIMIT } from '../../models/trailer-dimensions';
const TRAILER_MASS = 12;
const COUPLE_DIST = 0.8;
const COUPLE_ANGLE = 0.35;

/**
 * A carreta é um Vehicle sem malha e sem IA: entra na lista do trânsito para que
 * sensores, colisão e polícia a vejam como obstáculo com caixa e ângulo
 * próprios. Quem a move é `followTrailer`, logo depois do passo do cavalo.
 */
export function attachTrailer(tractor: Vehicle): Vehicle {
  const spec = { ...CONFIG.VEHICLES.semi, len: SEMI_TRAILER_LEN, mass: TRAILER_MASS };
  const trailer = new Vehicle('traffic', 'semi', 0xeeeeee, { customSpec: spec, liveryId: tractor.geoOpt.liveryId });
  trailer.isTrailer = true;
  trailer.tractor = tractor;
  tractor.trailer = trailer;
  alignTrailer(tractor);
  return trailer;
}

export function alignTrailer(tractor: Vehicle): void {
  const trailer = tractor.trailer;
  if (!trailer) return;
  trailer.angle = tractor.angle;
  const c = trailerCenter(tractor.pos.x, tractor.pos.y, tractor.angle);
  trailer.pos.set(c.x, c.z);
  followTrailer(tractor);
}

export function trailerCenter(x: number, z: number, angle: number): { x: number; z: number } {
  const back = SEMI_FIFTH_Z - SEMI_KINGPIN_Z;
  return { x: x + Math.sin(angle) * back, z: z + Math.cos(angle) * back };
}

export function followTrailer(tractor: Vehicle, dt = 0, street?: StreetTyres): void {
  const tr = tractor.trailer;
  if (!tr) return;
  const kx = tractor.pos.x + Math.sin(tractor.angle) * SEMI_FIFTH_Z;
  const kz = tractor.pos.y + Math.cos(tractor.angle) * SEMI_FIFTH_Z;
  const ax = tr.pos.x + Math.sin(tr.angle) * SEMI_TRAILER_AXLE_Z;
  const az = tr.pos.y + Math.cos(tr.angle) * SEMI_TRAILER_AXLE_Z;
  const dx = kx - ax;
  const dz = kz - az;
  const toKingpin = dx * dx + dz * dz > 1e-6 ? Math.atan2(dx, dz) : tr.angle;
  const raw = wrapAngle(toKingpin - tractor.angle);
  const folding = tractor.speed < 0 && Math.abs(raw) > HITCH_LIMIT;
  if (folding) {
    tractor.angle = tr.angle - Math.sign(raw) * HITCH_LIMIT;
    const pinX = tr.pos.x + Math.sin(tr.angle) * SEMI_KINGPIN_Z;
    const pinZ = tr.pos.y + Math.cos(tr.angle) * SEMI_KINGPIN_Z;
    tractor.pos.set(pinX - Math.sin(tractor.angle) * SEMI_FIFTH_Z, pinZ - Math.cos(tractor.angle) * SEMI_FIFTH_Z);
    tractor.speed = 0;
    tractor.vel.set(0, 0);
    tractor.push.set(0, 0);
    tr.speed = 0;
    tr.vel.set(0, 0);
    syncTrailerState(tractor, tr, ax, az, dt, street);
    return;
  }
  const rel = clamp(raw, -HITCH_LIMIT, HITCH_LIMIT);
  const angle = tractor.angle + rel;
  const sa = Math.sin(angle);
  const ca = Math.cos(angle);
  tr.angle = angle;
  tr.pos.set(kx - sa * SEMI_KINGPIN_Z, kz - ca * SEMI_KINGPIN_Z);
  tr.speed = tractor.speed * Math.cos(rel);
  tr.vel.set(sa * tr.speed, ca * tr.speed);
  syncTrailerState(tractor, tr, tr.pos.x + sa * SEMI_TRAILER_AXLE_Z, tr.pos.y + ca * SEMI_TRAILER_AXLE_Z, dt, street);
}

function syncTrailerState(tractor: Vehicle, tr: Vehicle, axleX: number, axleZ: number, dt: number, street?: StreetTyres): void {
  tr.dir = tractor.dir;
  tr.lane = tractor.lane;
  tr.node = tractor.node;
  tr.braking = tractor.braking;
  tr.stopped = tractor.stopped;
  const pinY = tractor.roadY + tractor.roadGrade * SEMI_FIFTH_Z;
  tr.deckLevel = tractor.deckLevel;
  tr.roadSegS = tractor.roadSegS;
  const ground = placeGroundY(axleX, axleZ);
  tr.onPlaceRoad = ground !== null;
  const axleY = street ? street.trailerHeight(tr,axleX,axleZ,dt,ground) : ground;
  tr.roadGrade = axleY === null ? tractor.roadGrade * Math.cos(tr.angle - tractor.angle)
    : (pinY - axleY) / (SEMI_KINGPIN_Z - SEMI_TRAILER_AXLE_Z);
  tr.roadY = pinY - tr.roadGrade * SEMI_KINGPIN_Z;
  tr.roadCurv = tractor.roadCurv;
}

function fifthWheelGap(tractor: Vehicle, tr: Vehicle): number {
  const dx = tractor.pos.x + Math.sin(tractor.angle) * SEMI_FIFTH_Z - (tr.pos.x + Math.sin(tr.angle) * SEMI_KINGPIN_Z);
  const dz = tractor.pos.y + Math.cos(tractor.angle) * SEMI_FIFTH_Z - (tr.pos.y + Math.cos(tr.angle) * SEMI_KINGPIN_Z);
  return dx * dx + dz * dz;
}

export function canCouple(tractor: Vehicle, tr: Vehicle): boolean {
  return fifthWheelGap(tractor, tr) <= (COUPLE_DIST + 1e-6) ** 2
    && Math.abs(wrapAngle(tr.angle - tractor.angle)) < COUPLE_ANGLE;
}

export function coupleTrailer(tractor: Vehicle, tr: Vehicle): void {
  tractor.trailer = tr;
  tr.tractor = tractor;
  tr.parked = false;
  followTrailer(tractor);
}

export function uncoupleTrailer(tractor: Vehicle): void {
  const tr = tractor.trailer;
  if (!tr) return;
  detachTrailer(tractor);
  tr.parked = true;
  tr.speed = 0;
  tr.vel.set(0, 0);
  tr.braking = false;
  tr.stopped = true;
}

function hitchGeometry(a: Vehicle, b: Vehicle): { tractor: Vehicle; sa: number; ca: number; lateral: number; along: number } | null {
  const [tractor, tr] = a.isTrailer ? [b, a] : [a, b];
  if (tractor.isTrailer || !tr.isTrailer || tractor.type !== 'semi' || tractor.trailer || tr.tractor) return null;
  if (Math.abs(wrapAngle(tr.angle - tractor.angle)) >= COUPLE_ANGLE) return null;
  const sa = Math.sin(tr.angle);
  const ca = Math.cos(tr.angle);
  const dx = tractor.pos.x + Math.sin(tractor.angle) * SEMI_FIFTH_Z - (tr.pos.x + sa * SEMI_KINGPIN_Z);
  const dz = tractor.pos.y + Math.cos(tractor.angle) * SEMI_FIFTH_Z - (tr.pos.y + ca * SEMI_KINGPIN_Z);
  return { tractor, sa, ca, lateral: dx * ca - dz * sa, along: dx * sa + dz * ca };
}

/** Ré sob a carreta: para o cavalo com a quinta roda a COUPLE_DIST atrás do pino-rei; a colisão voltaria a valer ali e lançaria os dois. */
export function stopAtHitchLimit(tractor: Vehicle, tr: Vehicle): void {
  const g = hitchGeometry(tractor, tr);
  if (!g || tractor.speed >= 0 || Math.abs(g.lateral) >= COUPLE_DIST) return;
  // shortcut: janela de 1 m além do limite (passo de ré por frame é menor), amplie se o passo crescer.
  if (g.along > -COUPLE_DIST || g.along < -COUPLE_DIST - 1) return;
  const back = -COUPLE_DIST - g.along;
  tractor.pos.x += g.sa * back;
  tractor.pos.y += g.ca * back;
  tractor.speed = 0;
  tractor.vel.set(0, 0);
  tractor.push.set(0, 0);
}

/** Solta a carreta do cavalo (destruída, cavalo removido ou reciclado). */
export function detachTrailer(tractor: Vehicle): void {
  if (tractor.trailer) tractor.trailer.tractor = null;
  tractor.trailer = null;
}
