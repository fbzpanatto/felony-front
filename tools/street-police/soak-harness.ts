import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { escalationFor } from '../../src/app/models/escalation';
import { Vehicle } from '../../src/app/models/vehicle';
import type { PoliceContext } from '../../src/app/services/police/model';
import { StreetPolice } from '../../src/app/services/police/street/street-police';
import { StreetRouteField } from '../../src/app/services/police/street/street-route';
import type { StreetTrafficContext } from '../../src/app/services/traffic/street/street-traffic';
import { MAIN_SEEDS, soakRun, type SoakRow } from '../street-traffic/soak-harness';

export { MAIN_SEEDS };

export interface PoliceSoakRow {
  seed: string;
  spawned: number;
  chaseSeconds: number;
  sightings: number;
  bustedSeconds: number;
  escapedAt: number | null;
  despawned: number;
  recycled: number;
  reverses: number;
  destroyed: number;
  nan: number;
  routeMaxMs: number;
  routeBuilds: number;
  maxCops: number;
  metrics: PursuitMetrics;
  traffic: SoakRow;
}

export interface ClassMetrics {
  spawns: number;
  trailN: number;
  trailSum: number;
  topN: number;
  topSum: number;
  topMax: number;
  stuns: number;
  kills: number;
  bustedN: number;
  bustedSum: number;
}

export interface PursuitMetrics {
  trailN: number;
  trailSum: number;
  trailSq: number;
  frames: number;
  closeSum: number;
  closeMax: number;
  closeOver2: number;
  speedRatioN: number;
  speedRatioSum: number;
  topRatioMax: number;
  spawns: number;
  coneSpawns: number;
  classes: Record<string, ClassMetrics>;
}

export interface PoliceSoakOpts { heat: number; ghostSpeed: number; playerTop: number }

interface Writable { heat: number; forEachVehicle: StreetTrafficContext['forEachVehicle']; forEachVehicleInto: StreetTrafficContext['forEachVehicleInto'] }

const VIEW_M = 45;
const DEFAULT_OPTS: PoliceSoakOpts = { heat: 3, ghostSpeed: 14, playerTop: 38 };
const TRAIL_WINDOW_M = 60;
const CLOSE_M = 12;
const CLOSE_LIMIT = 2;
const CONE_COS = 0.5;
const CONE_FAR_M = 200;

function bucket(m: PursuitMetrics, type: string): ClassMetrics {
  return m.classes[type] ??= { spawns: 0, trailN: 0, trailSum: 0, topN: 0, topSum: 0, topMax: 0, stuns: 0, kills: 0, bustedN: 0, bustedSum: 0 };
}

