import type { WritableSignal } from '@angular/core';
import type * as THREE from 'three';
import type { Subscription } from 'rxjs';
import { CONFIG, VEHICLE_SPECS } from '../../../models/constants';
import type { VehicleType } from '../../../models/types';
import type { Vehicle } from '../../../models/vehicle';
import { rivalCasters } from '../../graphics/traffic-shadows';
import type { VehicleFactoryService } from '../../vehicle-factory.service';
import { createGhostCar, type GhostCar } from '../ghost-car';
import { RaceOrder, type Standing } from './race-order';
import type { RaceRoom, RaceView, RacerView } from './race-room.service';
import { RivalMotion } from './rival-motion';

const TICK_MS = CONFIG.FIXED_DT * 1000;
/** One pose every 4 ticks: 15 a second. */
const POSE_TICKS = 4;
/** A car further behind its clock than this many ticks was left alone: the missing time runs without a driver. */
const UNATTENDED = 60;
const BOARD_MS = 250;

/** Metres in a lap (or in the whole stage), the ground and the place each car starts from. */
export interface RaceTrack {
  length: number;
  height(x: number, z: number): number;
  box(slot: number, halfLen: number): { x: number; z: number; angle: number };
}

type Lamps = Pick<VehicleFactoryService, 'lampMatHead' | 'lampMatTail' | 'lampMatBlinker'>;

/** One colour for each grid slot: the name over the car and its line on the board. */
export const RACE_COLORS = ['#63dcff', '#ffda72', '#ff6b7d', '#c3ff43', '#c79bff', '#ff9a4a', '#5df0b4', '#f4f5f7'] as const;

class Rival {
  readonly motion: RivalMotion;
  private readonly halfLen: number;
  private car?: GhostCar;
  private gone = false;

  constructor(private readonly racer: RacerView, private readonly track: RaceTrack, scene: THREE.Scene, lamps: Lamps) {
    this.halfLen = VEHICLE_SPECS[racer.carId as VehicleType].len / 2;
    this.motion = new RivalMotion(track.box(racer.slot, this.halfLen));
    void createGhostCar(racer.carId, racer.name, {
      label: RACE_COLORS[racer.slot], lamps: { head: lamps.lampMatHead, tail: lamps.lampMatTail, blinker: lamps.lampMatBlinker },
    }).then(car => {
      if (this.gone) return car.dispose();
      this.car = car;
      rivalCasters.add(car);
      scene.add(car.mesh);
    });
  }

  draw(clock: number, dt: number, player: Vehicle, camera: THREE.Camera, out: boolean): void {
    const { motion, halfLen, car } = this;
    const live = motion.step(clock, dt) && !out;
    if (!car) return;
    car.mesh.visible = live;
    if (!live) return;
    const { x, z, angle, steer } = motion, sin = halfLen * Math.sin(angle), cos = halfLen * Math.cos(angle);
    const front = this.track.height(x + sin, z + cos), rear = this.track.height(x - sin, z - cos);
    car.place({ x, z, y: (front + rear) / 2, angle, steer, grade: Math.atan2(front - rear, 2 * halfLen), speed: motion.speed, side: motion.side, dt }, player.pos, camera);
  }

  dispose(): void {
    this.gone = true;
    if (!this.car) return;
    rivalCasters.delete(this.car);
    this.car.dispose();
  }
}

/** The shared side of an online race: its clock, the rivals on track and the live order. */
export class CircuitRace {
  readonly id: number;
  private readonly green: number;
  private readonly order: RaceOrder;
  private readonly rivals = new Map<number, Rival>();
  private readonly poses: Subscription;
  private boardAt = -Infinity;

  constructor(private readonly online: RaceRoom, race: RaceView, readonly me: RacerView, track: RaceTrack, scene: THREE.Scene, lamps: Lamps) {
    this.id = race.greenAt;
    this.green = online.green(race);
    this.order = new RaceOrder(track.length);
    for (const racer of race.racers) if (racer.seat !== me.seat) this.rivals.set(racer.seat, new Rival(racer, track, scene, lamps));
    this.poses = online.poses.subscribe(({ seat, pose }) => {
      const rival = this.rivals.get(seat);
      if (!rival) return;
      rival.motion.receive(pose);
      this.order.progress(seat, pose.distance, pose.clock);
    });
  }

  /** Milliseconds since the green light, negative before it. */
  get clock(): number { return performance.now() - this.green; }

  /** The seconds before the green light, and the green light itself. */
  get count(): string {
    const { clock } = this;
    return clock < 0 ? String(Math.ceil(-clock / 1000)) : clock < 1000 ? 'Já!' : '';
  }

  /** The server closed the race, or this car's part in it. */
  get ended(): boolean {
    const { view, me } = this, mine = view?.racers.find(({ seat }) => seat === me.seat);
    return !!view?.over || !!mine?.done || !!mine?.out;
  }

  /** Ticks the car owes to the race clock: hidden windows and slow frames catch up instead of pausing. */
  behind(ticks: number): number { return Math.floor(this.clock / TICK_MS) - ticks; }

  /** Whole ticks to run this frame. `coast` drives one tick of a long absence, hands off and without effects, until it returns false. */
  owed(ticks: number, coast: () => boolean): number {
    let behind = this.behind(ticks);
    while (behind > UNATTENDED && coast()) behind--;
    return Math.max(0, behind);
  }

  /** Counts the driven metres and, unless they are old news, shows the car to the others. */
  report({ pos, vel, angle, steer }: Vehicle, ticks: number, distance: number, live: boolean): void {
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

  /** Writes the live order a few times a second. */
  rank(standings: WritableSignal<Standing[]>): void {
    const { clock } = this;
    if (Math.abs(clock - this.boardAt) < BOARD_MS) return;
    this.boardAt = clock;
    standings.set(this.order.rank(this.view?.racers ?? [], clock));
  }

  dispose(): void {
    this.poses.unsubscribe();
    for (const rival of this.rivals.values()) rival.dispose();
  }
}
