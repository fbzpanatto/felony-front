import type * as THREE from 'three';
import type { Subscription } from 'rxjs';
import { CONFIG, VEHICLE_SPECS } from '../../../models/constants';
import type { VehicleType } from '../../../models/types';
import type { Vehicle } from '../../../models/vehicle';
import { createGhostCar, type GhostCar } from '../ghost-car';
import type { CircuitRoute } from './circuit-track';
import { gridBox, type LapTimer } from './lap-timer';
import { RaceOrder, type Standing } from './race-order';
import type { RaceRoom, RaceView, RacerView } from './race-room.service';
import { RivalMotion } from './rival-motion';

const TICK_MS = CONFIG.FIXED_DT * 1000;
/** One pose every 4 ticks: 15 a second. */
const POSE_TICKS = 4;

/** One colour for each grid slot: the ghost, its name and its line on the board. */
export const RACE_COLORS = ['#63dcff', '#ffda72', '#ff6b7d', '#c3ff43', '#c79bff', '#ff9a4a', '#5df0b4', '#f4f5f7'] as const;

class Rival {
  readonly motion: RivalMotion;
  private readonly halfLen: number;
  private car?: GhostCar;
  private gone = false;

  constructor(private readonly racer: RacerView, private readonly route: CircuitRoute, scene: THREE.Scene) {
    this.halfLen = VEHICLE_SPECS[racer.carId as VehicleType].len / 2;
    this.motion = new RivalMotion(gridBox(route, racer.slot, this.halfLen));
    const label = RACE_COLORS[racer.slot], color = parseInt(label.slice(1), 16);
    void createGhostCar(racer.carId, racer.name, { color, emissive: (color >> 2) & 0x3f3f3f, label, opacity: .5 }).then(car => {
      if (this.gone) return car.dispose();
      this.car = car;
      scene.add(car.root);
    });
  }

  draw(clock: number, dt: number, player: Vehicle, camera: THREE.Camera, out: boolean): void {
    const { motion, halfLen, car } = this;
    const live = motion.step(clock, dt) && !out;
    if (!car) return;
    car.root.visible = live;
    if (!live) return;
    const { x, z, angle, steer } = motion, sin = halfLen * Math.sin(angle), cos = halfLen * Math.cos(angle);
    const front = this.route.surfaceSample(x + sin, z + cos).height, rear = this.route.surfaceSample(x - sin, z - cos).height;
    car.place({ x, z, y: (front + rear) / 2, angle, steer, grade: Math.atan2(front - rear, 2 * halfLen) }, player.pos, camera);
  }

  dispose(): void {
    this.gone = true;
    this.car?.dispose();
  }
}

/** The shared side of an online race: its clock, the rivals on track and the live order. */
export class CircuitRace {
  readonly id: number;
  private readonly green: number;
  private readonly order: RaceOrder;
  private readonly rivals = new Map<number, Rival>();
  private readonly poses: Subscription;

  constructor(private readonly online: RaceRoom, race: RaceView, readonly me: RacerView, route: CircuitRoute, scene: THREE.Scene) {
    this.id = race.greenAt;
    this.green = online.green(race);
    this.order = new RaceOrder(route.pack.track.length);
    for (const racer of race.racers) if (racer.seat !== me.seat) this.rivals.set(racer.seat, new Rival(racer, route, scene));
    this.poses = online.poses.subscribe(({ seat, pose }) => {
      const rival = this.rivals.get(seat);
      if (!rival) return;
      rival.motion.receive(pose);
      this.order.progress(seat, pose.distance, pose.clock);
    });
  }

  /** Milliseconds since the green light, negative before it. */
  get clock(): number { return performance.now() - this.green; }

  /** Ticks the car owes to the race clock: hidden windows and slow frames catch up instead of pausing. */
  behind(ticks: number): number { return Math.floor(this.clock / TICK_MS) - ticks; }

  /** Counts the driven metres and, unless they are old news, shows the car to the others. */
  report({ pos, vel, angle, steer }: Vehicle, ticks: number, { distance }: LapTimer, live: boolean): void {
    const clock = ticks * TICK_MS;
    this.order.progress(this.me.seat, distance, clock);
    if (!live || ticks % POSE_TICKS) return;
    this.online.pose({ clock, distance, x: pos.x, z: pos.y, vx: vel.x, vz: vel.y, angle, steer });
  }

  draw(dt: number, player: Vehicle, camera: THREE.Camera): void {
    const { clock, view } = this;
    for (const [seat, rival] of this.rivals) rival.draw(clock, dt, player, camera, !!view?.racers.some(racer => racer.seat === seat && racer.out));
  }

  /** The race as the server last told it, while it is still this one. */
  get view(): RaceView | undefined {
    const race = this.online.room()?.race;
    return race?.greenAt === this.id ? race : undefined;
  }

  standings(): Standing[] { return this.order.rank(this.view?.racers ?? [], this.clock); }

  dispose(): void {
    this.poses.unsubscribe();
    for (const rival of this.rivals.values()) rival.dispose();
  }
}
