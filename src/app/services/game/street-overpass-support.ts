import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import { FLYOVER_BODY_Y, FLYOVER_WALL_M, flyoverToeM, type OverpassSample } from '../../models/world-overpasses';

export type StreetOverpass = (x: number, z: number, out: OverpassSample) => boolean;

const ABUTMENT_REACH_M = 3;
const PARAPET_SKIN_M = 0.05;
const STEPS = [-1, 0, 1] as const;

let streetOverpass: StreetOverpass | null = null;

export function setStreetOverpass(overpass: StreetOverpass | null): void {
  streetOverpass = overpass;
}

const centre = (): OverpassSample => ({ s: 0, lateral: 0, y: 0, dy: 0, flyover: null });
const CENTRE = centre(), FRONT = centre(), REAR = centre(), PROBE = centre();

function axleY(x: number, z: number, out: OverpassSample): number {
  return streetOverpass!(x, z, out) ? out.y : 0;
}

/** Level 1 follows the profile between the toes; level 0 only climbs on at the toe band, inside the curb lines. */
export function rideStreetOverpass(v: Vehicle): boolean {
  if (!streetOverpass) return false;
  const hit = streetOverpass(v.pos.x, v.pos.y, CENTRE) && CENTRE.flyover !== null;
  const flyover = CENTRE.flyover;
  if (!hit || !flyover) {
    v.deckLevel = 0;
    return false;
  }
  const beyondToe = Math.abs(CENTRE.s) > flyoverToeM(flyover);
  const outside = Math.abs(CENTRE.lateral) > flyover.curbM;
  const low = CENTRE.y <= FLYOVER_BODY_Y;
  if (v.deckLevel === 0 && (beyondToe || outside || !low)) return false;
  if (beyondToe || (low && outside)) {
    v.deckLevel = 0;
    return false;
  }
  v.deckLevel = 1;
  const fx = Math.sin(v.angle), fz = Math.cos(v.angle), half = v.wheelbase / 2;
  const front = axleY(v.pos.x + fx * half, v.pos.y + fz * half, FRONT);
  const rear = axleY(v.pos.x - fx * half, v.pos.y - fz * half, REAR);
  v.roadY = (front + rear) / 2;
  v.roadGrade = (front - rear) / v.wheelbase;
  v.roadCurv = 0;
  return true;
}

function push(v: Vehicle, ax: number, az: number, sign: number, amount: number, out: THREE.Vector2): void {
  v.pos.x += sign * amount * ax;
  v.pos.y += sign * amount * az;
  out.set(sign * ax, sign * az);
}

const sideOf = (lateral: number): number => (lateral < 0 ? -1 : 1);

function parapetHit(v: Vehicle, p: OverpassSample, out: THREE.Vector2): boolean {
  const f = p.flyover!;
  const depth = Math.abs(p.lateral) - (f.curbM - PARAPET_SKIN_M);
  if (p.y <= FLYOVER_BODY_Y || depth <= 0) return false;
  push(v, -f.dz, f.dx, -sideOf(p.lateral), depth, out);
  return true;
}

function bodyHit(v: Vehicle, p: OverpassSample, out: THREE.Vector2): boolean {
  const f = p.flyover!;
  const face = f.halfM, reach = f.curbM + FLYOVER_WALL_M;
  const along = Math.abs(p.s);
  if (p.y <= FLYOVER_BODY_Y || along < face || along > flyoverToeM(f) || Math.abs(p.lateral) >= reach) return false;
  const sideways = reach - Math.abs(p.lateral), ringward = along - face;
  if (ringward < sideways && ringward < ABUTMENT_REACH_M) push(v, f.dx, f.dz, -sideOf(p.s), ringward, out);
  else push(v, -f.dz, f.dx, sideOf(p.lateral), sideways, out);
  return true;
}

/** Level 1: parapets on the curb lines. Level 0: the ramp body and its abutment faces are solid. */
export function streetOverpassCollide(v: Vehicle, out: THREE.Vector2, contact?: { structural: boolean }): THREE.Vector2 | null {
  if (!streetOverpass || v.roadSegS >= 0) return null;
  const fx = Math.sin(v.angle), fz = Math.cos(v.angle), half = v.spec.wid / 2;
  let hit = false;
  for (const k of STEPS) {
    for (let side = -1; side <= 1; side += 2) {
      const px = v.pos.x + fx * v.halfLen * k + fz * half * side, pz = v.pos.y + fz * v.halfLen * k - fx * half * side;
      if (!streetOverpass(px, pz, PROBE) || !PROBE.flyover) continue;
      const touched = v.deckLevel === 1 ? parapetHit(v, PROBE, out) : bodyHit(v, PROBE, out);
      hit ||= touched;
    }
  }
  if (hit && contact) contact.structural = true;
  return hit ? out : null;
}

export function flyoverLevelCut(a: Vehicle, b: Vehicle): boolean {
  if (!streetOverpass || a.deckLevel === b.deckLevel) return false;
  const ground = a.deckLevel === 0 ? a : b;
  if (!streetOverpass(ground.pos.x, ground.pos.y, PROBE)) return false;
  const flyover = PROBE.flyover;
  return !!flyover && PROBE.y > FLYOVER_BODY_Y && Math.abs(PROBE.lateral) < flyover.curbM + FLYOVER_WALL_M;
}

export function underStreetFlyover(v: Vehicle): boolean {
  if (!streetOverpass || v.deckLevel !== 0 || !streetOverpass(v.pos.x, v.pos.y, PROBE)) return false;
  const flyover = PROBE.flyover;
  return !!flyover && PROBE.y > FLYOVER_BODY_Y && Math.abs(PROBE.lateral) < flyover.curbM + FLYOVER_WALL_M;
}

export function streetOverpassBlocks(x: number, z: number, r: number): boolean {
  if (!streetOverpass || !streetOverpass(x, z, PROBE)) return false;
  const f = PROBE.flyover;
  if (!f) return false;
  return PROBE.y > FLYOVER_BODY_Y && Math.abs(PROBE.s) > f.halfM - r && Math.abs(PROBE.lateral) < f.curbM + FLYOVER_WALL_M + r;
}

export function streetDeckContains(x: number, z: number, radius: number): boolean {
  if (!streetOverpass || !streetOverpass(x, z, PROBE) || !PROBE.flyover) return false;
  return Math.abs(PROBE.lateral) + radius <= PROBE.flyover.curbM &&
    Math.abs(PROBE.s) + radius <= flyoverToeM(PROBE.flyover);
}

export function streetOverpassY(x: number, z: number): number {
  return streetOverpass ? axleY(x, z, PROBE) : 0;
}
