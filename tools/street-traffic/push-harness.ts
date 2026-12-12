import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { mulberry32, wrapAngle } from '../../src/app/models/utils';
import { Vehicle } from '../../src/app/models/vehicle';
import type { VehicleType } from '../../src/app/models/types';
import { VehicleCollisions } from '../../src/app/services/game/vehicle-collisions';
import { stepSpin } from '../../src/app/services/traffic/crash-react';
import { nearestDir } from '../../src/app/services/traffic/grid-dir';
import { TrafficSensors } from '../../src/app/services/traffic/sensors';
import { TrafficSpawner } from '../../src/app/services/traffic/spawn';
import { StreetTraffic, type StreetTrafficContext } from '../../src/app/services/traffic/street/street-traffic';
import { VehiclePool } from '../../src/app/services/traffic/vehicle-pool';
import { buildGraph, MAIN_SEEDS } from './soak-harness';

export interface PushCase {
  readonly label: string;
  readonly hitter: VehicleType;
  readonly target: VehicleType;
  readonly speed: number;
  readonly offset: number;
  readonly headOn: boolean;
}

export interface PushRow {
  readonly label: string;
  readonly displacement: number;
  readonly yaw: number;
  readonly settle: number;
  readonly recycled: boolean;
  readonly nan: boolean;
  readonly playerYaw: number;
  readonly playerSpeed: number;
  readonly maxJump: number;
}

const SECONDS = 6;
const SETTLED_SPEED = 0.3;
const SETTLED_SPIN = 0.05;
const VIEW_M = 45;
const LEAD_S = 0.4;

export const PUSH_CASES: readonly PushCase[] = [10, 20, 30].flatMap((speed): PushCase[] => [
  { label: `sedan>sedan head-on ${speed}`, hitter: 'sedan', target: 'sedan', speed, offset: 0, headOn: true },
  { label: `sedan>sedan rear-corner ${speed}`, hitter: 'sedan', target: 'sedan', speed, offset: 0.8, headOn: false },
]).concat([
  { label: 'bus>sedan rear-corner 20', hitter: 'bus', target: 'sedan', speed: 20, offset: 0.8, headOn: false },
  { label: 'sedan>bus rear-corner 20', hitter: 'sedan', target: 'bus', speed: 20, offset: 0.8, headOn: false },
]);

const noop = (): void => undefined;

