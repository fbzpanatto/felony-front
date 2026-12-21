import { CONFIG } from '../../src/app/models/constants';
import { Vehicle } from '../../src/app/models/vehicle';
import type { VehicleType } from '../../src/app/models/types';
import { driveTo, routeProgress, steeringLook, swingAt } from '../../src/app/services/traffic/street/street-driver';
import type { StreetLaneGraph, StreetPath } from '../../src/app/services/traffic/street/lane-graph';
import { minimumRadius } from '../../src/app/services/places/campos-town/town-clearance';
import type { TownWorld } from '../../src/app/services/places/campos-town/town-world';
import { loadTown } from '../../src/app/services/places/campos-town/town-loader';
import { pursuitSteps } from '../../src/app/services/places/campos-town/town-pursuit';
import { loadSaoPaulo, saoPauloTrafficSteps } from '../../src/app/services/places/sao-paulo/sao-paulo-world';
import { runToEnd } from '../../src/app/services/places/sp070/sp070-road';

export interface TurnRun { inner: number; outer: number; id: number; type: VehicleType; side: 'left' | 'right'; radius: number; offroad: number; done: boolean; x: number; z: number }
export interface PlaceTurns { place: string; connectors: number; tight: Record<string, number>; runs: TurnRun[] }

const LEAD_M = 25, TAIL_M = 20, SPEED = 5;

function sample(path: StreetPath, at: number): { x: number; z: number } {
  let k = 0;
  while (k < path.fx.length - 1 && path.cum[k + 1]! < at) k++;
  return { x: path.xs[k]! + (at - path.cum[k]!) * path.fx[k]!, z: path.zs[k]! + (at - path.cum[k]!) * path.fz[k]! };
}

function drive(world: TownWorld, chain: readonly StreetPath[], type: VehicleType, left: boolean, swing = 0): { offroad: number; inner: number; outer: number; done: boolean } {
  const car = new Vehicle('traffic', type, 0);
  const [entry, turn, exit] = chain as [StreetPath, StreetPath, StreetPath];
  const from = Math.max(0, entry.length - LEAD_M);
  let k = 0;
  while (k < entry.fx.length - 1 && entry.cum[k + 1]! <= from) k++;
  const start = sample(entry, from);
  car.pos.set(start.x, start.z);
  car.angle = entry.angle[k]!;
  car.speed = SPEED;
  const goal = entry.length - from + turn.length + Math.min(TAIL_M, exit.length);
  const controls = { throttle: 0, brake: 0, steer: 0, reverseThrottle: 0, handbrake: false };
  const dt = CONFIG.FIXED_DT;
  let index = 0, s = from, seg = k, walked = 0, offroad = 0, inner = 0, outer = 0;
  for (let frame = 0; frame * dt < 40 && walked < goal; frame++) {
    let at = s + steeringLook(car), aim = index;
    while (aim < 2 && at > chain[aim]!.length) at -= chain[aim++]!.length;
    const point = sample(chain[aim]!, Math.min(at, chain[aim]!.length));
    if (aim === 1 && (swing || process.env['SWING'] !== '0')) {
      const e = swing ? swing * Math.min(1, at / chain[1]!.length / .3, (1 - at / chain[1]!.length) / .3) : swingAt(chain[1]!, at);
      let j = 0;
      while (j < chain[1]!.fx.length - 1 && chain[1]!.cum[j + 1]! < at) j++;
      point.x -= chain[1]!.fz[j]! * e;
      point.z += chain[1]!.fx[j]! * e;
    }
    driveTo(car, point, SPEED, dt, controls, { offroad: 0 });
    const step = routeProgress(car, chain[index]!, seg, s, dt);
    s += step;
    walked += step;
    while (seg < chain[index]!.fx.length - 1 && chain[index]!.cum[seg + 1]! <= s) seg++;
    if (index < 2 && s >= chain[index]!.length) {
      s -= chain[index]!.length;
      index++;
      seg = 0;
    }
    if (frame % 5) continue;
    const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
    for (const along of [-car.halfLen, 0, car.halfLen]) {
      for (const across of [-car.spec.wid / 2, car.spec.wid / 2]) {
        if (world.onRoad(car.pos.x + fx * along + fz * across, car.pos.y + fz * along - fx * across)) continue;
        offroad++;
        // +across is the driver's left (fz, -fx) for this heading convention.
        if ((across > 0) === left) inner++; else outer++;
      }
    }
  }
  return { offroad, inner, outer, done: walked >= goal };
}

