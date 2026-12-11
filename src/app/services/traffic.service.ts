import { Injectable } from '@angular/core';
import * as THREE from 'three';
import { GraphicsService } from './graphics.service';
import { VehicleFactoryService } from './vehicle-factory.service';
import { CityService } from './city.service';
import { AudioService } from './audio.service';
import { Vehicle } from '../models/vehicle';
import { CONFIG } from '../models/constants';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../models/world-descriptor';
import { lerp } from '../models/utils';
import { rushFactor } from '../models/daytime';
import { perfBegin, perfEnd } from '../models/perf-probe';
import { VehiclePool } from './traffic/vehicle-pool';
import { IsoViewTracker } from './traffic/iso-view';
import { TrafficSpawner } from './traffic/spawn';
import { TrafficSensors } from './traffic/sensors';
import { nearestDir, removeCarAt } from './traffic/grid-dir';
import { StreetTraffic } from './traffic/street/street-traffic';
import type { StreetLaneGraph, StreetTileLanes } from './traffic/street/lane-graph';
import { LaneAtlas } from './traffic/street/lane-atlas';
import {
  makeTrafficSlots, sampleTrafficSlot, STREET_TRAFFIC_LIMIT, STREET_TRAFFIC_RADIUS,
  type StreetVehicle, type TrafficSlot,
} from './traffic/street/traffic-timeline';
import { TRAFFIC_LOD_FAR_DISTANCE_SQUARED, updateTrafficLod } from './vehicles/traffic-lod';
import { updateTextureLampVisibility } from './vehicles/stylized/kaido/glb-texture-lamps';

export interface TrafficContext {
  player: Vehicle;
  heat: number;
  time: number;
  hour: number;
  onFoot: boolean;
  policeCount: number;
  forEachVehicle: (x: number, y: number, cb: (v: Vehicle) => void, radius?: number) => void;
  forEachVehicleInto: (x: number, y: number, out: Vehicle[], radius?: number) => void;
}

@Injectable({
  providedIn: 'root'
})
export class TrafficService {
  private readonly sensors = new TrafficSensors();
  private readonly cars: Vehicle[] = [];
  private readonly pool = new VehiclePool();
  private readonly spawner: TrafficSpawner;
  private scene!: THREE.Scene;
  private readonly isoView = new IsoViewTracker();
  private readonly inTrafficView = (x: number, z: number): boolean => this.graphics.inView(x, z, 12);
  private street: StreetTraffic | null = null;
  private streetClockStart: number | null = null;
  private readonly streetCars = new Map<string, { vehicle: Vehicle; slot: TrafficSlot }>();
  private readonly trafficSlots = new WeakMap<StreetTileLanes, TrafficSlot[]>();
  public enabled = true;

  constructor(
    private graphics: GraphicsService,
    private vehicleFactory: VehicleFactoryService,
    private city: CityService,
    private audio: AudioService,
  ) {
    this.spawner = new TrafficSpawner(vehicleFactory, this.pool, this.cars);
  }

  init(scene: THREE.Scene) { this.scene = scene; this.spawner.setScene(scene); }

  reset(): void {
    this.streetClockStart = null;
    this.streetCars.clear();
    this.pool.clear(this.scene);
    for (const c of this.cars) c.dispose(this.scene);
    this.cars.length = 0;
    const lanes = this.city.streetWorld?.lanes;
    if (!lanes) {
      this.street = null;
      return;
    }
    if (this.street?.graph === lanes) this.street.reset();
    else this.street = this.createStreet(lanes);
  }

  private createStreet(graph: StreetLaneGraph): StreetTraffic {
    return new StreetTraffic({
      graph, signals: this.city.streetWorld?.signals, spawner: this.spawner, pool: this.pool, cars: this.cars, sensors: this.sensors,
      graphics: this.graphics, vehicleFactory: this.vehicleFactory, city: this.city, audio: this.audio,
      scene: this.scene, inView: this.inTrafficView,
    });
  }

