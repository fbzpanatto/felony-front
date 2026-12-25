import { clamp } from '../../../models/utils';
import { DRIVE_SIDE } from '../../../models/road-profile';
import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';
import type { StreetPath } from '../../traffic/street/lane-graph';
import type { PoliceContext } from '../model';
import { CorridorPoint, PursuitCorridor } from './pursuit-corridor';
import { yieldsTo } from './pursuit-priority';
import { sameRoad } from './lane-ahead';
import { OVERTAKE_RATE } from './solo-pass';
import type { StreetCop } from './street-cop';
import type { StreetPoliceDeps } from './street-police-deps';
import type { StreetWallSight } from './street-wall-sight';

const CHECK = 0.1;
const ENTRY_SPEED = 9.5;
const PASS_SPEED = 14;
const SIDES = [DRIVE_SIDE, -DRIVE_SIDE, DRIVE_SIDE * 0.78, -DRIVE_SIDE * 0.78] as const;

export class TeamBendPass {
  private readonly corridor = new PursuitCorridor();
  private readonly point = new CorridorPoint();
  private lane?: StreetPath;
  private checkAt = 0;
  private speed = Infinity;
  private checked?: Vehicle | null;
  target?: Vehicle;
  offset = 0;

  reset(): void {
    this.target = undefined;
    this.checked = undefined;
    this.offset = this.checkAt = 0;
  }

  drive(sc: StreetCop, lane: StreetPath, blocker: Vehicle | null, neighbors: readonly Vehicle[],
        ctx: PoliceContext, walls: StreetWallSight, city: Pick<StreetPoliceDeps['city'], 'isOnRoad'>,
        aim: AimPoint, dt: number, states: ReadonlyMap<Vehicle, StreetCop>): boolean {
    if (!sameRoad(this.lane, lane) || ctx.time < this.checkAt - CHECK || this.target && !sc.passing) this.reset();
    this.lane = lane;
    const c = sc.car, v = this.target ?? blocker;
    if (!v || v.role !== 'traffic' || !v.alive || !neighbors.includes(v) || !ctx.traffic?.forecast?.(v, ctx.time)) return false;
    const p = this.point;
    p.seg = sc.seg;
    p.sample(lane, sc.s, 0);
    const start = (c.pos.y - p.z) * p.fx - (c.pos.x - p.x) * p.fz;
    const ahead = (v.pos.x - c.pos.x) * p.fx + (v.pos.y - c.pos.y) * p.fz;
    const look = Math.max(5, 2 + c.speed * 0.32);
    if (Math.abs(start) > Math.max(5, Math.abs(this.offset) + 1) ||
        Math.cos(c.angle - p.angle) < 0.65 || sc.s + look >= lane.length) return false;
    if (!this.target && (sc.seenAge > 0 || sc.passing || v.speed < 0 || c.speed < v.speed + 2 ||
        ahead < c.spec.len + 2 || ahead > Math.max(14, c.speed * 1.8) || Math.cos(v.angle - p.angle) < 0.75 ||
        v.speed >= PASS_SPEED - 2 || c.speed > PASS_SPEED)) return false;
    if (ctx.time >= this.checkAt || blocker && blocker !== v && blocker !== this.checked) {
      this.checkAt = ctx.time + CHECK;
      this.checked = blocker;
      const width = (c.spec.wid + v.spec.wid) / 2;
      const room = width + c.halfLen + 1;
      const reach = !this.target ? 24 : Math.max(look + c.spec.len, Math.min(22, ahead + 9));
      const merge = this.target && ahead < -c.halfLen - v.halfLen - 1;
      let safe = false;
      const attempts = this.target ? (merge ? 2 : 1) : SIDES.length;
      for (let i = 0; i < attempts; i++) {
        const offset = merge && i === 0 ? 0 : this.target ? this.offset : SIDES[i]! * room;
        if (offset && this.reserved(sc, v, ahead, offset, neighbors, states)) continue;
        const entry = Math.max(5, Math.abs(offset - start) * 2.3, c.speed * 0.55);
        if (this.corridor.clear(sc, lane, start, offset, entry, reach, neighbors, ctx, walls, city)) {
          if (!offset) return false;
          this.speed = Math.abs(start) < width ? Math.min(this.corridor.speed, ENTRY_SPEED) : this.corridor.speed;
          this.offset = offset;
          this.target = v;
          safe = true;
          break;
        }
      }
      if (!safe) return false;
    }
    if (!this.target) return false;
    p.sample(lane, sc.s + look, this.offset);
    aim.x = p.x;
    aim.z = p.z;
    if (!sc.passing) sc.passSince = ctx.time;
    sc.passing = true;
    sc.offset += clamp(this.offset - sc.offset, -OVERTAKE_RATE * dt, OVERTAKE_RATE * dt);
    sc.want = sc.desire = Math.min(sc.want, this.speed);
    return true;
  }

  private reserved(sc: StreetCop, target: Vehicle, ahead: number, offset: number, neighbors: readonly Vehicle[],
                   states: ReadonlyMap<Vehicle, StreetCop>): boolean {
    for (const car of neighbors) {
      if (car.role !== 'police' || car === sc.car || !car.alive) continue;
      const peer = states.get(car);
      if (!peer?.onRail || peer.path !== sc.path || !yieldsTo(sc, peer, peer.s - sc.s)) continue;
      if (peer.passing && peer.bendPass?.target === target && peer.bendPass.offset * offset > 0) return true;
      // Let the moving car between us and the civilian take the first opening.
      if (!this.target && !peer.passing && peer.s > sc.s && peer.s < sc.s + ahead &&
          car.speed > 3 && Math.cos(sc.car.angle - car.angle) > 0.8 &&
          Math.abs(peer.offset - sc.offset) < (car.spec.wid + sc.car.spec.wid) / 2) return true;
    }
    return false;
  }
}
