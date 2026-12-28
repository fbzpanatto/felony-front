import { BUS_WHEELBASE_RATIO, STREET_CONFIG, KANJO_WHEELBASE_RATIO } from '../../../models/street-config';
import type { VehicleType } from '../../../models/types';
import { DRIVE_SIDE } from '../../../models/road-profile';
import type { StreetPath } from '../../traffic/street/lane-graph';
import { swingAt } from '../../traffic/street/turn-swing';
import { clearLine, KERB_LIMIT_M } from './town-arc';
import type { TownNetwork } from './town-network';

export function minimumRadius(type: VehicleType): number {
  const spec = STREET_CONFIG.VEHICLES[type];
  const ratio = type === 'bus' ? BUS_WHEELBASE_RATIO : type === 'kanjo' ? KANJO_WHEELBASE_RATIO : STREET_CONFIG.WHEELBASE_RATIO;
  return spec.len*ratio/Math.tan(spec.steerMax);
}

function capacity(path: StreetPath, net: TownNetwork): number {
  const TOP = net.origin;
  if (path.terminal) return 0;
  let radius = Infinity;
  for (let k = 1; k < path.angle.length; k++) {
    const bend = Math.abs(path.angle[k]-path.angle[k-1]);
    if (bend > .001) radius = Math.min(radius,(path.cum[k]-path.cum[k-1])/bend);
  }
  if (path.kind === 'lane') return radius;
  if (!clearLine(path,(x,z) => net.clearance(x-TOP.x,z-TOP.z))) return 0;
  for (let k = 0; k < path.angle.length; k++) {
    const x = path.xs[k]-TOP.x, z = path.zs[k]-TOP.z;
    if (net.clearance(x,z) > -KERB_LIMIT_M) return 0;
    const fx = Math.sin(path.angle[k]), fz = Math.cos(path.angle[k]);
    for (const side of [-1,1]) {
      if (net.clearance(x+side*fx*4.5,z+side*fz*4.5) > -1.5) radius = Math.min(radius,minimumRadius('truck')-.1);
    }
  }
  return radius;
}

const SWING_STEP_M = .25, SWING_MAX_M = 2, SWING_ROOM_M = 1.5;

// Worst kerb room of a bus body, its axis on the path tangent, shifted by the path's swing. Stops once it falls to `enough`.
function room(path: StreetPath, net: TownNetwork, enough = -Infinity): number {
  const TOP = net.origin, bus = STREET_CONFIG.VEHICLES.bus, half = bus.wid/2, reach = bus.len/2;
  let worst = Infinity;
  for (let k = 0; k < path.angle.length && worst > enough; k++) {
    const fx = Math.sin(path.angle[k]), fz = Math.cos(path.angle[k]), e = swingAt(path,path.cum[k]);
    const x = path.xs[k]-TOP.x-fz*e, z = path.zs[k]-TOP.z+fx*e;
    for (const along of [-reach,0,reach]) for (const across of [-half,half]) {
      worst = Math.min(worst,-net.clearance(x+fx*along-fz*across,z+fz*along+fx*across));
    }
  }
  return worst;
}

// Long vehicles swing towards the free side of the road: the opposing lanes under DRIVE_SIDE.
function swing(path: StreetPath, net: TownNetwork): void {
  const bend = Math.abs(Math.atan2(Math.sin(path.angle.at(-1)!-path.angle[0]),Math.cos(path.angle.at(-1)!-path.angle[0])));
  if (path.kind !== 'connector' || bend < .6) return;
  let best = 0, bestRoom = room(path,net);
  for (let e = SWING_STEP_M; bestRoom < SWING_ROOM_M && e <= SWING_MAX_M; e += SWING_STEP_M) {
    path.swing = DRIVE_SIDE*e;
    const value = room(path,net,bestRoom+.05);
    if (value > bestRoom+.05) { best = path.swing; bestRoom = value; }
  }
  path.swing = best || undefined;
}

// A feasible entry must also lead to a feasible exit, even through consecutive junctions.
export function* measureClearance(paths: StreetPath[], net: TownNetwork): Generator<void> {
  const incoming: number[][] = paths.map(() => []);
  const queue: number[] = [];
  for (const p of paths) {
    p.turnRadius = capacity(p,net);
    swing(p,net);
    for (const id of p.succ) incoming[id].push(p.id);
    queue.push(p.id);
    if (p.id % 4 === 0) yield;
  }
  while (queue.length) {
    const path = paths[queue.pop()!];
    let best = 0;
    for (const id of path.succ) best = Math.max(best,paths[id].turnRadius!);
    if (best >= path.turnRadius!) continue;
    path.turnRadius = best;
    for (const id of incoming[path.id]) queue.push(id);
  }
}
