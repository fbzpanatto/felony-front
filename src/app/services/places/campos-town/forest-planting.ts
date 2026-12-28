import * as T from 'three';
import { hash2 } from '../../../models/utils';
import type { RoadTree, RoadRect } from '../real-road/road-landscape';
import { grove } from './town-habitat';
import type { plantingArea } from './town-vegetation';

export type Species = 0 | 1 | 2;
export interface Tree {
  base: T.Vector3;
  species: Species;
  model: Species | 3 | 4 | 5 | 6;
  height: number;
  girth?: number;
  yaw: number;
  tone: T.Color;
  distance: number;
  close: boolean;
  lastView?: number;
  low: boolean;
}

/** Turns a new shrub into the rock, fern, grass or flower that belongs to the place. */
export type GroundCover = (plant: Tree, x: number, z: number) => void;

function seed(x: number, z: number) {
  return hash2(Math.round(x * 21), Math.round(z * 31));
}

function tree(species: Species, base: T.Vector3, yaw: number, height: number): Tree {
  const { x, z } = base;
  const patch = grove(x, z);
  const warm = 0.58 * seed(x, z) + 0.42 * (1 - patch);
  const light = 0.71 + 0.48 * seed(z, x) + 0.14 * (1 - patch);
  const tone = new T.Color()
    .setRGB(
      [1.22, 1.43, 1.03][species] * (0.82 + warm * 0.48),
      [0.86, 0.87, 0.69][species] * (0.94 + warm * 0.12),
      [0.75, 0.72, 0.97][species] * (1.18 - warm * 0.40)
    )
    .multiplyScalar(light);
  return { species, model: species, base, yaw, height, tone, distance: 0, close: false, low: false };
}

// Minho verges: granite, yellow-flowering gorse (tojo), purple heather (urze), then grass.
export const minhoCover: GroundCover = (current, x, z) => {
  const roll = seed(x + 17, z - 13), light = 0.74 + 0.42 * seed(z + 61, x);
  if (roll < 0.3) {
    current.model = seed(z + 37, x) < 0.6 ? 3 : 5;
    current.tone.setRGB(1.12, 1.08, 1.02).multiplyScalar(light);
  } else if (roll < 0.62) {
    current.tone.setRGB(1.55, 1.28, 0.32).multiplyScalar(light);
  } else if (roll < 0.84) {
    current.model = 4;
    current.tone.setRGB(1.02, 0.52, 0.98).multiplyScalar(light);
  } else {
    current.model = 6;
    current.tone.setRGB(0.92, 0.96, 0.66).multiplyScalar(light);
  }
};

export class ForestPlanting {
  constructor(private readonly groundCover = true, readonly keepRoadRocks = false, private readonly cover?: GroundCover) {}

  readonly trees: Tree[] = [];
  triangles = 0;

  place(
    _flora: Parameters<RoadTree>[0],
    species: Species,
    x: number,
    y: number,
    z: number,
    yaw: number,
    _width: number,
    height: number
  ) {
    this.treeAt(species,x,y,z,yaw,height);
  }

  treeAt(species: Species, x: number, y: number, z: number, yaw: number, height: number, tone?: T.Color) {
    const current = tree(species, new T.Vector3(x, y, z), yaw, height);
    if (tone) current.tone = tone;
    current.girth = .83 + .32 * seed(x + 41, z - 17);
    this.trees.push(current);
    // Keep the original trunk and leaf-card allowance without constructing those meshes.
    this.triangles += 24 + (species === 0 ? 9 : 10) * 22;
  }

  low(x: number, y: number, z: number, size: number, yaw: number) {
    const h = Math.min(3.4, 2.15 * size);
    const current = tree(2, new T.Vector3(x, y - h * 0.22, z), yaw, h);
    current.low = true;
    if (this.groundCover && this.cover) {
      this.cover(current, x, z);
    } else if (this.groundCover) {
      const wood = grove(x, z);
      const roll = seed(x + 17, z - 13);
      const light = 0.72 + 0.46 * seed(z + 61, x);
      if (roll < 0.38 - 0.28 * wood) {
        current.model = seed(z + 37, x) < 0.5 ? 3 : 5;
        current.tone.setRGB(1.06, 1, 0.91).multiplyScalar(light);
      } else if (roll < 0.55 + 0.24 * wood) {
        current.model = 6;
        current.tone.setRGB(0.76 + 0.18 * roll, 0.94, 0.86).multiplyScalar(light);
      } else if (seed(x, z + 97) < 0.55 + 0.45 * wood) {
        current.model = 4;
        current.tone.setRGB(0.74, 0.62, 0.79).multiplyScalar(light);
      }
    }
    this.trees.push(current);
    this.triangles += 66;
  }

  granite(x: number, y: number, z: number, height: number, yaw: number) {
    const current = tree(2, new T.Vector3(x,y-height*.23,z), yaw, height);
    current.low = true;
    current.model = seed(z+37,x) < .58 ? 3 : 5;
    current.tone.setRGB(1.12,1.08,1.02).multiplyScalar(.78 + .34 * seed(z,x));
    this.trees.push(current);
    this.triangles += 66;
  }

  thicken(rect: RoadRect, allow: ReturnType<typeof plantingArea>, floor: (x: number, z: number) => number) {
    const count = this.trees.length;
    const left = rect.ix * rect.sizeX,
      top = rect.iz * rect.sizeZ;
    const occupied = new Set<number>();
    const cell = (x: number, z: number) => Math.floor(x / 4) * 16384 + Math.floor(z / 4);
    for (const { base } of this.trees) occupied.add(cell(base.x, base.z));
    for (let i = 0; i < count; i++) {
      const parent = this.trees[i],
        { x, y, z } = parent.base;
      if (z > -100 || parent.height < 7 || seed(x + 71, z) > 0.28 + 0.52 * grove(x, z)) continue;
      const angle = seed(z + 13, x) * Math.PI * 2;
      const distance = 6 + seed(x, z + 51) * 5;
      const px = x + Math.cos(angle) * distance,
        pz = z + Math.sin(angle) * distance;
      if (px < left + 4 || px > left + rect.sizeX - 4 || pz < top + 4 || pz > top + rect.sizeZ - 4) continue;
      const key = cell(px, pz);
      if (
        occupied.has(key) ||
        occupied.has(key - 1) ||
        occupied.has(key + 1) ||
        occupied.has(key - 16384) ||
        occupied.has(key + 16384)
      )
        continue;
      const height = Math.min(10, parent.height * (0.54 + 0.32 * seed(pz, px)));
      if (!allow(px, pz, Math.max(19, height * 2.6))) continue;
      const py = floor(px, pz);
      if (!Number.isFinite(py) || Math.abs(py - y) > distance * 0.45) continue;
      occupied.add(key);
      const species = seed(px + 23, pz) < 0.65 ? parent.species : seed(px, pz) < 0.5 ? 1 : 2;
      this.trees.push(tree(species, new T.Vector3(px, py - 0.12, pz), angle, height));
    }
  }
}
