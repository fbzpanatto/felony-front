import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { CityService } from '../../city.service';
import type { HeatProfile } from '../model';
import { onPlaceRoad, placeBarrier, placeGroundY } from '../../game/place-support';
import { driftRate } from './pursuit-junction';
import { flyoverLevelCut } from '../../game/street-overpass-support';

export type SenseCity = Pick<CityService, 'isOnRoad' | 'collideBuildings' | 'wheelSurface'>;

export interface Watcher {
  readonly car: Vehicle;
  seenAge: number;
}

const LOS_STEP_M = 4;
const LOS_MAX_M = 2000;
const LOS_PROBE_R = 0.1;
const FORGET_S = CONFIG.COP_MEMORY + CONFIG.COP_SEARCH_TIME;

const probe = new THREE.Vector2();
const probeNormal = new THREE.Vector2();

// collideBuildings pushes the probe out of a solid: always hand it the scratch vector, never a car position.
export function losClear(city: SenseCity, ax: number, az: number, bx: number, bz: number): boolean {
  const dx = bx - ax, dz = bz - az;
  const dist = Math.hypot(dx, dz);
  if (dist < 1 || !isFinite(dist)) return true;
  if (dist > LOS_MAX_M) return false;
  const ux = dx / dist, uz = dz / dist;
  const steps = Math.floor(dist / LOS_STEP_M);
  for (let i = 1; i <= steps; i++) {
    const px = ax + ux * i * LOS_STEP_M, pz = az + uz * i * LOS_STEP_M;
    if (city.isOnRoad(px, pz, 0)) continue;
    if (city.collideBuildings(probe.set(px, pz), LOS_PROBE_R, probeNormal) !== null) return false;
  }
  return true;
}

const SIGHT_HEIGHT_M = 1.5;
const TERRAIN_STEP_M = 2;

function terrainClear(car: Vehicle, player: Vehicle): boolean {
  if (!car.onPlaceRoad && !player.onPlaceRoad) return true;
  const dx = player.pos.x - car.pos.x, dz = player.pos.y - car.pos.y;
  const steps = Math.ceil(Math.hypot(dx, dz) / TERRAIN_STEP_M);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const ground = placeGroundY(car.pos.x + dx * t, car.pos.y + dz * t);
    if (ground !== null && ground >= car.roadY + SIGHT_HEIGHT_M + (player.roadY - car.roadY) * t) return false;
  }
  return true;
}

export class StreetSense {
  readonly anchor = new THREE.Vector2();
  readonly observedVelocity = new THREE.Vector2();
  observedY?: number;
  contraflow = false;
  airReport = false;
  turnRate = 0;
  anchorAge: number = Infinity;
  contactTimer = 0;

  constructor(private readonly city: SenseCity) {}

  heatProfile(heat: number): HeatProfile {
    return CONFIG.COP_HEAT[clamp(Math.floor(heat) - 1, 0, CONFIG.COP_HEAT.length - 1)]!;
  }

  reset(): void {
    this.airReport = false;
    this.contraflow = false;
    this.turnRate = 0;
    this.observedVelocity.set(0, 0);
    this.observedY = undefined;
    this.anchorAge = Infinity;
    this.contactTimer = 0;
  }

  report(x: number, z: number): void {
    this.airReport = false;
    this.turnRate = 0;
    this.observedVelocity.set(0, 0);
    this.observedY = undefined;
    this.anchor.set(x, z);
    this.anchorAge = 0;
  }

  sharedPavement(x: number, z: number): boolean {
    if (this.observedY === undefined || !onPlaceRoad(this.anchor.x, this.anchor.y)) return false;
    const dx = x - this.anchor.x, dz = z - this.anchor.y;
    const steps = Math.ceil(Math.hypot(dx, dz));
    if (steps > 10) return false;
    for (let i = 0; i <= steps; i++) {
      const t = i / Math.max(1, steps);
      const px = this.anchor.x + dx * t, pz = this.anchor.y + dz * t;
      const surface = this.city.wheelSurface(px, pz);
      if (surface.grass || Math.abs(surface.y - this.observedY) > 1.5 ||
        placeBarrier(probe.set(px, pz), 1, probeNormal)) return false;
    }
    return true;
  }

  hasContact(): boolean { return this.contactTimer > 0; }
  trailCold(): boolean { return this.anchorAge >= FORGET_S; }
  trailProgress(): number { return clamp(this.anchorAge / FORGET_S, 0, 1); }

  seesPlayer(cops: readonly Watcher[]): boolean {
    for (const w of cops) if (w.seenAge < 0.05) return true;
    return false;
  }