export function pushRun(c: PushCase): PushRow {
  const { graph } = buildGraph(MAIN_SEEDS[0]!);
  const realRandom = Math.random;
  const rng = mulberry32(0x5eed);
  Math.random = rng;
  try {
    const lane = graph.paths.find(p => p.kind === 'lane' && p.level === 0 && !p.deadBound && p.length > 80);
    if (!lane) throw new Error('no lane > 80 m');
    let k = 0;
    const mid = lane.length / 2;
    while (k < lane.xs.length - 2 && lane.cum[k + 1]! < mid) k++;
    const u = (mid - lane.cum[k]!) / (lane.cum[k + 1]! - lane.cum[k]!);
    const x = lane.xs[k]! + (lane.xs[k + 1]! - lane.xs[k]!) * u;
    const z = lane.zs[k]! + (lane.zs[k + 1]! - lane.zs[k]!) * u;
    const fx = lane.fx[k]!, fz = lane.fz[k]!, angle = lane.angle[k]!;

    const scene = new THREE.Scene();
    const cars: Vehicle[] = [];
    const pool = new VehiclePool();
    const player = new Vehicle('player', c.hitter, 0x888888, {} as never);
    const factory = {
      randomTrafficType: (): VehicleType => 'sedan',
      colorFor: (): number => 0x888888,
      variantFor: (): number => 0,
      createMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      createTrailerMesh: (t: Vehicle): void => { t.mesh = new THREE.Group(); },
      lampMatTail: null,
      lampMatBrake: null,
    };
    const spawner = new TrafficSpawner(factory as never, pool, cars);
    spawner.setScene(scene);
    const inView = (px: number, pz: number): boolean => (px - player.pos.x) ** 2 + (pz - player.pos.y) ** 2 < (VIEW_M - 12 + 12) ** 2;
    const known: Record<string, unknown> = { spawnCamera: true, inView };
    const graphics = new Proxy(known, { get: (o, key: string) => o[key] ?? noop });
    const traffic = new StreetTraffic({
      graph, spawner, pool, cars, sensors: new TrafficSensors({ isOnRoad: () => true }),
      graphics: graphics as never, vehicleFactory: factory as never,
      city: { collideBuildings: () => null } as never, audio: { explosion: noop, horn: noop } as never, scene, inView,
    });
    const target = spawner.makeCar(x, z, nearestDir(fx, fz), inView, angle, c.target);
    if (!target) throw new Error('makeCar failed');
    target.escapeCd = 1e9;
    target.speed = 0;

    const gap = player.halfLen + target.halfLen + c.speed * LEAD_S;
    const side = c.headOn ? 1 : -1;
    const rx = fz, rz = -fx;
    player.pos.set(x + side * fx * gap + rx * c.offset, z + side * fz * gap + rz * c.offset);
    player.angle = c.headOn ? angle + Math.PI : angle;
    player.speed = c.speed;
    player.vel.set(Math.sin(player.angle) * c.speed, Math.cos(player.angle) * c.speed);

    const coast = { throttle: 0, brake: 0, steer: 0, handbrake: false };
    const collisions = new VehicleCollisions({ player },
      { cash: 0 } as never,
      { heat: 1, wave: 1, combo: 0, comboTimer: 0, patrolWitness: noop, addWaveProgress: noop } as never,
      { cash: { set: noop }, toast: noop } as never,
      graphics as never,
      { crash: noop, whoosh: noop, horn: noop } as never,
      { list: () => [], stun: noop, witnessCrime: () => false, escalation: { reaggro: 1 } } as never,
      { list: () => cars, panicNear: noop } as never,
      { enfileirar: noop } as never,
      () => coast);

    const ctx = {
      player, time: 0, heat: 0, isActiveVehicle: () => true,
      forEachVehicle: (px: number, pz: number, cb: (v: Vehicle) => void, radius = 24) => {
        for (const v of cars) if ((v.pos.x - px) ** 2 + (v.pos.y - pz) ** 2 <= radius * radius) cb(v);
      },
      forEachVehicleInto: (px: number, pz: number, out: Vehicle[], radius = 24) => {
        for (const v of cars) if ((v.pos.x - px) ** 2 + (v.pos.y - pz) ** 2 <= radius * radius) out.push(v);
      },
    } as unknown as StreetTrafficContext & { time: number };

    const startX = target.pos.x, startZ = target.pos.y, startAngle = target.angle, playerAngle = player.angle;
    let prevX = startX, prevZ = startZ;
    let maxJump = 0, firstMoving = -1, lastMoving = -1, nan = false;
    const dt = CONFIG.FIXED_DT;
    const frames = Math.round(SECONDS / dt);
    for (let f = 0; f < frames; f++) {
      ctx.time = f * dt;
      player.step(dt, coast, true);
      stepSpin(player, dt);
      traffic.update(dt, ctx, 0, 0);
      collisions.rebuildGrid();
      collisions.buildAllVehicles();
      collisions.collideVehicles(dt);
      collisions.separateVehicles();
      if (!cars.includes(target)) break;
      if (!Number.isFinite(target.pos.x + target.pos.y + target.angle + player.pos.x + player.angle)) nan = true;
      const ground = Math.hypot(target.pos.x - prevX, target.pos.y - prevZ) / dt;
      const jump = Math.hypot(target.pos.x - prevX - target.vel.x * dt, target.pos.y - prevZ - target.vel.y * dt);
      if (f > 0 && jump > maxJump) maxJump = jump;
      prevX = target.pos.x;
      prevZ = target.pos.y;
      if (ground >= SETTLED_SPEED || Math.abs(target.spinRate) > SETTLED_SPIN) {
        if (firstMoving < 0) firstMoving = f;
        lastMoving = f;
      }
    }
    const recycled = !cars.includes(target);
    return {
      label: c.label,
      displacement: Math.hypot(target.pos.x - startX, target.pos.y - startZ),
      yaw: wrapAngle(target.angle - startAngle),
      settle: firstMoving < 0 ? 0 : (lastMoving + 1 - firstMoving) * dt,
      recycled, nan,
      playerYaw: wrapAngle(player.angle - playerAngle),
      playerSpeed: player.speed,
      maxJump,
    };
  } finally {
    Math.random = realRandom;
  }
}
