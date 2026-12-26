import * as THREE from 'three';
import { MathUtils } from 'three';
import { pacer } from '../../city/street-pacer';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { outlinePoints } from '../campos-town/town-outline';
import type { TownPack, TownSpan } from '../campos-town/town-pack';
import { ROAD_BED_M } from '../real-road/real-road';

const MARGIN = 3, DEPTH = .5, CELL = 20, BANK = 8, SLOPE = .8;
/** How far beyond the edge of a deck or a shallow stretch the ground is held down. */
export const BANK_REACH = MARGIN + BANK;
// Behind a kerb the ground stays under the walk and then rises like it does beside a plain street.
const WALK = 2.3, SWELL = .24, NEAR = 7.3, GRID = 8;

export type Ceiling = (x: number, z: number) => number;

/** Highest the ground may reach under the raised decks: half a metre below the lowest deck over (x, z), rising as a
 *  bank beyond the deck edge so lowered ground never ends in a cliff. */
export function deckCeiling(decks: Iterable<TownSpan>): Ceiling {
  const cells = new Map<string, TownSpan[]>();
  for (const s of decks) {
    const reach = Math.max(s.radius, s.endRadius) + MARGIN + BANK;
    for (let cx = Math.floor((Math.min(s.x, s.x + s.dx) - reach) / CELL); cx <= Math.floor((Math.max(s.x, s.x + s.dx) + reach) / CELL); cx++) {
      for (let cz = Math.floor((Math.min(s.z, s.z + s.dz) - reach) / CELL); cz <= Math.floor((Math.max(s.z, s.z + s.dz) + reach) / CELL); cz++) {
        const id = `${cx},${cz}`;
        const list = cells.get(id);
        if (list) list.push(s); else cells.set(id, [s]);
      }
    }
  }
  return (x, z) => {
    let top = Infinity;
    for (const s of cells.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []) {
      const rx = x - s.x, rz = z - s.z;
      const t = MathUtils.clamp((rx * s.dx + rz * s.dz) * s.invLengthSq, 0, 1);
      const beyond = Math.hypot(rx - t * s.dx, rz - t * s.dz) - MathUtils.lerp(s.radius, s.endRadius, t) - MARGIN;
      if (beyond < BANK) top = Math.min(top, s.y + t * s.dy - DEPTH + Math.max(0, beyond) * SLOPE);
    }
    return top;
  };
}

/** Highest the ground may reach around the kerbs and the open asphalt of a tile, which lie further out than the edges of its streets. */
export function pavedCeiling(packs: readonly TownPack[], i: number, j: number): Ceiling {
  const cells = new Map<number, number[]>(), minX = (i - .5) * W - NEAR, minZ = (j - .5) * D - NEAR;
  const cell = (x: number, z: number) => Math.floor((x - minX) / GRID + 1) * 1024 + Math.floor((z - minZ) / GRID + 1);
  for (const pack of packs) for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) {
    const outline = pack.tile(u, v)?.outline?.[pack.level], bed = pack.level ? DEPTH : ROAD_BED_M;
    if (outline) for (const [x, z, y] of outlinePoints(outline)) {
      if (x < minX || z < minZ || x > minX + W + 2 * NEAR || z > minZ + D + 2 * NEAR) continue;
      for (const dx of [-GRID, 0, GRID]) for (const dz of [-GRID, 0, GRID]) {
        const id = cell(x + dx, z + dz), list = cells.get(id);
        if (list) list.push(x, z, y - bed); else cells.set(id, [x, z, y - bed]);
      }
    }
  }
  return (x, z) => {
    let top = Infinity;
    const near = cells.get(cell(x, z)) ?? [];
    for (let k = 0; k < near.length; k += 3) {
      const away = Math.hypot(x - near[k], z - near[k + 1]);
      if (away < NEAR) top = Math.min(top, near[k + 2] + Math.max(0, away - WALK) ** 2 * SWELL);
    }
    return top;
  };
}

/** Lowers terrain vertices that would show through a street: the ground blends up to streets beside a low ramp. */
export function* sinkUnderDecks(geometry: THREE.BufferGeometry, ceiling: Ceiling): Generator<void, void, void> {
  const pause = pacer();
  const position = geometry.attributes['position'] as THREE.BufferAttribute;
  let changed = false;
  for (let k = 0; k < position.count; k++) {
    if ((k & 255) === 255 && pause()) yield;
    const top = ceiling(position.getX(k), position.getZ(k));
    if (position.getY(k) <= top) continue;
    position.setY(k, top);
    changed = true;
  }
  if (changed) position.needsUpdate = true;
}
