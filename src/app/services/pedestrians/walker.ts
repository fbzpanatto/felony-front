import { MathUtils } from 'three';
import type { WalkPath, WalkSite } from './sidewalks';

export class Walker {
  readonly path: WalkPath;
  readonly pace: number;
  segment: number;
  distance: number;
  travel: number;
  yaw: number;
  x: number;
  y: number;
  z: number;
  unseen = 0;
  motion = 1;
  private turn = 0;
  private turnTime = 0;

  constructor(site: WalkSite, readonly id: number, private direction: number) {
    this.path = site.path;
    this.distance = site.distance;
    this.segment = site.segment;
    this.x = site.x;
    this.y = site.y;
    this.z = site.z;
    this.travel = .4 + (id * .37) % 1;
    this.pace = 1.08 + (id * 7 % 12) * .047;
    this.yaw = this.heading();
  }

  private heading(): number {
    const a = this.path.points[this.segment], b = this.path.points[this.segment + 1];
    return Math.atan2(this.direction * (b.x - a.x), this.direction * (b.z - a.z));
  }

  advance(dt: number, others: readonly Walker[]): void {
    if (this.turn > 0) {
      this.turn = Math.max(0, this.turn - dt);
      const t = 1 - this.turn / this.turnTime;
      this.yaw = this.heading() + (this.id % 2 ? 1 : -1) * Math.PI * (1 - MathUtils.smoothstep(t, .25, .86));
      this.motion = MathUtils.smoothstep(t, .72, 1);
      return;
    }
    const { length, distances, points } = this.path;
    let left = this.direction > 0 ? length - this.distance : this.distance;
    for (const other of others) {
      if (other.path !== this.path) continue;
      const ahead = this.direction * (other.distance - this.distance);
      if (ahead > 0) left = Math.min(left, Math.max(0, ahead - 1.3));
    }
    const step = Math.min(left, dt * this.pace * (.35 + .65 * MathUtils.smoothstep(left, 0, .55)));
    this.distance += step * this.direction;
    this.travel += step;
    while (this.segment > 0 && distances[this.segment] > this.distance) this.segment--;
    while (this.segment + 2 < points.length && distances[this.segment + 1] < this.distance) this.segment++;
    const a = points[this.segment], b = points[this.segment + 1];
    const t = (this.distance - distances[this.segment]) / (distances[this.segment + 1] - distances[this.segment]);
    this.x = MathUtils.lerp(a.x, b.x, t);
    this.y = MathUtils.lerp(a.y, b.y, t);
    this.z = MathUtils.lerp(a.z, b.z, t);
    const angle = this.heading() - this.yaw;
    this.yaw += Math.atan2(Math.sin(angle), Math.cos(angle)) * Math.min(1, dt * 12);
    this.motion = MathUtils.smoothstep(left - step, 0, .33);
    if (step < left) return;
    this.direction *= -1;
    this.turn = this.turnTime = 1.1 + (this.id % 4) * .24;
  }
}
