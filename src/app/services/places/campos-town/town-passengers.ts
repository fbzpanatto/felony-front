import type { Group, Scene } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { CAMPOS_TOP as TOP } from '../../../models/world-descriptor';
import { BUS_STOPS } from './bus-line';
import { PassengerBatch, loadPassengers } from './passenger-batch';
import { civilians } from '../../game/anime-player/cast';
import type { TownWorld } from './town-world';

export interface Queue {
  x: number; z: number; yaw: number; stop: number; first: number;
  people: { x: number; y: number; z: number }[];
}

export interface Boarding {
  readonly boardingStop: number;
  readonly boardingSeconds: number;
  readonly lastServed: number;
  readonly door?: readonly [forward: number, side: number];
  readonly riders?: number;
  readonly queue?: Queue | null;
  readonly taken?: Queue | null;
}

export class TownPassengers {
  private readonly queues = new Set<Queue>();
  private batch?: PassengerBatch;
  private loading = false;
  private elapsed = 0;
  private refresh = 0;
  private served = -1;

  constructor(private readonly world: TownWorld, private readonly scene: Scene, batch?: PassengerBatch) {
    this.batch = batch;
  }

  shelter(root: Group, x: number, z: number, yaw: number, floor: (x: number, z: number) => number): void {
    const stop = BUS_STOPS.findIndex(s => Math.hypot(s.shelterX - TOP.x - x, s.shelterZ - TOP.z - z) < .1);
    const first = Math.abs(Math.round(x * 7 + z * 11)) % civilians.length;
    const queue: Queue = { x: x + TOP.x, z: z + TOP.z, yaw, first, stop, people: [] };
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const advance = stop < 0 ? 1.32 : this.world.pack.clearance(x, z, 24) - 1.38;
    for (const u of [-1.15, 0, 1.12]) {
      const a = x + u*c + advance*s, b = z - u*s + advance*c;
      const level = stop < 0 ? floor(a,b) : this.world.grade.at(a,b) + .13;
      queue.people.push({ x: a + TOP.x, y: level + TOP.y, z: b + TOP.z });
    }
    this.queues.add(queue);
    root.addEventListener('removed', () => this.queues.delete(queue));
  }

  near(x: number, z: number, radius: number): Queue | null {
    let best: Queue | null = null;
    for (const q of this.queues) {
      const d = Math.hypot(q.people[1].x - x, q.people[1].z - z);
      if (d < radius) { best = q; radius = d; }
    }
    return best;
  }

  hide(): void {
    if (this.batch) this.batch.mesh.visible = false;
  }

  update(dt: number, x: number, z: number, bus: Vehicle | null, service: Boarding): void {
    this.elapsed += dt;
    this.refresh -= dt;
    if (this.refresh > 0 && service.boardingStop < 0 && !service.queue && this.served === service.lastServed) return;
    this.refresh = service.boardingStop < 0 ? .08 : 0;
    this.served = service.lastServed;
    let closest: Queue | undefined;
    let limit = 65 * 65;
    for (const q of this.queues) {
      if ((q.stop >= 0 && q.stop === this.served) || q === service.taken) continue;
      if ((q.stop >= 0 && q.stop === service.boardingStop) || q === service.queue) { closest = q; break; }
      const d = (x-q.x)**2 + (z-q.z)**2;
      if (d < limit) { closest = q; limit = d; }
    }
    if (!closest) return this.hide();
    if (!this.batch) {
      if (!this.loading) {
        this.loading = true;
        void loadPassengers().then(asset => {
          this.batch = new PassengerBatch(asset);
        }).catch(error => {
          console.warn('Passenger GLB unavailable', error);
          this.refresh = 10;
        }).finally(() => this.loading = false);
      }
      return;
    }
    const q = closest, batch = this.batch;
    if (!batch.mesh.parent) this.scene.add(batch.mesh);
    const boarding = bus && ((q.stop >= 0 && q.stop === service.boardingStop) || q === service.queue);
    const [forward, side] = service.door ?? [4.55, 1.47];
    const doorX = boarding ? bus.pos.x + forward*Math.sin(bus.angle) - side*Math.cos(bus.angle) : 0;
    const doorZ = boarding ? bus.pos.y + forward*Math.cos(bus.angle) + side*Math.sin(bus.angle) : 0;

    const roadY = bus?.roadY ?? 0;
    batch.begin(q.people[1].x, q.people[1].y, q.people[1].z);
    if (boarding && service.lastServed >= 0) {
      const s = Math.sin(bus.angle), c = Math.cos(bus.angle);
      const rearX = doorX - 7.1*s, rearZ = doorZ - 7.1*c;
      for (let i = 0; i < q.people.length; i++) {
        const t = service.boardingSeconds - i*.38;
        if (t <= 0 || t >= 2.65) continue;
        const f = t / 2.65, side = Math.min(1, t / 1.1) * 2.2, along = f * (4.7 - i*.6);
        batch.add((q.first + i + 1) % civilians.length, rearX - c*side - s*along, roadY + f*(q.people[i].y-roadY),
          rearZ + s*side - c*along, bus.angle - (t < 1.1 ? 2.28 : Math.PI), this.elapsed, Math.hypot(side,along));
      }
    }
    for (let i = 0; i < q.people.length; i++) {
      const p = q.people[i], id = (q.first + i * 5) % civilians.length;
      const t = boarding && i < (service.riders ?? q.people.length) ? service.boardingSeconds - i * .34 : 0;
      if (t <= 0) {
        batch.add(id,p.x,p.y,p.z,q.yaw + (i-1)*.29,this.elapsed);
        continue;
      }
      const duration = 2.16 + i * .05;
      const step = t - duration;
      if (step > .52) continue;
      const dx = doorX-p.x, dz = doorZ-p.z;
      const fraction = Math.min(1, t / duration);
      const y = p.y + (roadY - p.y)*fraction;
      batch.add(id,p.x + dx*fraction,y,p.z + dz*fraction,Math.atan2(dx,dz),
        this.elapsed, Math.hypot(dx,dz)*fraction, step);
    }
    batch.finish();
  }
}
