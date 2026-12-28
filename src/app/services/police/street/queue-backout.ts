import * as THREE from 'three';
import { checkOBBCollision } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import { VERT_GATE } from '../../traffic/scan-passes';
import type { AimPoint } from '../../traffic/car-step-motion';
import type { StreetCop } from './street-cop';
import type { StreetPassing } from './street-passing';
import { SHOVE_SPEED } from './street-shove';

const SWING_RAD = 0.9;
const SIDE_ROOM = 0.4;
const WALL_MARGIN = 0.1;
const SLIDE_SPEED = 6;
const probe = new THREE.Vector2();

/** The civilian car within `lead` metres of the bonnet, on the heading the cruiser has now. `pad` widens the look to a car touching a corner. */
export function civilianAtNose(c: Vehicle, neighbors: readonly Vehicle[], lead: number, pad = 0): Vehicle | undefined {
  probe.set(c.pos.x + Math.sin(c.angle) * lead / 2, c.pos.y + Math.cos(c.angle) * lead / 2);
  return neighbors.find(other => {
    if (other.role !== 'traffic' || !other.alive || Math.abs(c.roadY - other.roadY) > VERT_GATE) return false;
    const reach = c.halfLen + other.halfLen + lead + pad + 1;
    return c.pos.distanceToSquared(other.pos) <= reach * reach && checkOBBCollision(probe, c.halfLen + lead / 2, c.spec.wid / 2 + pad, c.angle,
      other.pos, other.halfLen, other.spec.wid / 2, other.angle).collide;
  });
}

/** Side to leave a stopped car by, as `escapeSide`: the one already begun or the pass under way, else away from its middle, unless a wall closes it. */
export function backoutSide(sc: StreetCop, leader: Vehicle, passing: StreetPassing, begun: number): number {
  const c = sc.car, dx = Math.sin(sc.passAngle), dz = Math.cos(sc.passAngle);
  const away = (leader.pos.x - c.pos.x) * dz - (leader.pos.y - c.pos.y) * dx > 0 ? -1 : 1;
  const room = (c.spec.wid + leader.spec.wid) / 2 + SIDE_ROOM;
  const open = (side: number): boolean =>
    passing.laneOpen(c, leader.pos.x, leader.pos.y, dx, dz, dz * side, -dx * side, room, leader.halfLen + c.spec.len, WALL_MARGIN) > 0;
  const side = begun || -Math.sign(sc.offset) || away;
  return open(side) || !open(-side) ? side : -side;
}

/** Heading to back out on. With no room to back straight, the nose swings out, so each go gains some angle. */
export function backoutHeading(sc: StreetCop, tight: boolean): number {
  return tight ? sc.passAngle + sc.escapeSide * SWING_RAD : sc.passAngle;
}

/** Turns out against the car it is boxed in by, then straightens beside it. Returns the speed, 0 once it is past. */
export function easePast(sc: StreetCop, other: Vehicle, aim: AimPoint): number {
  const c = sc.car, dx = Math.sin(sc.passAngle), dz = Math.cos(sc.passAngle);
  const x = other.pos.x - c.pos.x, z = other.pos.y - c.pos.y;
  if (x * dx + z * dz < -c.halfLen - other.halfLen * 0.5) return 0;
  const beside = Math.abs(x * dz - z * dx) > (c.spec.wid + other.spec.wid) / 2 + SIDE_ROOM;
  const heading = beside ? sc.passAngle : backoutHeading(sc, true);
  aim.x = c.pos.x + Math.sin(heading) * 8;
  aim.z = c.pos.y + Math.cos(heading) * 8;
  return beside ? SLIDE_SPEED : SHOVE_SPEED;
}