function nearestCop(cops: readonly Vehicle[], player: Vehicle): Vehicle | undefined {
  let best: Vehicle | undefined, bestD = Infinity;
  for (const c of cops) {
    if (!c.alive) continue;
    const d = Math.hypot(c.pos.x - player.pos.x, c.pos.y - player.pos.y);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best;
}

function measurePursuit(m: PursuitMetrics, cops: readonly Vehicle[], player: Vehicle, opts: PoliceSoakOpts, spawnedNow: number): void {
  const speed = player.vel.length();
  if (speed < 1) return;
  const hx = player.vel.x / speed, hz = player.vel.y / speed;
  if (spawnedNow > 0 && opts.heat >= 1) {
    const c = cops[cops.length - 1]!;
    const dx = c.pos.x - player.pos.x, dz = c.pos.y - player.pos.y;
    const d = Math.hypot(dx, dz);
    m.spawns++;
    bucket(m, c.type).spawns++;
    if (d > 0 && d < CONE_FAR_M && (dx * hx + dz * hz) / d > CONE_COS) m.coneSpawns++;
  }
  let chasing = 0, close = 0;
  for (const c of cops) {
    if (!c.alive || !c.pursuing) continue;
    chasing++;
    const top = Math.abs(c.speed) / opts.playerTop;
    const cm = bucket(m, c.type);
    m.topRatioMax = Math.max(m.topRatioMax, top);
    cm.topN++;
    cm.topSum += top;
    cm.topMax = Math.max(cm.topMax, top);
    const dx = c.pos.x - player.pos.x, dz = c.pos.y - player.pos.y;
    const d = Math.hypot(dx, dz);
    if (dx * hx + dz * hz >= 0 || d > TRAIL_WINDOW_M) continue;
    m.trailN++;
    m.trailSum += d;
    cm.trailN++;
    cm.trailSum += d;
    m.trailSq += d * d;
    m.speedRatioN++;
    m.speedRatioSum += Math.abs(c.speed) / speed;
    if (d <= CLOSE_M) close++;
  }
  if (!chasing) return;
  m.frames++;
  m.closeSum += close;
  m.closeMax = Math.max(m.closeMax, close);
  if (close > CLOSE_LIMIT) m.closeOver2++;
}

export type PoliceTrace = (police: StreetPolice, player: Vehicle, frame: number) => void;

export function policeSoakRun(seed: string, seconds: number, trace?: PoliceTrace, region = false, opts: PoliceSoakOpts = DEFAULT_OPTS): PoliceSoakRow {
  const row = {
    seed, spawned: 0, chaseSeconds: 0, sightings: 0, bustedSeconds: 0, despawned: 0, recycled: 0, reverses: 0, destroyed: 0,
    nan: 0, routeMaxMs: 0, routeBuilds: 0, maxCops: 0,
  };
  const metrics: PursuitMetrics = {
    trailN: 0, trailSum: 0, trailSq: 0, frames: 0, closeSum: 0, closeMax: 0, closeOver2: 0,
    speedRatioN: 0, speedRatioSum: 0, topRatioMax: 0, spawns: 0, coneSpawns: 0, classes: {},
  };
  const stunned = new WeakSet<Vehicle>();
  const dead = new WeakSet<Vehicle>();
  let bustedAt = false;
  let unseenSince: number | null = null;
  let escapedAt: number | null = null;
  let lastSpawned = 0;
  const build = StreetRouteField.prototype.build;
  const pump = StreetRouteField.prototype.pump;
  StreetRouteField.prototype.build = function (this: StreetRouteField, target: number, targetS: number, budget?: number): void {
    row.routeBuilds++;
    build.call(this, target, targetS, budget);
  };
  StreetRouteField.prototype.pump = function (this: StreetRouteField, budget: number): void {
    const t0 = performance.now();
    pump.call(this, budget);
    row.routeMaxMs = Math.max(row.routeMaxMs, performance.now() - t0);
  };
  let police: StreetPolice | null = null;
  let policeCtx: PoliceContext | null = null;
  let saw = false;
  const cops: Vehicle[] = [];
  const pool: Vehicle[] = [];
  try {
    const traffic = soakRun(seed, 'ghost', seconds, (street, cars, frame, ctx) => {
      if (!police || !policeCtx) {
        const player = ctx.player;
        const near = (v: Vehicle, x: number, z: number, r: number): boolean => (v.pos.x - x) ** 2 + (v.pos.y - z) ** 2 <= r * r;
        const into = (x: number, z: number, out: Vehicle[], r = 24): void => {
          for (const v of cars) if (near(v, x, z, r)) out.push(v);
          for (const v of cops) if (near(v, x, z, r)) out.push(v);
          if (near(player, x, z, r)) out.push(player);
        };
        const live = ctx as unknown as Writable;
        live.heat = opts.heat;
        live.forEachVehicle = (x, z, cb, r = 24) => {
          for (const v of cars) if (near(v, x, z, r)) cb(v);
          for (const v of cops) if (near(v, x, z, r)) cb(v);
        };
        live.forEachVehicleInto = into;
        policeCtx = {
          player, heat: opts.heat, time: 0, playerBaseTop: opts.playerTop, patrol: true, onFoot: false, forEachVehicleInto: into,
        };
        police = new StreetPolice({
          graph: street.graph, signals: street.signals, cops, pool,
          city: { isOnRoad: () => true, collideBuildings: () => null, collideSignals: () => null, smashProps: () => 0,
            wheelSurface: () => ({ y: 0, grass: false, finish: 'asphalt' }) },
          graphics: { fxY: 0, engineSmoke: () => undefined, sparks: () => undefined, explosion: () => undefined } as never,
          audio: { explosion: () => undefined },
          vehicleFactory: { createMesh: (t: Vehicle) => { t.mesh = new THREE.Group(); }, lampMatTail: null, lampMatBrake: null } as never,
          hidden: (x, z) => !near(player, x, z, VIEW_M),
          scene: new THREE.Scene(), esc: () => escalationFor(1),
        });
        return;
      }
      policeCtx.time = ctx.time;
      ctx.player.speed = ctx.player.vel.length();
      police.update(CONFIG.FIXED_DT, policeCtx);
      row.maxCops = Math.max(row.maxCops, cops.length);
      if (police.leadState === 'chase') row.chaseSeconds += CONFIG.FIXED_DT;
      const sees = police.seesPlayer();
      if (sees && !saw) row.sightings++;
      saw = sees;
      if (sees) unseenSince = null;
      else if (row.sightings > 0 && escapedAt === null) {
        unseenSince ??= ctx.time;
        if (ctx.time - unseenSince >= CONFIG.COP_SEARCH_TIME) escapedAt = ctx.time;
      }
      const p = ctx.player;
      const busting = police.bustPressure(p.pos.x, p.pos.y, CONFIG.BUSTED_DIST) > 0;
      if (busting) row.bustedSeconds += CONFIG.FIXED_DT;
      if (busting && !bustedAt) {
        bustedAt = true;
        const near = nearestCop(cops, p);
        if (near) {
          const cm = bucket(metrics, near.type);
          cm.bustedN++;
          cm.bustedSum += ctx.time;
        }
      }
      for (const c of cops) {
        if (!Number.isFinite(c.pos.x + c.pos.y + c.speed + c.angle)) row.nan++;
        const cm = bucket(metrics, c.type);
        if (c.stun > 0 && !stunned.has(c)) { stunned.add(c); cm.stuns++; }
        else if (c.stun <= 0) stunned.delete(c);
        if (!c.alive && !dead.has(c)) { dead.add(c); cm.kills++; }
      }
      measurePursuit(metrics, cops, p, opts, police.stats.spawned - lastSpawned);
      lastSpawned = police.stats.spawned;
      trace?.(police, p, frame);
    }, true, region, undefined, opts.ghostSpeed);
    const stats = police!.stats;
    return { ...row, spawned: stats.spawned, despawned: stats.despawned, recycled: stats.recycled, reverses: stats.reverses, destroyed: stats.destroyed, escapedAt, metrics, traffic };
  } finally {
    StreetRouteField.prototype.build = build;
    StreetRouteField.prototype.pump = pump;
  }
}
