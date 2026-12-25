import { DriftScore } from './drift-score';
import type { Vehicle } from '../../models/vehicle';
import { Course, segment, stars } from './course';

export class Attempt {
  gate = 0;
  time = 0;
  readonly score = new DriftScore();
  get points(): number { return this.score.total; }
  result: { value: number; stars: number; reason: string } | null = null;
  private furthest = 0;
  private completed = 0;
  private readonly axisLength: number;
  get progress(): number { return Math.min(1, (this.completed + this.furthest) / this.axisLength); }
  get remaining(): number { return this.course.length * (1 - this.progress); }
  private readonly legs;
  private previousX: number;
  private previousZ: number;

  constructor(readonly course: Course) {
    [this.previousX, this.previousZ] = course.start;
    this.legs = course.gates.map((_, i) => segment(course, i));
    this.axisLength = this.legs.reduce((sum, leg) => sum + leg.length, 0);
  }

  tick(dt: number, car: Vehicle): void {
    if (this.result) return;
    this.time += dt;
    if (!car.alive) return this.finish('Veículo destruído.');
    const leg = this.legs[this.gate];
    const dx = car.pos.x - leg.b[0], dz = car.pos.y - leg.b[1];
    const along = dx * leg.sin + dz * leg.cos;
    if (along >= 0) {
      const oldX = this.previousX - leg.b[0], oldZ = this.previousZ - leg.b[1];
      const before = oldX * leg.sin + oldZ * leg.cos;
      const t = before < 0 ? -before / (along - before) : 0;
      const cross = (oldX + t * (dx - oldX)) * leg.cos - (oldZ + t * (dz - oldZ)) * leg.sin;
      if (before > 0 || Math.abs(cross) > this.course.gateWidths[this.gate]) {
        return this.finish('Você perdeu o portal.');
      }
    }
    this.previousX = car.pos.x;
    this.previousZ = car.pos.y;
    const progress = leg.length + along;
    const advance = Math.max(0, progress - this.furthest);
    this.furthest = Math.max(this.furthest, progress);
    const final = along >= 0 && this.gate === this.legs.length - 1;
    this.score.tick(dt, car, advance, final ? Math.round(this.time * 1000) : undefined);
    if (along < 0) return;
    if (final) return this.finish('');
    this.completed += leg.length;
    this.gate++;
    this.furthest = along;
  }

  abort(reason: string): void {
    if (!this.result) this.finish(reason);
  }

  private finish(reason: string): void {
    this.result = { value: this.points, stars: reason ? 0 : stars(this.course, this.points), reason };
  }
}
