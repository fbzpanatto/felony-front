import { Vector2 } from 'three';
import { CONFIG } from '../../../models/constants';
import type { Vehicle } from '../../../models/vehicle';
import { streetDeckContains, streetOverpassY, underStreetFlyover } from '../../game/street-overpass-support';
import type { SenseCity } from './street-sense';

const probe = new Vector2();
const normal = new Vector2();

export type AirObstruction = 'alcance' | 'esconderijo' | 'viaduto' | 'relevo' | 'edificação';

export function airObstruction(city: SenseCity, position: Vector2, altitude: number, player: Vehicle,
  hidden: boolean): AirObstruction | null {
  if (hidden) return 'esconderijo';
  const dx = position.x - player.pos.x, dz = position.y - player.pos.y;
  const distance = Math.hypot(dx, dz);
  if (distance > CONFIG.HELI_VIEW_RANGE) return 'alcance';
  if (underStreetFlyover(player)) return 'viaduto';
  const start = player.roadY + 1.5;
  const steps = Math.ceil(distance / CONFIG.HELI_OCCLUDE_STEP);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = player.pos.x + dx * t, z = player.pos.y + dz * t;
    const y = start + (altitude - start) * t;
    const ground = city.wheelSurface(x, z).y;
    if (ground >= y) return 'relevo';
    if (streetOverpassY(x, z) >= y && streetDeckContains(x, z, 0)) return 'viaduto';
    if (y - ground <= CONFIG.HELI_OCCLUDE_H && !city.isOnRoad(x, z, 0) &&
        city.collideBuildings(probe.set(x, z), 0.1, normal) !== null) return 'edificação';
  }
  return null;
}
