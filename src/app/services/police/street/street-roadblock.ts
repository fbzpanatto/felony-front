import { CONFIG } from '../../../models/constants';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import { streetDeckY } from '../../game/vehicle-support';
import { nearestOnPaths, type PathHit, type StreetLaneGraph } from '../../traffic/street/lane-graph';
import type { PoliceContext } from '../model';
import { blockAhead } from './pursuit-road';
import { PANEL, RoadblockView } from './roadblock-view';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetWallSight } from './street-wall-sight';

const LIFE = 14;
const MIN_SPEED = 12;
const STRIP_HALF_DEPTH = 0.325;
const OFFSETS = [0, 18, 36] as const;

export function blockDistance(speed: number): number {
  return clamp(24 + speed * 2.8, 62, 185);
}

export class StreetRoadblock {
  private readonly hit: PathHit = { path: 0, seg: 0, s: 0, dist: 0 };
  private readonly nearby: Vehicle[] = [];
  private view?: RoadblockView;
  private fx = 0;
  private fz = 1;
  private life = 0;
  private cooldown = 3;
  private nextStrip = true;
  private lastCar?: Vehicle;
  private lastX = 0;
  private lastZ = 0;
  private lastAngle = 0;
  private stripTime = -1;
  close = false;

  constructor(private readonly deps: StreetPoliceDeps, private readonly walls: StreetWallSight) {}

  reset(): void {
    this.remove();
    this.cooldown = 3;
    this.nextStrip = true;
  }

  private remove(): void {
    this.view?.root.removeFromParent();
    this.life = 0;
    this.lastCar = undefined;
    this.close = false;
  }

  update(dt: number, ctx: PoliceContext, graph: StreetLaneGraph, observed: boolean, busy: boolean): void {
    const player = ctx.player;
    if (ctx.heat < CONFIG.ROADBLOCK_HEAT || ctx.onFoot || !player.alive) {
      if (this.life || this.cooldown < 3) this.reset();
      return;
    }
    this.cooldown -= dt;
    if (this.life > 0 && this.view) {
      this.life -= dt;
      const pos = this.view.root.position;
      const dx = pos.x - player.pos.x, dz = pos.z - player.pos.y;
      const along = dx * this.fx + dz * this.fz;
      if (this.life <= 0 || along < -14 || dx * dx + dz * dz > 270 ** 2) return this.remove();
      this.view.flash(ctx.time);
      this.close = dx * dx + dz * dz < Math.max(35, player.speed * 1.6) ** 2 && Math.abs(pos.y - player.roadY) < 5;
      if (this.view.strip.visible) {
        this.wheelHits(player, dt, this.view);
      } else {
        this.panelHits(player, this.view);
        this.nearby.length = 0;
        ctx.forEachVehicleInto?.(pos.x, pos.z, this.nearby, 14);
        for (const car of this.nearby) {
          if (car !== player && car.alive && !car.isTrailer) this.panelHits(car, this.view);
        }
        if (!this.view.panels.some(panel => panel.visible)) this.remove();
      }
      return;
    }
    if (this.cooldown > 0 || !observed || busy || ctx.hidden || player.onViaduct || player.speed < MIN_SPEED ||
      player.drifting || player.driftSpinT > 0 || player.flatTires || !ctx.forEachVehicleInto) return;
    this.cooldown = 0.6;
    for (const extra of OFFSETS) {
      if (this.place(ctx, graph, blockDistance(player.speed) + extra)) return;
    }
  }

  private place(ctx: PoliceContext, graph: StreetLaneGraph, distance: number): boolean {
    const car = ctx.player;
    const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
    const tx = car.pos.x + fx * distance, tz = car.pos.y + fz * distance;
    const found = car.onPlaceRoad ? blockAhead(graph, car, distance, this.hit)
      : nearestOnPaths(graph, tx, tz, true, 5, 0, 0, this.hit);
    if (!found) return false;
    const lane = graph.paths[this.hit.path]!, k = this.hit.seg;
    if (lane.level || lane.ring || this.hit.s < 10 || this.hit.s > lane.length - 10) return false;
    const dot = fx * lane.fx[k]! + fz * lane.fz[k]!;
    if (Math.abs(dot) < 0.97) return false;
    const u = (this.hit.s - lane.cum[k]!) / (lane.cum[k + 1]! - lane.cum[k]! || 1);
    const x = lane.xs[k]! + u * (lane.xs[k + 1]! - lane.xs[k]!);
    const z = lane.zs[k]! + u * (lane.zs[k + 1]! - lane.zs[k]!);
    const y = streetDeckY(x, z);
    if (Math.abs(y - lane.ys[k]! - u * (lane.ys[k + 1]! - lane.ys[k]!)) > 1 ||
      !this.deps.hidden(x, z, PANEL + 2, y)) return false;
    this.fx = Math.sign(dot) * lane.fx[k]!;
    this.fz = Math.sign(dot) * lane.fz[k]!;
    if (!this.clearApproach(car, x, y, z, distance)) return false;
    const width = Math.max(2.9, car.spec.wid + 0.9);
    if (!this.openLane(car, x, z, 0, PANEL * 2 - 0.2) ||
      !(this.openLane(car, x, z, PANEL + width / 2, width) ||
        this.openLane(car, x, z, -PANEL - width / 2, width))) return false;
    this.nearby.length = 0;
    ctx.forEachVehicleInto!(x, z, this.nearby, 12);
    if (this.nearby.some(v => v.alive && Math.abs(v.roadY - y) < 3 &&
      Math.hypot(v.pos.x - x, v.pos.y - z) < v.halfLen + 6)) return false;
    const wave = this.deps.esc();
    const spikes = ctx.heat >= wave.spikeHeat && this.nextStrip;
    this.nextStrip = !spikes;
    const view = this.view ??= new RoadblockView();
    view.root.position.set(x, y + 0.03, z);
    const grade = (streetDeckY(x + this.fx, z + this.fz) - streetDeckY(x - this.fx, z - this.fz)) / 2;
    view.root.rotation.set(-Math.atan(grade), Math.atan2(this.fx, this.fz), 0, 'YXZ');
    view.strip.visible = spikes;
    for (const panel of view.panels) panel.visible = !spikes;
    this.deps.scene.add(view.root);
    this.stripTime = -1;
    this.cooldown = CONFIG.ROADBLOCK_COOLDOWN * wave.hazardCdMult;
    this.life = LIFE;
    return true;
  }

