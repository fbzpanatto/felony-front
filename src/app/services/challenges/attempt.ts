import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { atHighSpeed, driftSlip, DrivingBonuses } from '../game/driving-bonuses';
import { Course, segment, stars } from './course';

export class Attempt {
  gate = 0;
  time = 0;
  points = 0;
  result: { value: number; stars: number; reason: string } | null = null;
  private readonly bonuses = new DrivingBonuses();
  private earned = 0;
  private furthest = 0;
  private readonly legs;
  private previousX: number;
  private previousZ: number;

  constructor(readonly course: Course) {
    [this.previousX, this.previousZ] = course.start;
    this.legs = course.gates.map((_, i) => segment(course, i));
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
    const advancing = progress > this.furthest;
    this.furthest = Math.max(this.furthest, progress);
    const final = along >= 0 && this.gate === this.legs.length - 1;
    const slip = advancing ? driftSlip(car) : 0;
    const prime = CONFIG.PRIME_MULTIPLIERS[0];
    if (slip) this.bonuses.drift(dt, slip, car.speed, prime, 1);
    if (!slip || final) {
      const payout = this.bonuses.finishDrift(car);
      if (!car.driftBlocked) this.earned += Math.max(0, payout);
    }
    if (advancing && atHighSpeed(car)) this.earned += this.bonuses.highSpeed(dt, car.groundSpeed(), prime, 1);
    else this.bonuses.highSpeedDuration = 0;
    this.points = Math.floor(this.earned * 100);
    if (along < 0) return;
    if (final) return this.finish('');
    this.gate++;
    this.furthest = 0;
  }

  private finish(reason: string): void {
    this.result = { value: this.points, stars: reason ? 0 : stars(this.course, this.points), reason };
  }
}
