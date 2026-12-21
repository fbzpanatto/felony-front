import * as THREE from 'three';
import { MathUtils } from 'three';
import { pacer } from '../../city/street-pacer';
import type { TownSpan } from '../campos-town/town-pack';

const MARGIN = 3, DEPTH = .5, CELL = 20, BANK = 8, SLOPE = .8;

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

/** Lowers terrain vertices that would show through a raised deck: the ground blends up to streets beside a low ramp. */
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
