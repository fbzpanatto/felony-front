import { suspendDamage, type TrafficDamageFrame } from '../models/paint-scuffs';
import { Injectable } from '@angular/core';
import * as THREE from 'three';
import { GraphicsService } from './graphics.service';
import { VehicleFactoryService } from './vehicle-factory.service';
import { CityService } from './city.service';
import { AudioService } from './audio.service';
import { Vehicle } from '../models/vehicle';
import { CONFIG } from '../models/constants';
import { lerp } from '../models/utils';
import { rushFactor } from '../models/daytime';
import { perfBegin, perfEnd } from '../models/perf-probe';
import { VehiclePool } from './traffic/vehicle-pool';
import { IsoViewTracker } from './traffic/iso-view';
import { TrafficSpawner } from './traffic/spawn';
import { TrafficSensors } from './traffic/sensors';
import { nearestDir, removeCarAt } from './traffic/grid-dir';
import type { TrafficObservation } from './traffic/street/traffic-identity';
import { TrafficDrivingService } from './traffic/street/traffic-driving.service';
import { civilBudget, StreetTraffic } from './traffic/street/street-traffic';
import type { StreetLaneGraph } from './traffic/street/lane-graph';
import { prepareTrafficLod, supportsTrafficLod, TRAFFIC_LOD_FAR_DISTANCE_SQUARED, updateTrafficLod } from './vehicles/traffic-lod';
import { updateTextureLampVisibility } from './vehicles/stylized/kaido/glb-texture-lamps';

export interface TrafficContext {
  readonly entryTarget?: Vehicle | null;
  isActiveVehicle(vehicle: Vehicle): boolean;
  player: Vehicle;
  heat: number;
  time: number;
  hour: number;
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
  public enabled = true;

  constructor(
    private graphics: GraphicsService,
    private vehicleFactory: VehicleFactoryService,
    private city: CityService,
    private audio: AudioService,
    private readonly driving: TrafficDrivingService = new TrafficDrivingService(),
  ) {
    this.spawner = new TrafficSpawner(vehicleFactory, this.pool, this.cars);
  }

  init(scene: THREE.Scene) { this.scene = scene; this.spawner.setScene(scene); }

  reset(keepTrailer: Vehicle | null = null): void {
    this.pool.clear(this.scene);
    for (const c of this.cars) if (c !== keepTrailer) c.dispose(this.scene);
    this.cars.length = 0;
    if (keepTrailer) this.cars.push(keepTrailer);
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
      driving: this.driving,
      seed: this.city.streetWorld?.seed, graph, signals: this.city.streetWorld?.signals, spawner: this.spawner, pool: this.pool, cars: this.cars, sensors: this.sensors,
      graphics: this.graphics, vehicleFactory: this.vehicleFactory, city: this.city, audio: this.audio,
      scene: this.scene, inView: this.inTrafficView,
    });
  }

  initialSpawn(player: Vehicle, hour: number = CONFIG.DAY_START): void {
    if (!this.enabled || !this.street) return;
    this.street.hour = hour;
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
    this.street.hour = ctx.hour;
    const rush = rushFactor(ctx.hour);
    const carBudget = civilBudget(rush, ctx.policeCount);
    const spawnRate = CONFIG.TRAFFIC_SPAWN_RATE * lerp(CONFIG.RUSH_SPAWN_FLOOR, 1, rush);
    const start = perfBegin();
    this.street.update(dt, ctx, carBudget, spawnRate);
    perfEnd('traffic.vehicles', start);
  }

  observations(): TrafficObservation[] {
    return this.cars.flatMap(v => v.streetId && v.alive && !v.isTrailer ? [{
      id: v.streetId, x: v.pos.x, y: v.roadY, z: v.pos.y, angle: v.angle, speed: v.groundSpeed(),
      ...(v.trailer && { trailerAngle: v.trailer.angle }),
    }] : []);
  }

  list() { return this.cars; }

  forecast(car: Vehicle, time: number) { return this.street?.forecast(car, time); }
  isStealable(car: Vehicle) { return !car.isTrailer && (car.stopped || car.speed < 2.5); }

  updateVisualLod(x: number, y: number, z: number, frame?: TrafficDamageFrame): void {
    for (const car of this.cars) {
      if (!car.mesh?.visible) continue;
      const distanceSquared = (x - car.pos.x) ** 2 + (y - car.roadY) ** 2 + (z - car.pos.y) ** 2;
      updateTrafficLod(car, distanceSquared, frame);
      updateTextureLampVisibility(car.body, car.role === 'traffic' && distanceSquared >= TRAFFIC_LOD_FAR_DISTANCE_SQUARED);
    }
  }

  extractCar(car: Vehicle) {
    const i = this.cars.indexOf(car);
    if (i < 0) return;
    this.street?.drop(car, false, true);
    removeCarAt(this.cars, i);
    car.parked = false;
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
    suspendDamage(car);
    car.role = 'traffic';
    if (supportsTrafficLod(car.type)) {
      void prepareTrafficLod(car).catch(error => console.warn('Traffic LOD unavailable', car.type, error));
    }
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
    car.impactRollingSpeed = null;
    car.driveForce = 0;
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
    this.street?.drop(car);
    removeCarAt(this.cars, i);
    this.pool.recycle(car, this.scene);
  }

  returnToPool(car: Vehicle): void {
    this.pool.recycle(car, this.scene);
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
