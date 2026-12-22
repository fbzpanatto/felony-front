import { markWallImpact } from './wall-damage';
import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import type { CityService } from '../city.service';
import { placeRoadCollide, sweepRoad, type RoadBarrier } from './place-support';
import { streetOverpassCollide } from './street-overpass-support';
import { onRampApron, viaductCollide } from './vehicle-support';
import { WallContact } from './wall-contact';

export type WorldHitCity = Pick<CityService, 'collideBuildings' | 'collideSignals' | 'smashProps' | 'isOnRoad' | 'wheelSurface'>;

export const WALL_IMPACT_MIN = 2.0;
export const FATAL_IMPACT = 38;

export function roadImpact(rails: RoadBarrier) {
  const contact = new WallContact();
  const normal = new THREE.Vector2();
  return (car: Vehicle, oldX: number, oldZ: number, oldAngle: number): number => {
    contact.reset(car);
    if (!sweepRoad(car, rails, normal, oldX, oldZ, oldAngle, contact)) return 0;
    return resolveWallImpact(car, contact, CONFIG.FIXED_DT);
  };
}

function resolveWallImpact(v: Vehicle, contact: WallContact, dt: number, damage = true): number {
  const impact = contact.resolve(v, dt);
  if (!damage) return impact;
  if (impact <= WALL_IMPACT_MIN) return impact;
  if (impact > FATAL_IMPACT) {
    v.hp = 0;
    v.alive = false;
  } else {
    v.damage(impact * CONFIG.WALL_DAMAGE);
  }
  if (v.role !== 'player') markWallImpact(v, impact);
  return impact;
}

/** World collision shared by the player and the police: same probes, same constants, same damage. */
export class WorldHit {
  /** Props broken by the last `resolve` call. */
  smashed = 0;
  private readonly wall = new WallContact();
  private readonly viaductContact = { structural: false, wall: this.wall };
  private readonly m = new THREE.Vector2();
  private readonly probe = new THREE.Vector2();

  constructor(private readonly city: WorldHitCity, private readonly useBodyWidth = false) {}

  /** Porto Norte curbs: tires climb the low sidewalk instead of bouncing off the curb line. */
  groundFor(v: Vehicle): (x: number, z: number) => number {
    return (x, z) => v.onViaduct || this.city.isOnRoad(x, z, 0) || onRampApron(x, z) ? 0 : CONFIG.SIDEWALK_H;
  }

  surfaceAt(v: Vehicle, x: number, z: number): ReturnType<CityService['wheelSurface']>['finish'] {
    return v.onViaduct || onRampApron(x, z) ? 'asphalt' : this.city.wheelSurface(x, z).finish;
  }

  /** Curb crossing impact; returns the speed excess over the curb limit (0 when nothing was hit). */
  curb(v: Vehicle): number {
    if (!v.groundAt) return 0;
    const level = v.groundAt(v.pos.x, v.pos.y);
    const crossed = level !== v.curbLevel;
    v.curbLevel = level;
    if (!crossed || v.onViaduct) return 0;
    const excess = v.groundSpeed() - CONFIG.CURB_HIT_SPEED;
    if (excess <= 0) return 0;
    if (v.role === 'traffic') v.damage(excess * CONFIG.CURB_DAMAGE);
    return excess;
  }

  /** Smashes props, resolves the wall hit and applies damage; returns the impact speed (0 without contact). */
  resolve(v: Vehicle, dt: number, oldX = v.pos.x, oldZ = v.pos.y, oldAngle = v.angle): number {
    // T04: on the viaduct only the deck parapets collide; on the ground the curb of the street below does not apply.
    this.smashed = v.onViaduct ? 0 : this.smashProps(v);
    this.wall.reset(v);
    const hitViaduct = viaductCollide(v, this.m, this.viaductContact) !== null || streetOverpassCollide(v, this.m, this.viaductContact) !== null
      || placeRoadCollide(v, this.m, this.viaductContact, oldX, oldZ, oldAngle) !== null;
    const hitWall = !v.onViaduct && this.offRoadHit(v);
    if (!hitWall && !hitViaduct) return 0;

    const exempt = v.role === 'police' && hitViaduct && !hitWall && !this.viaductContact.structural;
    return resolveWallImpact(v, this.wall, dt, !exempt);
  }

  private offRoadHit(v: Vehicle): boolean {
    const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
    const radius = this.useBodyWidth ? v.spec.wid / 2 : v.radius;
    const reach = Math.max(0, v.halfLen - radius);
    let hit = false;
    for (let k = -1; k <= 1; k++) {
      const px = v.pos.x + fx * reach * k, pz = v.pos.y + fz * reach * k;
      this.probe.set(px, pz);
      for (let pass = 0; pass < 4; pass++) {
        const x = this.probe.x, z = this.probe.y;
        if (this.city.collideBuildings(this.probe, radius, this.m)) {
          this.wall.add(this.m, reach * k);
          hit = true;
        }
        if (this.city.collideSignals(this.probe, v.radius, this.m)) {
          this.wall.add(this.m, reach * k);
          hit = true;
        }
        if (Math.abs(this.probe.x - x) + Math.abs(this.probe.y - z) < 1e-7) break;
      }
      v.pos.x += this.probe.x - px;
      v.pos.y += this.probe.y - pz;
    }
    return hit;
  }

  /** Posts and traffic lights give way above the minimum speed: the car keeps going and only loses some momentum. */
  private smashProps(v: Vehicle): number {
    const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
    const reach = Math.max(0, v.halfLen - v.radius);
    let smashed = 0;
    for (let k = -1; k <= 1; k++) {
      this.probe.set(v.pos.x + fx * reach * k, v.pos.y + fz * reach * k);
      smashed += this.city.smashProps(this.probe, v.radius, v.vel);
    }
    if (smashed === 0) return 0;
    v.speed *= CONFIG.PROP_BREAK_SLOWDOWN;
    v.vel.multiplyScalar(CONFIG.PROP_BREAK_SLOWDOWN);
    return smashed;
  }
}
