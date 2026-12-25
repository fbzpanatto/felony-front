import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import type { Sp070Road } from '../places/sp070/sp070-road';
import { resolveBarrier, type BarrierField } from '../places/campos-town/town-walls';
import type { BarrierContact, WallContact } from './wall-contact';

export type PlaceRoad = Pick<Sp070Road, 'covers' | 'support' | 'collide' | 'groundY'> & {
  footObstacle?(x: number, z: number, radius: number, normal: THREE.Vector2, solidOnly: boolean): number;
  vaultHeight?(x: number, z: number): number | null;
  /** Layered roads keep a vehicle to the deck nearest this height. */
  atHeight?(y: number): void;
};

export function footObstacle(x: number, z: number, radius: number, normal: THREE.Vector2, solidOnly = false): number {
  return roadAt(x,z)?.footObstacle?.(x,z,radius,normal,solidOnly) ?? 0;
}

export function vaultHeight(x: number, z: number): number | null {
  return roadAt(x,z)?.vaultHeight?.(x,z) ?? null;
}

interface RoadSource {
  roadAt(x: number, z: number): PlaceRoad | null;
}

let source: RoadSource | null = null;

export function setPlaceRoad(road: PlaceRoad | RoadSource | null): void {
  source = road && !('roadAt' in road) ? { roadAt: () => road } : road;
}

function roadAt(x: number, z: number): PlaceRoad | null {
  return source?.roadAt(x, z) ?? null;
}

/** Layered places answer probes for the last height given to them: another car's, unless the caller sets its own. */
export function levelProbes(v: Vehicle): void {
  roadAt(v.pos.x, v.pos.y)?.atHeight?.(v.roadY);
}

function coveredRoad(x: number, z: number): PlaceRoad | null {
  const road = roadAt(x, z);
  return road?.covers(x, z) ? road : null;
}

const PROBE = new THREE.Vector2();
const NORMAL = new THREE.Vector2();

/** Real-place roads carry their own height field: the car follows the road, or the carved terrain beside it. */
export function ridePlaceRoad(v: Vehicle): boolean {
  v.gutterProbe = undefined;
  const placeRoad = coveredRoad(v.pos.x, v.pos.y);
  v.onPlaceRoad = !!placeRoad;
  if (!placeRoad) return false;
  placeRoad.support(v);
  return true;
}

/** Guard rails of the place road: three probes along the body, pushed back to the asphalt side. */
export function placeRoadCollide(v: Vehicle, out: THREE.Vector2, contact?: BarrierContact,
  oldX = v.pos.x, oldZ = v.pos.y, oldAngle = v.angle): THREE.Vector2 | null {
  const placeRoad = coveredRoad(v.pos.x, v.pos.y) ?? coveredRoad(oldX, oldZ);
  if (!placeRoad) return null;
  placeRoad.atHeight?.(v.roadY);
  if (!sweepRoad(v, placeRoad, out, oldX, oldZ, oldAngle, contact?.wall)) return null;
  if (contact) contact.structural = true;
  return out;
}

const separationNormal = new THREE.Vector2();

export function separateAlongRoad(v: Vehicle, dx: number, dz: number): void {
  const x = v.pos.x, z = v.pos.y;
  v.pos.x += dx;
  v.pos.y += dz;
  if (source && (dx || dz)) placeRoadCollide(v, separationNormal, undefined, x, z);
}

export type RoadBarrier = Pick<PlaceRoad, 'collide'> | BarrierField;

function probeRoad(v: Vehicle, road: RoadBarrier, out: THREE.Vector2, angle: number, wall?: WallContact): THREE.Vector2 | null {
  const fx = Math.sin(angle), fz = Math.cos(angle);
  const half = v.spec.wid / 2, reach = Math.max(0, v.halfLen - half);
  let nx = 0, nz = 0;
  for (let k = -1; k <= 1; k++) {
    const x = v.pos.x + fx * reach * k, z = v.pos.y + fz * reach * k;
    PROBE.set(x, z);
    if ('push' in road) {
      if (!resolveBarrier(road, PROBE, half, NORMAL, wall, reach * k)) continue;
    } else {
      if (!road.collide(PROBE, half, NORMAL)) continue;
      wall?.add(NORMAL, reach * k);
    }
    v.pos.x += PROBE.x - x;
    v.pos.y += PROBE.y - z;
    nx += NORMAL.x;
    nz += NORMAL.y;
  }
  if (!nx && !nz) return null;
  return out.set(nx, nz).normalize();
}

export function sweepRoad(v: Vehicle, road: RoadBarrier, out: THREE.Vector2,
  oldX: number, oldZ: number, oldAngle: number, wall?: WallContact): boolean {
  const radius = v.spec.wid / 2, reach = Math.max(0, v.halfLen - radius);
  const dx = v.pos.x - oldX, dz = v.pos.y - oldZ;
  const turn = Math.atan2(Math.sin(v.angle - oldAngle), Math.cos(v.angle - oldAngle));
  const steps = Math.max(1, Math.ceil((Math.hypot(dx, dz) + Math.abs(turn) * reach) / (radius * 0.45)));
  v.pos.set(oldX, oldZ);
  let hit = false;
  for (let step = 1; step <= steps; step++) {
    v.pos.x += dx / steps;
    v.pos.y += dz / steps;
    if (probeRoad(v, road, out, oldAngle + turn * step / steps, wall)) hit = true;
  }
  return hit;
}

/** Rails stop a walker from either side: a person behind a rail must not be thrown onto the asphalt. */
export function placeRoadPush(pos: THREE.Vector2, radius: number, out: THREE.Vector2): boolean {
  const placeRoad = coveredRoad(pos.x, pos.y);
  if (!placeRoad) return false;
  if (!placeRoad.footObstacle) return placeRoad.collide(pos,radius,out,true);
  const depth = placeRoad.footObstacle(pos.x,pos.y,radius,out,false);
  if (!depth) return false;
  pos.addScaledVector(out,depth);
  return true;
}

export function placeBarrier(pos: THREE.Vector2, radius: number, out: THREE.Vector2): boolean {
  return roadAt(pos.x, pos.y)?.collide(pos, radius, out, true) ?? false;
}

export function onPlaceRoad(x: number, z: number): boolean {
  return !!coveredRoad(x, z);
}

/** Ground height of the place road area at a point, or null outside it. */
export function placeGroundY(x: number, z: number): number | null {
  return roadAt(x, z)?.groundY(x, z) ?? null;
}
