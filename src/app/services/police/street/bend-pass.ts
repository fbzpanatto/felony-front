import type { Vehicle } from '../../../models/vehicle';
import { recordFrontGap, VERT_GATE, type FrontScan } from '../../traffic/scan-passes';
import { GAP_ENTRY_MIN } from './street-driving-limits';
import type { StreetPath } from '../../traffic/street/lane-graph';
import type { StreetCop } from './street-cop';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetWallSight } from './street-wall-sight';

export function openRacingLine(sc: StreetCop, neighbors: readonly Vehicle[] | undefined, look: number): boolean {
  if (sc.passing || sc.squeezing || sc.offset || sc.queueRecovery || sc.turnSide || sc.pitArmed || sc.boxing) return false;
  if (!neighbors?.length) return true;
  const c = sc.car, fx = Math.sin(c.angle), fz = Math.cos(c.angle);
  const reach = look + Math.max(c.spec.len, c.speed * 0.6);
  for (const v of neighbors) {
    if (v.role !== 'traffic' || !v.alive || Math.abs(v.roadY - c.roadY) > VERT_GATE) continue;
    const x = v.pos.x - c.pos.x, z = v.pos.y - c.pos.y;
    const ahead = x * fx + z * fz;
    if (ahead < -c.halfLen - v.halfLen || ahead > reach + v.halfLen) continue;
    if (Math.abs(x * fz - z * fx) < c.spec.wid + v.spec.wid) return false;
  }
  return true;
}

export function scanBend(sc: StreetCop, lane: StreetPath, neighbors: readonly Vehicle[], scan: FrontScan, look: number): void {
  const c = sc.car, reach = Math.min(look, lane.length - sc.s);
  const fx = lane.fx[sc.seg]!, fz = lane.fz[sc.seg]!;
  for (const other of neighbors) {
    if (other.role !== 'traffic' || !other.alive || Math.abs(other.roadY - c.roadY) > VERT_GATE) continue;
    const x = other.pos.x - c.pos.x, z = other.pos.y - c.pos.y;
    const ahead = x * fx + z * fz;
    if (ahead < GAP_ENTRY_MIN || ahead > reach) continue;
    let k = sc.seg;
    while (k + 1 < lane.fx.length && lane.cum[k + 1]! < sc.s + ahead) k++;
    const lateral = (other.pos.y - lane.zs[k]!) * lane.fx[k]! - (other.pos.x - lane.xs[k]!) * lane.fz[k]!;
    if (Math.abs(lateral - sc.offset) < (other.spec.wid + c.spec.wid) / 2 &&
      Math.cos(other.angle - lane.angle[k]!) > 0.9) recordFrontGap(scan, c, other, ahead, Math.abs(lateral - sc.offset));
  }
}

export function alongsideTraffic(sc: StreetCop, neighbors: readonly Vehicle[]): boolean {
  const c = sc.car, fx = Math.sin(c.angle), fz = Math.cos(c.angle);
  for (const v of neighbors) {
    if (v.role !== 'traffic' || !v.alive || Math.abs(v.roadY - c.roadY) > VERT_GATE) continue;
    const x = v.pos.x - c.pos.x, z = v.pos.y - c.pos.y;
    const ahead = x * fx + z * fz;
    if (ahead < -c.halfLen && c.speed > v.speed + 2) continue;
    if (Math.abs(ahead) > c.halfLen + v.halfLen + 1 || Math.cos(c.angle - v.angle) < 0.8) continue;
    const inward = Math.sign(sc.offset) * (x * fz - z * fx);
    if (inward > 0 && inward < Math.abs(sc.offset) + (c.spec.wid + v.spec.wid) / 2) return true;
  }
  return false;
}

export function canPassBend(sc: StreetCop, lane: StreetPath, leader: Vehicle | null, gap: number): boolean {
  if (sc.turnSide || sc.grip < 0.95 || lane.ring || !sc.bend || Math.abs(sc.bend) > 0.025) return false;
  if (!leader && !sc.passing) return false;
  if (leader && (leader.role !== 'traffic' || Math.cos(leader.angle - sc.car.angle) < 0.8)) return false;
  const speed = Math.max(sc.car.speed, sc.want);
  const distance = sc.car.spec.len + (leader ? Math.max(0, gap) + leader.spec.len : 0);
  return lane.length - sc.s > distance + Math.max(8, speed * 0.5) &&
    speed * speed * Math.abs(sc.bend) < sc.car.spec.maxLateralG * sc.grip * 9.81 * 0.85;
}

export function bendPassClear(sc: StreetCop, path: StreetPath, offset: number, entry: number,
  walls: StreetWallSight, city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>, exit = 0): boolean {
  const car = sc.car;
  const radius = car.spec.wid / 2 + 0.25;
  const reach = Math.max(entry + car.spec.len, exit);
  if (sc.s + reach >= path.length) return false;
  let k = sc.seg;
  const steps = Math.ceil(reach / radius);
  for (let i = 1; i <= steps; i++) {
    const d = reach * i / steps, at = sc.s + d;
    while (k + 1 < path.fx.length && path.cum[k + 1]! < at) k++;
    const dx = path.fx[k]!, dz = path.fz[k]!;
    const shift = sc.offset + (offset - sc.offset) * Math.min(1, d / entry);
    const x = path.xs[k]! + dx * (at - path.cum[k]!) - dz * shift;
    const z = path.zs[k]! + dz * (at - path.cum[k]!) + dx * shift;
    if (!city.isOnRoad(x, z, 0) || walls.blocked(car, x, z, radius, true)) return false;
  }
  return true;
}
