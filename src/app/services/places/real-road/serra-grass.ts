import { BufferGeometry, type Matrix4 } from 'three';
import type { Plant } from '../campos-town/lod-batch';
import { SerraGrove } from './serra-grove';

let blades: BufferGeometry | undefined;

export function serraGrass(): BufferGeometry {
  if (blades) return blades;
  const grove = new SerraGrove();
  grove.meadow(0, 0, 0, 1, false, .5);
  return blades = grove.geometry()!;
}

export function placeGrass(m: Matrix4, plant: Plant): void {
  const size = plant.size * .74;
  m.makeScale(size, size, size).setPosition(plant.origin);
  m.elements[13] += plant.size * .22;
  m.elements[3] = plant.coverage ?? 1;
  m.elements[11] = plant.yaw < 1.1 ? 1 : 0;
}
