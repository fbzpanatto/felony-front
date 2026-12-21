import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { trafficLiveryId, VAN_BRAND_PAINTS, vanBrandIndex } from '../../models/vehicle-liveries';
import type { VehicleType } from '../../models/types';
import { CONFIG } from '../../models/constants';
import { lerp } from '../../models/utils';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { VehiclePool } from './vehicle-pool';
import { attachTrailer, trailerCenter } from './trailer';
import { FIXED_COLORS } from '../vehicles/factory/vehicle-mix';
import { repaintRig } from '../vehicles/stylized/kaido/glb';
import { hasSpecialPaint } from '../../models/vehicle-paints';
import { specialTrafficPaint, superbikeTrafficPaint, trafficPaint } from './traffic-paint';

type SpawnVisible = (x: number, z: number) => boolean;

export class TrafficSpawner {
  private scene!: THREE.Scene;

  constructor(
    private readonly vehicleFactory: VehicleFactoryService,
    private readonly pool: VehiclePool,
    private readonly cars: Vehicle[]
  ) {}

  setScene(scene: THREE.Scene): void { this.scene = scene }

  makeCar(x: number, z: number, d: number[], visible: SpawnVisible, angle: number, forced?: VehicleType, livery?: number): Vehicle | null {
    const type = forced ?? this.vehicleFactory.randomTrafficType();
    if (type === 'semi') {
      if (this.cars.length + 2 > CONFIG.MAX_TRAFFIC) return null;
      const rear = trailerCenter(x, z, angle);
      const clear = CONFIG.TRAFFIC_SPAWN_CLEAR ** 2;
      if (visible(rear.x, rear.z) || this.cars.some(c => (c.pos.x - rear.x) ** 2 + (c.pos.y - rear.z) ** 2 < clear)) return null;
    }
    let t: Vehicle;
    const meshLivery = type === 'superbike' || type === 'van' || hasSpecialPaint(type) ? undefined : livery;
    const pooled = this.pool.pop(type, meshLivery);
    const palette = FIXED_COLORS[type];
    const brandPaint = type === 'van' ? VAN_BRAND_PAINTS[livery ?? vanBrandIndex(Math.random())] : undefined;
    const paint = type === 'superbike' ? superbikeTrafficPaint(this.cars, pooled?.color, livery)
      : hasSpecialPaint(type) ? specialTrafficPaint(type, livery)
      : brandPaint ?? (palette && palette.length > 1 ? trafficPaint(palette, this.cars, pooled?.color) : undefined);
    if (pooled) {
      t = pooled;
      t.respawn();
      if (paint !== undefined && paint !== t.color && t.body && repaintRig(t.body, paint)) t.color = paint;
    } else {
      // Cor e acabamento vêm da FÁBRICA, fonte única: paleta realista ponderada + cor de
      // assinatura/marca do tipo (FIXED_COLORS) + variação ESTÁVEL por tipo. Antes o trânsito
      // sorteava de uma lista de 12 cores vivas e deixava a variação aleatória: 1.488 malhas
      // possíveis com só 31 pré-aquecidas — o resto era construído DURANTE o jogo (engasgo).
      const hex = paint ?? this.vehicleFactory.colorFor(type);
      t = new Vehicle('traffic', type, hex, {
        variant: this.vehicleFactory.variantFor(type), liveryId: meshLivery ?? trafficLiveryId(type),
      });
      this.vehicleFactory.createMesh(t, this.scene);
    }
    t.instanceId = undefined;
    t.streetId = undefined;
    t.pos.set(x, z);
    t.dir = d;
    t.angle = angle;
    t.claimKey = '';
    t.turnActive = false;
    t.wantLane = -1;
    t.boxT = 0;
    const roll = Math.random();
    if (type === 'bus' || type === 'truck') {
      t.driver = roll < 0.20 ? 'calm' : 'hurried';
    } else {
      t.driver = roll < 0.55 ? 'calm' : (roll < 0.85 ? 'hurried' : 'nervous');
    }
    const profile = CONFIG.DRIVERS[t.driver];
    const mood = Math.random();
    t.temper = t.driver === 'calm' ? mood * 0.33 : (t.driver === 'hurried' ? 0.33 + mood * 0.33 : 0.66 + mood * 0.34);
    t.reaction = profile.reaction;
    t.patience = lerp(profile.patience[0], profile.patience[1], 1 - mood);
    t.accelCap = Math.min(lerp(profile.accelCap[0], profile.accelCap[1], mood), t.spec.accel);
    t.cruise = Math.min(CONFIG.SPEED_LIMIT * profile.cruiseMult * (0.92 + mood * 0.16), t.spec.maxSpeed * 0.9);
    t.blockedTime = 0;
    t.honkCd = 0;
    t.overtake = 0;
    t.laneCd = 0;
    t.lane = 0;
    t.speed = t.cruise * (0.4 + Math.random() * 0.6);
    t.vel.set(d[0] * t.speed, d[1] * t.speed);
    if (type === 'semi') this.vehicleFactory.createTrailerMesh(attachTrailer(t), this.scene);
    // Place the mesh before the next traffic step to avoid a frame at the origin.
    t.syncMesh(this.vehicleFactory.lampMatTail, this.vehicleFactory.lampMatBrake);
    t.trailer?.syncMesh(this.vehicleFactory.lampMatTail, this.vehicleFactory.lampMatBrake);
    this.cars.push(t);
    if (t.trailer) this.cars.push(t.trailer);
    return t;
  }
}