export async function heavyTurns(place: 'sao-paulo' | 'campos-town', limit = Infinity): Promise<PlaceTurns> {
  const world = place === 'sao-paulo' ? await loadSaoPaulo() : await loadTown();
  const graph: StreetLaneGraph = place === 'sao-paulo' ? runToEnd(saoPauloTrafficSteps(world)).graph : runToEnd(pursuitSteps(world)).traffic;
  const { paths } = graph;
  const entries = new Map<number, StreetPath>();
  for (const p of paths) for (const id of p.succ) if (paths[id]?.kind === 'connector') entries.set(id, p);
  const types: VehicleType[] = ['bus', 'truck'];
  const tight: Record<string, number> = { bus: 0, truck: 0 };
  const runs: TurnRun[] = [];
  const experiment: Record<string, number> = { fixed: 0, not: 0 };
  let connectors = 0;
  for (const turn of paths) {
    if (turn.kind !== 'connector' || turn.turnRadius === undefined) continue;
    const entry = entries.get(turn.id), exit = paths[turn.succ[0]!];
    if (!entry || !exit) continue;
    const bend = Math.atan2(Math.sin(turn.angle.at(-1)! - turn.angle[0]!), Math.cos(turn.angle.at(-1)! - turn.angle[0]!));
    if (Math.abs(bend) < .9) continue;
    // Decks are only registered with built meshes, so lanes over them read as off the road here.
    if ([entry, turn, exit].some(p => p.xs.some((x, k) => !world.onRoad(x, p.zs[k]!)))) continue;
    connectors++;
    for (const type of types) {
      if (turn.turnRadius < minimumRadius(type)) {
        tight[type]!++;
        let arc = Infinity;
        for (let k = 1; k < turn.angle.length; k++) {
          const d = Math.abs(turn.angle[k]! - turn.angle[k - 1]!);
          if (d > .001) arc = Math.min(arc, (turn.cum[k]! - turn.cum[k - 1]!) / d);
        }
        const why = turn.turnRadius === 0 ? 'blocked' : arc < minimumRadius(type) ? 'arc' : 'kerb';
        tight[type + ' ' + why] = (tight[type + ' ' + why] ?? 0) + 1;
        if (process.env['TIGHT'] && type === 'bus' && why === 'arc') {
          const ax = turn.fx[0]!, az = turn.fz[0]!, n = turn.xs.length - 1, bx = turn.fx[n - 1]!, bz = turn.fz[n - 1]!;
          const dx = turn.xs[n]! - turn.xs[0]!, dz = turn.zs[n]! - turn.zs[0]!, det = ax * bz - az * bx;
          console.log(JSON.stringify({ at: [Math.round(turn.xs[0]! - world.origin.x), Math.round(turn.zs[0]! - world.origin.z)], side: bend > 0 ? 'L' : 'R',
            bend: +(bend * 57.3).toFixed(0), arc: +arc.toFixed(1), approach: +((dx * bz - dz * bx) / det).toFixed(1), depart: +((ax * dz - az * dx) / det).toFixed(1),
            entry: +entry.length.toFixed(0), exit: +exit.length.toFixed(0) }));
        }
        continue;
      }
      if (runs.length >= limit) continue;
      const result = drive(world, [entry, turn, exit], type, bend > 0);
      // A growing heading turns from +z towards +x: a left turn, as DRIVE_SIDE -1 keeps right.
      if (process.env['EXPERIMENT'] && result.offroad && result.inner !== result.outer) {
        const fixes = [-3, -2.5, -2, -1.5, -1, -.5, .5, 1, 1.5, 2, 2.5, 3].filter(e => !drive(world, [entry, turn, exit], type, bend > 0, e).offroad);
        experiment[fixes.length ? 'fixed' : 'not']++;
        if (fixes.length) experiment['swing ' + (bend > 0 ? 'L ' : 'R ') + fixes.reduce((a, b) => Math.abs(a) <= Math.abs(b) ? a : b)] = (experiment['swing ' + (bend > 0 ? 'L ' : 'R ') + fixes.reduce((a, b) => Math.abs(a) <= Math.abs(b) ? a : b)] ?? 0) + 1;
      }
      runs.push({ id: turn.id, type, side: bend > 0 ? 'left' : 'right', radius: turn.turnRadius, ...result, x: Math.round(turn.xs[0]! - world.origin.x), z: Math.round(turn.zs[0]! - world.origin.z) });
    }
  }
  if (process.env['EXPERIMENT']) console.log(JSON.stringify(experiment));
  const swings: Record<string, number> = {};
  for (const p of paths) if (p.kind === 'connector') swings[String(Math.abs(p.swing ?? 0))] = (swings[String(Math.abs(p.swing ?? 0))] ?? 0) + 1;
  console.log('swing m -> connectors', JSON.stringify(swings));
  return { place, connectors, tight, runs };
}
