import type { Vehicle } from '../../../models/vehicle';
import { nearestOnPaths, type StreetLaneGraph } from '../../traffic/street/lane-graph';
import type { StreetPoliceDeps } from './street-police-deps';
import { StreetWallSight } from './street-wall-sight';

export function pilotStart(graph: StreetLaneGraph, player: Vehicle, city: Pick<StreetPoliceDeps['city'], 'isOnRoad' | 'collideBuildings'>,
  occupied: (x: number, z: number) => boolean) {
  const fx = Math.sin(player.angle), fz = Math.cos(player.angle);
  const hit = { path: -1, seg: 0, s: 0, dist: 0 };
  const walls = new StreetWallSight(city);
  for (const gap of [32, 24, 18, 12]) {
    const px = player.pos.x - gap * fx, pz = player.pos.y - gap * fz;
    if (!nearestOnPaths(graph, px, pz, true, 6, fx, fz, hit)) continue;
    const lane = graph.paths[hit.path]!, k = hit.seg;
    if (lane.terminal || lane.portalBound || lane.fx[k]! * fx + lane.fz[k]! * fz < 0.8) continue;
    const delta = hit.s - lane.cum[k]!;
    const x = lane.xs[k]! + lane.fx[k]! * delta, z = lane.zs[k]! + lane.fz[k]! * delta;
    const y = lane.ys[k]! + (lane.ys[k + 1]! - lane.ys[k]!) * delta / (lane.cum[k + 1]! - lane.cum[k]!);
    if (Math.abs(y - player.roadY) > 1 + gap * 0.15 || occupied(x, z) ||
        !walls.roadClear(player, x, z, city, Math.ceil(gap / 1.5))) continue;
    return { x, z, lane, s: hit.s, k };
  }
  return;
}