  initialSpawn(player: Vehicle): void {
    if (!this.enabled || !this.street || this.streetClockStart !== null) return;
    if (this.graphics.spawnCamera) {
      this.street.initialSpawn(player, this.inTrafficView);
      return;
    }
    this.isoView.setYaw(this.graphics.isoYaw);
    this.isoView.focus(player);
    this.street.initialSpawn(player, (x, z) => this.isoView.contains(x, z, 12));
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (on) return;
    for (const car of [...this.cars]) this.remove(car);
    this.street?.reset();
  }

  update(dt: number, ctx: TrafficContext): void {
    if (!this.street || !this.enabled) return;
    if (this.streetClockStart !== null) {
      const seconds = (performance.now() - this.streetClockStart) / 1000;
      for (const [id, { vehicle, slot }] of this.streetCars) {
        const pose = sampleTrafficSlot(slot, id, seconds);
        if (pose) this.placeStreetCar(vehicle, pose, dt);
        else this.remove(vehicle);
      }
      return;
    }
    const rush = rushFactor(ctx.hour);
    const policeSlots = Math.max(CONFIG.COP_PATROL_UNITS, ctx.policeCount);
    const carBudget = Math.max(0, Math.round(lerp(CONFIG.MIN_TRAFFIC, CONFIG.MAX_TRAFFIC, rush)) - policeSlots);
    const spawnRate = CONFIG.TRAFFIC_SPAWN_RATE * lerp(CONFIG.RUSH_SPAWN_FLOOR, 1, rush);
    const start = perfBegin();
    this.street.update(dt, ctx, carBudget, spawnRate);
    perfEnd('traffic.vehicles', start);
  }

  beginLocalStreetTraffic(clockStart: number): void {
    this.reset();
    this.streetClockStart = clockStart;
  }

  updateLocalStreetCars(x: number, z: number, seconds: number, taken: ReadonlySet<string>): void {
    const world = this.city.streetWorld;
    if (!world || !(world.lanes instanceof LaneAtlas)) return;
    const cars: { car: StreetVehicle; slot: TrafficSlot; distance: number }[] = [];
    const radius = STREET_TRAFFIC_RADIUS;
    for (const { i, j, lanes } of world.lanes.slabs) {
      if (!lanes || Math.abs(i - x / TILE_WIDTH_M) > 0.5 + radius / TILE_WIDTH_M
          || Math.abs(j - z / TILE_DEPTH_M) > 0.5 + radius / TILE_DEPTH_M) continue;
      let slots = this.trafficSlots.get(lanes);
      if (!slots) {
        slots = makeTrafficSlots(world.seed, i, j, lanes, world.spawn);
        this.trafficSlots.set(lanes, slots);
      }
      for (const [index, slot] of slots.entries()) {
        const id = `${i}:${j}:${index}`;
        if (taken.has(id)) continue;
        const car = sampleTrafficSlot(slot, id, seconds);
        if (!car) continue;
        const distance = Math.hypot(car.x - x, car.z - z);
        if (distance <= radius) cars.push({ car, slot, distance });
      }
    }
    cars.sort((a, b) => a.distance - b.distance);
    this.updateStreetCars(cars.slice(0, STREET_TRAFFIC_LIMIT));
  }

  private updateStreetCars(snapshot: readonly { car: StreetVehicle; slot: TrafficSlot }[]): void {
    if (this.streetClockStart === null || !this.enabled) return;
    const ids = new Set(snapshot.map(({ car }) => car.id));
    for (const [id, { vehicle }] of this.streetCars) {
      if (!ids.has(id)) this.remove(vehicle);
    }
    for (const { car: pose, slot } of snapshot) {
      if (this.streetCars.has(pose.id)) continue;
      const car = new Vehicle('traffic', pose.type, this.vehicleFactory.colorFor(pose.type), {
        variant: this.vehicleFactory.variantFor(pose.type),
        liveryId: pose.livery,
      });
      car.streetId = pose.id;
      this.vehicleFactory.createMesh(car, this.scene);
      this.placeStreetCar(car, pose);
      this.cars.push(car);
      this.streetCars.set(pose.id, { vehicle: car, slot });
    }
  }

