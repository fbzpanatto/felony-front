import type { StreetPath } from '../../traffic/street/lane-graph';
import type { StreetNavigation } from './street-navigation';
import type { StreetCop } from './street-cop';
import type { StreetSense } from './street-sense';
import { DIRECT_EXIT } from './street-driving-limits';

export class SoloRecovery {
  private gap = Infinity;
  private remaining = Infinity;
  private growing = 0;
  private nextSample = 0;
  private retryAfter = 0;

  reset(): void {
    this.gap = this.remaining = Infinity;
    this.growing = this.nextSample = this.retryAfter = 0;
  }

  check(sc: StreetCop, nav: StreetNavigation, time: number, gap: number): void {
    if (time < this.nextSample) return;
    this.nextSample = time + 0.5;
    const field = nav.field;
    if (gap <= DIRECT_EXIT || !field.valid || field.pending || !sc.onRail || sc.direct ||
        sc.mode !== 'chase' || sc.turnSide || sc.passing || sc.squeezing || sc.queueRecovery || sc.escapeT || sc.car.stun > 0) {
      this.growing = 0;
      this.gap = this.remaining = Infinity;
      return;
    }
    const remaining = routeMeters(sc, nav);
    this.growing = Number.isFinite(remaining) && gap > this.gap + 1 && remaining > this.remaining + 1 ? this.growing + 1 : 0;
    this.gap = gap;
    this.remaining = remaining;
    if (this.growing < 3 || time < this.retryAfter) return;
    this.retryAfter = time + 3;
    sc.trace?.reassess();
    nav.chooseNext(sc);
  }

  target(sc: StreetCop | undefined, path: StreetPath, station: number, seg: number, at: number, sense: StreetSense): number {
    if (!sc || sc.mode !== 'chase' || sense.anchorAge || at <= station ||
        path.kind !== 'connector' || path.ring || path.succ.length !== 1 || at >= path.length) return at;
    const speed = sense.observedVelocity.length();
    if (speed <= 4 || path.length - at >= speed * (this.growing >= 3 ? 3 : 1.5) || sc.car.pos.distanceToSquared(sense.anchor) <= DIRECT_EXIT ** 2) return at;
    const { x, y } = sense.observedVelocity;
    if (x * path.fx[seg]! + y * path.fz[seg]! < speed * 0.75) return at;
    const end = path.xs.length - 1;
    // Even a straight run at top speed cannot beat a player already leaving this connector.
    const earliest = Math.hypot(sc.car.pos.x - path.xs[end]!, sc.car.pos.y - path.zs[end]!) / sc.car.spec.maxSpeed;
    return (path.length - station) / speed < earliest ? path.length : at;
  }
}

function routeMeters(sc: StreetCop, nav: StreetNavigation): number {
  let id = sc.path, distance = -sc.s;
  for (let i = 0; i < 24 && id >= 0; i++) {
    if (id === nav.field.target) {
      const total = distance + nav.field.targetS;
      return total >= 0 ? total : Infinity;
    }
    distance += nav.paths[id]!.length;
    id = i === 0 ? sc.next : nav.field.next(id);
  }
  return Infinity;
}