  private clearApproach(car: Vehicle, x: number, y: number, z: number, distance: number): boolean {
    const count = Math.ceil(distance / 4);
    for (let i = 1; i < count; i++) {
      const t = i / count;
      const px = car.pos.x + (x - car.pos.x) * t, pz = car.pos.y + (z - car.pos.y) * t;
      if (!this.deps.city.isOnRoad(px, pz, 0) || this.walls.blocked(car, px, pz, 0.6, true) ||
        streetDeckY(px, pz) > car.roadY + (y - car.roadY) * t + 0.85) return false;
    }
    return true;
  }

  private openLane(car: Vehicle, x: number, z: number, offset: number, width: number): boolean {
    for (let d = -8; d <= 8; d += 2) {
      const px = x + d * this.fx + offset * this.fz, pz = z + d * this.fz - offset * this.fx;
      if (this.walls.blocked(car, px, pz, width / 2, true)) return false;
      for (let i = -1; i <= 1; i++) {
        if (!this.deps.city.isOnRoad(px + i * width / 2 * this.fz, pz - i * width / 2 * this.fx, 0)) return false;
      }
    }
    return true;
  }

  private panelHits(car: Vehicle, view: RoadblockView): void {
    const pos = view.root.position;
    if (Math.abs(car.roadY - pos.y) > 1.5) return;
    const dx = car.pos.x - pos.x, dz = car.pos.y - pos.z;
    const lateral = dx * this.fz - dz * this.fx, along = dx * this.fx + dz * this.fz;
    if (Math.abs(along) > car.halfLen + 1 || Math.abs(lateral) > car.halfLen + PANEL + 1) return;
    const angle = car.angle - view.root.rotation.y;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let broken = false;
    for (const panel of view.panels) {
      if (!panel.visible) continue;
      const side = lateral - panel.position.x;
      if (Math.abs(along) > car.halfLen * Math.abs(cos) + car.spec.wid / 2 * Math.abs(sin) + 0.15 ||
        Math.abs(side) > car.spec.wid / 2 * Math.abs(cos) + car.halfLen * Math.abs(sin) + PANEL / 2 ||
        Math.abs(side * cos - along * sin) > car.spec.wid / 2 + PANEL / 2 * Math.abs(cos) + 0.15 ||
        Math.abs(side * sin + along * cos) > car.halfLen + PANEL / 2 * Math.abs(sin) + 0.15) continue;
      panel.visible = false;
      this.deps.graphics.sparks(pos.x + panel.position.x * this.fz, pos.z - panel.position.x * this.fx, 0xff9138, 9);
      broken = true;
    }
    if (!broken) return;
    this.deps.graphics.debris?.(pos.x, pos.z, 6);
    car.speed *= 0.8;
    car.vel.multiplyScalar(0.8);
  }

  private wheelHits(car: Vehicle, dt: number, view: RoadblockView): void {
    const pos = view.root.position;
    if (this.stripTime >= 0 && (this.stripTime += dt) > 0.8) return this.remove();
    const dx = car.pos.x - pos.x, dz = car.pos.y - pos.z;
    if (Math.abs(car.roadY - pos.y) > 1.5 || dx * dx + dz * dz > (car.halfLen + 6) ** 2) {
      this.lastCar = undefined;
      return;
    }
    const angle = car.angle - view.root.rotation.y;
    const x = dx * this.fz - dz * this.fx, z = dx * this.fx + dz * this.fz;
    const last = this.lastCar === car;
    const wheels = car.wheelContacts;
    const bike = car.spec.cls === 'bike';
    let hit = false;
    for (let i = 0; i < (wheels.length || (bike ? 2 : 4)); i++) {
      const wx = wheels[i]?.x ?? (bike ? 0 : (i % 2 ? 1 : -1) * car.spec.wid * 0.4);
      const wz = wheels[i]?.z ?? (i < (bike ? 1 : 2) ? 1 : -1) * car.wheelbase / 2;
      const endZ = z + wz * Math.cos(angle) - wx * Math.sin(angle);
      const startZ = last ? this.lastZ + wz * Math.cos(this.lastAngle) - wx * Math.sin(this.lastAngle) : endZ;
      if (Math.min(startZ, endZ) > STRIP_HALF_DEPTH || Math.max(startZ, endZ) < -STRIP_HALF_DEPTH) continue;
      const endX = x + wx * Math.cos(angle) + wz * Math.sin(angle);
      const startX = last ? this.lastX + wx * Math.cos(this.lastAngle) + wz * Math.sin(this.lastAngle) : endX;
      const t = startZ === endZ ? 1 : clamp(startZ / (startZ - endZ), 0, 1);
      if (Math.abs(startX + t * (endX - startX)) <= PANEL && car.punctureWheel(i, wx)) hit = true;
    }
    if (hit) {
      this.stripTime = 0;
      this.deps.graphics.sparks(car.pos.x, car.pos.y, 0xffb33d, 8);
    }
    this.lastCar = car;
    this.lastX = x;
    this.lastZ = z;
    this.lastAngle = angle;
  }
}
