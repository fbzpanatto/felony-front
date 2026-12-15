import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';
import type { Sp070Road } from '../places/sp070/sp070-road';

export type PlaceRoad = Pick<Sp070Road, 'covers' | 'support' | 'collide' | 'groundY'> & {
  footObstacle?(x: number, z: number, radius: number, normal: THREE.Vector2, solidOnly: boolean): number;
  vaultHeight?(x: number, z: number): number | null;
};

export function footObstacle(x: number, z: number, radius: number, normal: THREE.Vector2, solidOnly = false): number {
  return placeRoad?.footObstacle?.(x,z,radius,normal,solidOnly) ?? 0;
}

export function vaultHeight(x: number, z: number): number | null {
  return placeRoad?.vaultHeight?.(x,z) ?? null;
}

let placeRoad: PlaceRoad | null = null;

export function setPlaceRoad(road: PlaceRoad | null): void {
  placeRoad = road;
}

const PROBE = new THREE.Vector2();
const NORMAL = new THREE.Vector2();

/** Real-place roads carry their own height field: the car follows the road, or the carved terrain beside it. */
export function ridePlaceRoad(v: Vehicle): boolean {
  v.gutterProbe = undefined;
  v.onPlaceRoad = !!placeRoad?.covers(v.pos.x, v.pos.y);
  if (!v.onPlaceRoad || !placeRoad) return false;
  placeRoad.support(v);
  return true;
}

/** Guard rails of the place road: three probes along the body, pushed back to the asphalt side. */
export function placeRoadCollide(v: Vehicle, out: THREE.Vector2, contact?: { structural: boolean }): THREE.Vector2 | null {
  if (!placeRoad?.covers(v.pos.x, v.pos.y)) return null;
  const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
  const half = v.spec.wid / 2, reach = Math.max(0, v.halfLen - half);
  let nx = 0, nz = 0;
  for (let k = -1; k <= 1; k++) {
    const x = v.pos.x + fx * reach * k, z = v.pos.y + fz * reach * k;
    PROBE.set(x, z);
    if (!placeRoad.collide(PROBE, half, NORMAL)) continue;
    v.pos.x += PROBE.x - x;
    v.pos.y += PROBE.y - z;
    nx += NORMAL.x;
    nz += NORMAL.y;
  }
  if (!nx && !nz) return null;
  if (contact) contact.structural = true;
  return out.set(nx, nz).normalize();
}

/** Rails stop a walker from either side: a person behind a rail must not be thrown onto the asphalt. */
export function placeRoadPush(pos: THREE.Vector2, radius: number, out: THREE.Vector2): boolean {
  return !!placeRoad?.covers(pos.x, pos.y) && placeRoad.collide(pos, radius, out, true);
}

export function placeBarrier(pos: THREE.Vector2, radius: number, out: THREE.Vector2): boolean {
  return placeRoad?.collide(pos, radius, out, true) ?? false;
}

export function onPlaceRoad(x: number, z: number): boolean {
  return !!placeRoad?.covers(x, z);
}

/** Ground height of the place road area at a point, or null outside it. */
export function placeGroundY(x: number, z: number): number | null {
  return placeRoad?.groundY(x, z) ?? null;
}