  private placeStreetCar(car: Vehicle, pose: StreetVehicle, dt?: number): void {
    car.pos.set(pose.x, pose.z);
    car.roadY = pose.y;
    car.angle = pose.angle;
    car.speed = pose.speed;
    car.stopped = pose.speed === 0;
    car.vel.set(Math.sin(pose.angle) * pose.speed, Math.cos(pose.angle) * pose.speed);
    car.syncMesh(this.vehicleFactory.lampMatTail, this.vehicleFactory.lampMatBrake, dt);
  }

  list() { return this.cars; }
  isStealable(car: Vehicle) { return !car.isTrailer && (car.stopped || car.speed < 2.5); }

  updateVisualLod(x: number, y: number, z: number): void {
    for (const car of this.cars) {
      if (!car.mesh?.visible) continue;
      const distanceSquared = (x - car.pos.x) ** 2 + (y - car.roadY) ** 2 + (z - car.pos.y) ** 2;
      updateTrafficLod(car, distanceSquared);
      updateTextureLampVisibility(car.body, car.role === 'traffic' && distanceSquared >= TRAFFIC_LOD_FAR_DISTANCE_SQUARED);
    }
  }

  extractCar(car: Vehicle) {
    const i = this.cars.indexOf(car);
    if (i < 0) return;
    if (car.streetId) this.streetCars.delete(car.streetId);
    this.street?.drop(car);
    removeCarAt(this.cars, i);
    updateTrafficLod(car, 0);
    if (car.trailer) updateTrafficLod(car.trailer, 0);
    updateTextureLampVisibility(car.body, false);
  }

  absorbPlayerCar(car: Vehicle) {
    if (car.isStored) return;
    if (car.temporaryPolice) {
      car.alive = false;
      car.fireTimer = -1;
      car.dispose(this.scene);
      return;
    }
    car.drifting = false;
    car.push.set(0, 0);
    car.speed = 0;
    car.vel.set(0, 0);
    car.dir = nearestDir(Math.sin(car.angle), Math.cos(car.angle));
    car.limiter = false;
    car.role = 'traffic';
    car.cruise = 12;
    car.temper = 0.5;
    car.patience = 8;
    car.accelCap = 3;
    car.blockedTime = 0;
    car.honkCd = 0;
    car.overtake = 0;
    car.stopped = false;
    car.escapeT = 0;
    car.panic = 0;
    car.spinRate = 0;
    car.shakenT = 0;
    if (car.mesh) car.mesh.visible = true;
    // Two seconds of grace so the car does not pull away on the next frame.
    car.escapeCd = 2.0;
    car.turnActive = false;
    car.maneuverMode = 'none';
    car.stopT = 0;
    car.stallT = 0;
    car.jamT = 0;
    car.sirenLatched = false;
    car.sirenIgnore = false;
    this.cars.push(car);
  }

  remove(car: Vehicle) {
    const i = this.cars.indexOf(car);
    if (i < 0) return;
    if (car.streetId) this.streetCars.delete(car.streetId);
    this.street?.drop(car);
    removeCarAt(this.cars, i);
    if (car.streetId) car.dispose(this.scene);
    else this.pool.recycle(car, this.scene);
  }

  returnToPool(car: Vehicle): void {
    if (car.streetId) car.dispose(this.scene);
    else this.pool.recycle(car, this.scene);
  }

  panicNear(x: number, z: number, radius: number) {
    const r2 = radius * radius;
    for (const c of this.cars) {
      if (c.panic > 0) continue;
      const dx = c.pos.x - x, dz = c.pos.y - z;
      if (dx * dx + dz * dz < r2) c.panic = 3.0 + Math.random() * 3.0;
    }
  }
}