  perceive(dt: number, cops: readonly Watcher[], player: Vehicle, heat: number, onFoot: boolean, hidden: boolean, solo = false): boolean {
    this.anchorAge += dt;
    if (heat <= 0) this.anchor.set(player.pos.x, player.pos.y);
    else if (!solo && !isFinite(this.anchorAge)) this.report(player.pos.x, player.pos.y);
    if (heat <= 0) {
      for (const w of cops) w.seenAge = Infinity;
      this.contactTimer = 0;
      return false;
    }
    const view = CONFIG.COP_VIEW * this.heatProfile(heat).view * (onFoot ? CONFIG.COP_VIEW_ON_FOOT : 1);
    let anySees = false;
    for (const w of cops) {
      if (!flyoverLevelCut(w.car, player) && this.copSees(w.car, player.pos.x, player.pos.y, view, hidden, w.seenAge < 1) &&
          (!solo || terrainClear(w.car, player))) {
        w.seenAge = 0;
        anySees = true;
      } else if (isFinite(w.seenAge)) {
        w.seenAge += dt;
        if (w.seenAge > FORGET_S) w.seenAge = Infinity;
      }
    }
    if (anySees) this.observe(player, dt, onFoot);
    else if (this.contactTimer > 0) this.contactTimer -= dt;
    return anySees;
  }

  observe(player: Vehicle, dt: number, onFoot: boolean): void {
    const continuous = this.anchorAge <= dt * 2;
    const previous = continuous ? this.turnRate : 0;
    const vx = this.observedVelocity.x, vz = this.observedVelocity.y;
    this.report(player.pos.x, player.pos.y);
    this.observedY = player.roadY;
    if (!onFoot && player.driftSpinT <= 0 && (!player.drifting || player.onPlaceRoad)) {
      this.observedVelocity.copy(player.vel);
      if (player.onPlaceRoad && player.speed > 4) {
        const steering = player.speed * Math.tan(player.steer) / player.wheelbase;
        let yaw = steering;
        if (player.drifting) {
          yaw = continuous ? driftRate(player.vel.x, player.vel.y, vx, vz, dt) : 0;
          if (Math.abs(yaw) < 0.1 && previous * steering > 0) yaw = Math.sign(previous) * Math.min(Math.abs(previous), Math.abs(steering));
        }
        this.turnRate = previous + (clamp(yaw, -1.2, 1.2) - previous) * Math.min(1, dt * 9);
      }
    }
    this.contactTimer = CONFIG.COP_CONTACT_TIME;
  }

  bustPressure(cops: readonly Watcher[], x: number, z: number, radius: number): number {
    let n = 0;
    const r2 = radius * radius;
    for (const w of cops) {
      const c = w.car;
      if (!c.alive) continue;
      const dx = c.pos.x - x, dz = c.pos.y - z;
      if (dx * dx + dz * dz >= r2) continue;
      if (losClear(this.city, c.pos.x, c.pos.y, x, z)) n++;
    }
    return n;
  }

  witnessCrime(cops: readonly Watcher[], x: number, z: number, radius: number): boolean {
    const r2 = radius * radius;
    for (const w of cops) {
      const c = w.car;
      const dx = c.pos.x - x, dz = c.pos.y - z;
      if (dx * dx + dz * dz <= r2 && losClear(this.city, c.pos.x, c.pos.y, x, z)) return true;
    }
    return false;
  }

  private copSees(c: Vehicle, x: number, z: number, view: number, hidden: boolean, tracking: boolean): boolean {
    const dx = x - c.pos.x, dz = z - c.pos.y;
    const d2 = dx * dx + dz * dz;
    const pb2 = CONFIG.COP_VIEW_POINTBLANK * CONFIG.COP_VIEW_POINTBLANK;
    if (hidden) return d2 < pb2 && losClear(this.city, c.pos.x, c.pos.y, x, z);
    if (d2 < pb2) return losClear(this.city, c.pos.x, c.pos.y, x, z);
    if (d2 > view * view) return false;
    const ahead = dx * Math.sin(c.angle) + dz * Math.cos(c.angle);
    const facing = ahead / Math.sqrt(d2);
    const sideRange = view * (tracking ? 0.8 : 0.65);
    const range = facing >= CONFIG.COP_VIEW_CONE_COS ? view
      : facing >= -0.35 ? sideRange : CONFIG.COP_VIEW_MIRROR;
    if (d2 > range * range) return false;
    return losClear(this.city, c.pos.x, c.pos.y, x, z);
  }
}
