import type { Vehicle } from '../../models/vehicle';
import { Course, DRIFT_LINK_SECONDS, ROAD_HALF, segment, stars } from './course';

type Driver = Pick<Vehicle, 'pos' | 'drifting' | 'lateral'>;

export class Attempt {
  gate = 0;
  time = 0;
  points = 0;
  result: { value: number; stars: number; reason: string } | null = null;
  private chain = 0;
  private side = 0;
  private switched = false;
  private gap = 0;
  private readonly legs;
  constructor(readonly course: Course) {
    this.legs = course.gates.map((_, i) => segment(course, i));
  }

  tick(dt: number, car: Driver, onRoad = true): void {
    if (this.result) return;
    this.time += dt;
    if (!onRoad) return this.finish('Você saiu da rua.');
    const leg = this.legs[this.gate];
    const dx = car.pos.x - leg.b[0], dz = car.pos.y - leg.b[1];
    const cross = dx * leg.cos - dz * leg.sin, along = dx * leg.sin + dz * leg.cos;
    const final = this.gate === this.legs.length - 1;
    if (Math.abs(cross) > ROAD_HALF || along < -leg.length - ROAD_HALF || along > ROAD_HALF) {
      return this.finish('Você saiu do traçado.');
    }
    if (this.gate > 0) this.scoreDrift(dt, car);
    if (along < 0) return;
    if (Math.abs(cross) > this.course.gateWidths[this.gate]) {
      return this.finish('Você perdeu o portal.');
    }
    if (final) this.finish('');
    else this.gate++;
  }

  tickPractice(dt: number, car: Driver, roadGate: number | null): void {
    if (this.result) return;
    this.time += dt;
    if (roadGate === null) return;
    this.gate = Math.min(roadGate, this.legs.length - 1);
    this.scoreDrift(dt, car);
    if (this.gate !== this.legs.length - 1) return;
    const { b, sin, cos } = this.legs[this.gate];
    if ((car.pos.x - b[0]) * sin + (car.pos.y - b[1]) * cos >= 0) {
      this.result = { value: this.points, stars: stars(this.course, this.points), reason: '' };
    }
  }

  private scoreDrift(dt: number, car: Driver): void {
    if (!car.drifting || Math.abs(car.lateral) <= 1.5) {
      this.gap += dt;
      if (this.gap > DRIFT_LINK_SECONDS) {
        this.chain = 0;
        this.side = 0;
        this.switched = false;
      }
      return;
    }
    this.gap = 0;
    const side = Math.sign(car.lateral);
    if (this.side && this.side !== side) this.switched = true;
    this.side = side;
    this.chain += Math.abs(car.lateral) * dt * 10;
    if (this.switched) this.points = Math.max(this.points, Math.floor(this.chain));
  }

  private finish(reason: string): void {
    const value = this.points;
    const rating = reason ? 0 : stars(this.course, value);
    this.result = { value, stars: rating, reason: reason || (rating ? '' : 'Pontuação abaixo da primeira estrela.') };
  }
}
