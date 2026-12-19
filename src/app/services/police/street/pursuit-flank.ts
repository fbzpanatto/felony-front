import type { StreetPath } from '../../traffic/street/lane-graph';
import { likelyExit } from './pursuit-junction';
import type { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import type { StreetSense } from './street-sense';

function available(sc: StreetCop): boolean {
  return sc.mode === 'chase' && sc.onRail && sc.car.alive && !sc.car.parked && sc.car.stun <= 0 &&
    !sc.turnSide && !sc.rearTime && !sc.escapeT && !sc.reverseT && !sc.queueRecovery && !sc.passing &&
    !sc.squeezing && !sc.pitReady && !sc.pitArmed && !sc.boxing && sc.jamT < 0.3;
}

function following(sc: StreetCop, sense: StreetSense): boolean {
  const c = sc.car;
  if (!sc.close || sc.mode !== 'chase' || !c.alive || c.parked || c.stun > 0 || c.speed < 3 ||
      sc.jamT > 0.3 || sc.turnSide || sc.queueRecovery || sc.escapeT || sc.rearTime || sc.reverseT) return false;
  const dx = sense.anchor.x - c.pos.x, dz = sense.anchor.y - c.pos.y;
  const ahead = dx * Math.sin(c.angle) + dz * Math.cos(c.angle);
  return ahead > 0 && (sc.seenAge < 0.5 || sc.onRail && ahead * c.speed >
    dx * sense.observedVelocity.x + dz * sense.observedVelocity.y);
}

export function straightExit(paths: readonly StreetPath[], lane: StreetPath): number {
  const k = lane.fx.length - 1;
  let best = -1, alignment = -0.25;
  for (const id of lane.succ) {
    const path = paths[id]!;
    if (path.kind === 'uturn' || path.ring) continue;
    const end = path.fx.length - 1;
    const dot = lane.fx[k]! * path.fx[end]! + lane.fz[k]! * path.fz[end]!;
    if (dot > alignment) { best = id; alignment = dot; }
  }
  return best;
}

interface Step { id: number; eta: number; parent?: Step }

function alternate(nav: StreetNavigation, sc: StreetCop, exits: Map<number, number>): number[] | undefined {
  const road = nav.paths[sc.path]!;
  const speed = Math.min(nav.chaseCap(sc), Math.max(10, sc.car.speed + 8));
  const radius = sc.car.wheelbase / Math.tan(sc.car.spec.steerMax);
  const queue: Step[] = [{ id: sc.path, eta: (road.length - sc.s) / speed }];
  const visited = new Set([sc.path, nav.field.target]);
  let best: Step | undefined, score = Infinity;
  for (let i = 0; i < queue.length && i < 32; i++) {
    let first = i;
    for (let j = i + 1; j < queue.length; j++) if (queue[j]!.eta < queue[first]!.eta) first = j;
    const step = queue[first]!;
    queue[first] = queue[i]!;
    queue[i] = step;
    for (const id of nav.paths[step.id]!.succ) {
      if (visited.has(id)) continue;
      const next = nav.paths[id]!;
      if (next.kind === 'uturn' || next.ring || (next.turnRadius && next.turnRadius < radius)) continue;
      const arrival = exits.get(id);
      if (arrival !== undefined) {
        if (step.id === sc.path && id === sc.next && step.eta > arrival) continue;
        if (step.eta > arrival + 1.2 || step.eta < arrival - Math.min(5, 0.55 * arrival)) continue;
        const error = Math.abs(step.eta - arrival + 0.5) + step.eta * 0.1;
        if (error < score) { best = { id, eta: step.eta, parent: step }; score = error; }
        continue;
      }
      visited.add(id);
      const turn = next.kind === 'connector' ? Math.min(12, speed) : speed;
      const eta = step.eta + next.length / turn;
      if (eta < 10 && !next.terminal) queue.push({ id, eta, parent: step });
    }
  }
  if (!best) return;
  const route: number[] = [];
  for (let back: Step | undefined = best; back; back = back.parent) route.push(back.id);
  return route.reverse();
}

export class PursuitFlank {
  unit?: StreetCop;
  private route: number[] = [];
  private readonly exits = new Map<number, number>();
  private wait = 0;
  private left = 0;
  private cursor = 0;

  reset(): void {
    if (this.unit) this.unit.fieldSeq = -1;
    this.unit = undefined;
    this.wait = 0;
  }

  next(sc: StreetCop, lane: StreetPath): number | undefined {
    if (this.unit !== sc) return;
    const i = this.route.indexOf(lane.id);
    if (i >= 0) return this.route[i + 1];
    return;
  }

  update(dt: number, nav: StreetNavigation, sense: StreetSense, list: readonly StreetCop[], busy: boolean): void {
    const { field, paths } = nav;
    const speed = sense.observedVelocity.length();
    this.wait -= dt;
    this.left -= dt;
    if (busy || sense.anchorAge || !field.valid || nav.interceptPath !== field.target || speed < 9 || list.length < 2) {
      if (this.unit) this.reset();
      return;
    }
    if (this.unit && (!available(this.unit) || this.left <= 0 || this.next(this.unit, paths[this.unit.path]!) === undefined)) {
      this.reset();
      this.wait = 1;
    }
    if (this.wait > 0 || field.pending) return;
    this.wait = 0.4;
    let lane = paths[field.target]!;
    let distance = lane.length - field.targetS + Math.min(32, speed * 0.7);
    this.exits.clear();
    for (let i = 0; i < 10 && lane.succ.length && distance < speed * 10; i++) {
      const exit = i || lane.length - field.targetS > 35 ? straightExit(paths, lane) :
        likelyExit(paths, lane, sense, field.targetS);
      if (exit < 0) break;
      lane = paths[exit]!;
      if (lane.kind === 'uturn' || lane.ring || this.exits.has(exit)) break;
      if (lane.kind === 'lane') this.exits.set(exit, distance / speed);
      distance += lane.kind === 'connector' ? lane.length * Math.max(1, speed / 15) : lane.length;
    }
    if (!this.exits.size) {
      if (this.unit) this.reset();
      return;
    }
    let leader: StreetCop | undefined, nearest = Infinity;
    for (const sc of list) {
      if (sc === this.unit || !following(sc, sense)) continue;
      const distance = sc.car.pos.distanceToSquared(sense.anchor);
      if (distance < nearest || (distance === nearest && sc.s > (leader?.s ?? 0))) {
        nearest = distance;
        leader = sc;
      }
    }
    if (this.unit) {
      if (!leader || !this.exits.has(this.route[this.route.length - 1]!)) this.reset();
      return;
    }
    if (!leader) return;
    const pressure = nearest < 65 ** 2 && leader.seenAge < 0.5;
    let attempts = 0, wing: StreetCop | undefined, route: number[] | undefined;
    for (let i = 0; i < list.length; i++) {
      const sc = list[this.cursor++ % list.length]!;
      if (sc === leader || (sc.close && !pressure) || sc.coverExit >= 0 || sc.support === 3 || !available(sc) || sc.direct || sc.next < 0) continue;
      const road = paths[sc.path]!;
      const remaining = road.length - sc.s;
      if (road.kind !== 'lane' || !road.succ.length || remaining < 8 || remaining > Math.max(90, Math.min(180, sc.car.speed * 5))) continue;
      if (sc.path === leader.path && sc.s >= leader.s) continue;
      route = alternate(nav, sc, this.exits);
      sc.trace?.decision('flank', route ? 'rota confirmada' : 'sem rota a tempo');
      if (route) { wing = sc; break; }
      if (++attempts >= 3) break;
    }
    if (!wing || !route) return;
    wing.support = wing.wing = 0;
    this.unit = wing;
    this.route = route;
    this.left = 10;
    nav.chooseNext(wing);
  }
}
