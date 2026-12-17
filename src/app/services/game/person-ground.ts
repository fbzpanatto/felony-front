import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { pilotViaduct } from '../../models/viaduct';

export interface PersonGroundWorld {
  isOnRoad(x: number, z: number, margin?: number): boolean;
}

function smooth(value: number): number {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export function supportHeight(world: PersonGroundWorld, x: number, z: number, sidewalkY = CONFIG.SIDEWALK_H): number {
  if (pilotViaduct().onLeadIn(x, z, 0.02)) return pilotViaduct().apronAt(x, z);
  if (world.isOnRoad(x, z, 0.6)) return 0;
  if (!world.isOnRoad(x, z, -0.7)) return sidewalkY;
  let low = -0.7, high = 0.6;
  for (let i = 0; i < 8; i++) {
    const margin = (low + high) / 2;
    if (world.isOnRoad(x, z, margin)) low = margin;
    else high = margin;
  }
  const distance = (low + high) / 2;
  // Lift before the toe meets the curb; its cap sits 3 cm above the paving.
  return sidewalkY * smooth((0.6 - distance) / 0.35)
    + 0.06 * smooth((0.6 - distance) / 0.35) * smooth((distance + 0.7) / 0.25);
}
