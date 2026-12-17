import { BUS_WHEELBASE_RATIO, STREET_CONFIG, KANJO_WHEELBASE_RATIO } from '../../../models/street-config';
import type { VehicleType } from '../../../models/types';
import { CAMPOS_TOP as TOP } from '../../../models/world-descriptor';
import type { StreetPath } from '../../traffic/street/lane-graph';
import type { TownPack } from './town-pack';

export function minimumRadius(type: VehicleType): number {
  const spec = STREET_CONFIG.VEHICLES[type];
  const ratio = type === 'bus' ? BUS_WHEELBASE_RATIO : type === 'kanjo' ? KANJO_WHEELBASE_RATIO : STREET_CONFIG.WHEELBASE_RATIO;
  return spec.len*ratio/Math.tan(spec.steerMax);
}

function capacity(path: StreetPath, pack: TownPack): number {
  if (path.terminal) return 0;
  let radius = Infinity;
  for (let k = 1; k < path.angle.length; k++) {
    const bend = Math.abs(path.angle[k]-path.angle[k-1]);
    if (bend > .001) radius = Math.min(radius,(path.cum[k]-path.cum[k-1])/bend);
  }
  if (path.kind === 'lane') return radius;
  for (let k = 0; k < path.angle.length; k++) {
    const x = path.xs[k]-TOP.x, z = path.zs[k]-TOP.z;
    if (pack.clearance(x,z) > -1.2) return 0;
    const fx = Math.sin(path.angle[k]), fz = Math.cos(path.angle[k]);
    for (const side of [-1,1]) {
      if (pack.clearance(x+side*fx*4.5,z+side*fz*4.5) > -1.5) radius = Math.min(radius,minimumRadius('truck')-.1);
    }
  }
  return radius;
}

// A feasible entry must also lead to a feasible exit, even through consecutive junctions.
export function* measureClearance(paths: StreetPath[], pack: TownPack): Generator<void> {
  const incoming: number[][] = paths.map(() => []);
  const queue: number[] = [];
  for (const p of paths) {
    p.turnRadius = capacity(p,pack);
    for (const id of p.succ) incoming[id].push(p.id);
    queue.push(p.id);
    if (p.id % 64 === 0) yield;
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
