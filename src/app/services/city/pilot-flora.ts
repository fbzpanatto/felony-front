import { withDistanceModel } from './building-lod';
import * as THREE from 'three';
import { hash2 } from '../../models/utils';
import type { Buckets } from './buckets';
import type { TreeKind } from './flora';
import { LAYER } from './geometry';

/** Pilot units to game units (the game street is ~1.3x the pilot street). */
export const PILOT_G = 1.3;

/**
 * Pilot crown: eleven alpha-tested leaf cards on a phyllotaxis sphere, lit with up-tilted normals
 * so the crown shades like a volume (ported from the pilot `crownGeometry`).
 */
function crownCards(count = 11): THREE.BufferGeometry {
  const pos: number[] = [], norm: number[] = [], uv: number[] = [], indices: number[] = [];
  for (const j of [0, 5, 2, 8, 4, 10, 1, 7, 3, 9, 6]) {
    if (indices.length === count * 6) break;
    const a = j * 2.39996, cy = 1 - (j + 0.5) * 2 / 11, r = Math.sqrt(1 - cy * cy);
    const cx = Math.cos(a) * r * 0.66, cz = Math.sin(a) * r * 0.66;
    const tilt = 0.44 + (0.5 + 0.5 * Math.sin(j * 12.6)) * 0.26, spread = 0.66;
    const base = pos.length / 3;
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const dx = (2 * u - 1) * spread, dz = (1 - 2 * v) * spread;
      pos.push(cx + Math.cos(a) * dx - Math.sin(a) * dz, cy * 0.74 + dz * tilt, cz + Math.sin(a) * dx + Math.cos(a) * dz);
      norm.push(cx * 0.6, 0.8 + cy * 0.17, cz * 0.6);
      uv.push(u, v);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  geo.normalizeNormals();
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  return geo;
}

export const PILOT_CROWN = withDistanceModel(crownCards(), () => crownCards(8), true);
const LEAVES = 4;
const TREE_CLUSTERS = [0, 1, 2, 3, 4, 6, 7, 8, 9, 10] as const;

export const PILOT_TRUNK = new THREE.CylinderGeometry(0.63, 1, 1, 6);

type FloraBatch = Pick<Buckets, 'geo' | 'quad' | 'in'>;

export function pilotTree(bk: FloraBatch, kind: TreeKind, x: number, y: number, z: number,
  trunkH: number, width: number, height: number, turn: number, seedX = x, seedZ = z): void {
  const column = kind.shape === 'column' || kind.shape === 'pine';
  const palm = kind.shape === 'palm';
  const spread = width * (column ? 0.24 : 0.38);
  const tall = height * (column ? 0.43 : palm ? 0.24 : 0.33);
  const stem = trunkH * (palm ? 1.75 : 1.35);
  const flower = kind.leaves.includes('treePink') && hash2(x + 19, z - 7) < 0.48;
  bk.quad('pilotContact', x, y + 0.012, z, width, width);
  bk.in(LAYER.tronco, () => bk.geo('pilotBark', PILOT_TRUNK, x, y + stem / 2, z, width * 0.054, stem, width * 0.054));
  bk.in(LAYER.arvore, () => {
    for (const j of TREE_CLUSTERS) {
      const a = turn + j * 2.3998, tier = j / 11;
      const ring = tier < 0.5 ? 1.18 : tier < 0.81 ? 0.83 : 0.45;
      const lift = tier < 0.5 ? 0 : tier < 0.81 ? 0.82 : 1.47;
      const look = hash2(Math.round(seedX * 31) + j * 7, Math.round(seedZ * 29) - j * 3);
      const size = 0.62 + 0.49 * look;
      const tone = flower && j % 4 !== 0 ? 4 + j % 3 : Math.floor(look * LEAVES);
      // A distinct yaw step keeps adjacent clusters from repeating the cards' spiral.
      const yaw = turn + j * 2.504;
      bk.geo('pilotLeaf' + tone, PILOT_CROWN, x + Math.cos(a) * ring * spread, y + stem + (lift + (look - 0.5) * 0.7) * tall,
        z + Math.sin(a) * ring * spread, size * 1.35 * spread, size * 1.29 * tall, size * 1.35 * spread, yaw);
    }
  });
}

/** Low pilot shrub: a squat crown cluster. */
export function pilotShrub(bk: FloraBatch, x: number, y: number, z: number, size: number, seedX = x, seedZ = z): void {
  const s = size * PILOT_G;
  const tone = Math.floor(hash2(Math.round(seedX * 13), Math.round(seedZ * 19)) * LEAVES);
  bk.in(LAYER.arvore, () => {
    for (let j = 0; j < 3; j++) {
      const a = j * 2.1;
      bk.geo('pilotLeaf' + ((tone + j) % LEAVES), PILOT_CROWN, x + Math.cos(a) * 0.3 * s, y + 0.45 * s, z + Math.sin(a) * 0.3 * s, 0.85 * s, 0.6 * s, 0.85 * s, a);
    }
  });
}
