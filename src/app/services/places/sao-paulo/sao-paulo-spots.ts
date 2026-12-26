import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownWorld } from '../campos-town/town-world';

type Spot = { readonly name: string; readonly x: number; readonly z: number; readonly level?: number };

export const SAO_PAULO_SPOTS: Readonly<Record<'portal' | 'bandeiras' | 'luz' | 'minhocao' | 'cha' | 'pacaembu' | 'masp' | 'ibirapuera', Spot>> = {
  portal: { name: 'Marginal · SP-070', x: -40, z: 0 },
  bandeiras: { name: 'Ponte das Bandeiras', x: -1720, z: -346, level: 1 },
  luz: { name: 'Estação da Luz', x: -2230, z: 1498 },
  minhocao: { name: 'Minhocão', x: -4005, z: 1663, level: 1 },
  cha: { name: 'Viaduto do Chá', x: -2543, z: 2720, level: 2 },
  pacaembu: { name: 'Pacaembu', x: -5276, z: 2940 },
  masp: { name: 'MASP', x: -4309, z: 4446 },
  ibirapuera: { name: 'Ibirapuera', x: -4500, z: 7350 },
};

export type SaoPauloSpot = keyof typeof SAO_PAULO_SPOTS;

/** Nearest drivable lane of a layer (0 = streets, > 0 bridges) to a local point, in world coordinates, heading with the traffic. */
export function saoPauloSpot(world: TownWorld, x: number, z: number, level = 0): { x: number; y: number; z: number; angle: number } | null {
  const pack = [world.pack, ...world.levels].find(layer => layer.level === level);
  const tile = pack?.tile(Math.round(x/W), Math.round(z/D));
  if (!pack || !tile) return null;
  let best: { x: number; y: number; z: number; angle: number } | null = null, nearest = Infinity;
  for (const s of pack.spans(tile, 120)) {
    const t = Math.min(1, Math.max(0, ((x-s.x)*s.dx + (z-s.z)*s.dz) * s.invLengthSq));
    const px = s.x + t*s.dx, pz = s.z + t*s.dz, gap = Math.hypot(px-x, pz-z);
    if (gap >= nearest) continue;
    const length = Math.hypot(s.dx, s.dz), tx = s.dx/length, tz = s.dz/length;
    const offset = s.road.oneWay ? 0 : s.laneWidth / 2;
    nearest = gap;
    best = { x: world.origin.x + px + tz*offset, y: world.origin.y + s.y + t*s.dy, z: world.origin.z + pz - tx*offset, angle: Math.atan2(tx, tz) };
  }
  return best;
}
