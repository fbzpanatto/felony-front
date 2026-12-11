import type { Vehicle } from '../../models/vehicle';
import { Course, DRIFT_LINK_SECONDS, GATE_WIDTH, ROAD_HALF, segment, stars, STOP_HALF, STOP_WIDTH } from './course';

type Driver = Pick<Vehicle, 'pos' | 'angle' | 'halfLen' | 'spec' | 'groundSpeed' | 'drifting' | 'lateral'>;

export class Attempt {
  gate = 0;
  time = 0;
  points = 0;
  result: { value: number; stars: number; reason: string } | null = null;
  stopMeters: number | null = null;
  insideStop = false;
  private remainingAfterGate: number;
  private held = 0;
  private chain = 0;
  private side = 0;
  private switched = false;
  private gap = 0;
  private readonly legs;
  constructor(readonly course: Course) {
    this.legs = course.gates.map((_, i) => segment(course, i));
    this.remainingAfterGate = this.legs.slice(1).reduce((sum, leg) => sum + leg.length, 0) - STOP_HALF;
  }

  tick(dt: number, car: Driver, onRoad = true): void {
    if (this.result) return;
    this.time += dt;
    if (!onRoad) return this.finish('Você saiu da rua.');
    const leg = this.legs[this.gate];
    const dx = car.pos.x - leg.b[0], dz = car.pos.y - leg.b[1];
    const cross = dx * leg.cos - dz * leg.sin, along = dx * leg.sin + dz * leg.cos;
    if (this.course.stop) {
      const meters = Math.max(0, Math.ceil(this.remainingAfterGate - along));
      this.stopMeters = meters <= 120 ? meters : null;
    }
    const final = this.gate === this.legs.length - 1;
    if (Math.abs(cross) > ROAD_HALF || along < -leg.length - ROAD_HALF || along > ROAD_HALF) {
      return this.finish('Você saiu do traçado.');
    }
    for (const [x, z] of this.course.cones.values()) {
      const cx = x - car.pos.x, cz = z - car.pos.y;
      const side = Math.abs(cx * Math.cos(car.angle) - cz * Math.sin(car.angle));
      const front = Math.abs(cx * Math.sin(car.angle) + cz * Math.cos(car.angle));
      if (side < car.spec.wid / 2 + 0.32 && front < car.halfLen + 0.32) return this.finish('Você tocou em um cone.');
    }
    if (this.course.drift && this.gate > 0) this.scoreDrift(dt, car);
    if (this.time > (this.course.timeLimit ?? (this.course.drift ? 60 : this.course.targets[0]))) return this.finish('Tempo esgotado.');
    if (final && this.course.stop) {
      const yaw = car.angle - Math.atan2(leg.sin, leg.cos);
      const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw)), width = car.spec.wid / 2;
      if (along + c * car.halfLen + s * width > STOP_HALF) return this.finish('Você ultrapassou a área de parada.');
      this.insideStop = Math.abs(along) + c * car.halfLen + s * width <= STOP_HALF
        && Math.abs(cross) + s * car.halfLen + c * width <= STOP_WIDTH;
      this.held = this.insideStop && car.groundSpeed() < 0.15 ? this.held + dt : 0;
      if (this.held >= 0.5) this.finish('');
      return;
    }
    if (along < 0) return;
    const cone = this.course.cones.get(this.gate);
    if (Math.abs(cross) > (cone ? 1.8 : this.course.gateWidths?.[this.gate] ?? this.course.gateWidth ?? GATE_WIDTH) || (cone && (car.pos.x - cone[0]) * (leg.b[0] - cone[0]) + (car.pos.y - cone[1]) * (leg.b[1] - cone[1]) <= 0)) {
      return this.finish('Você perdeu o portal.');
    }
    if (final) this.finish('');
    else {
      this.gate++;
      this.remainingAfterGate -= this.legs[this.gate].length;
    }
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
      if (this.course.drift === 'single' || this.gap > DRIFT_LINK_SECONDS) {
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
    if (this.course.drift === 'single' || this.switched) this.points = Math.max(this.points, Math.floor(this.chain));
  }

  private finish(reason: string): void {
    const value = this.course.drift ? this.points : Math.round(this.time * 100) / 100;
    const rating = reason ? 0 : stars(this.course, value);
    this.result = { value, stars: rating, reason: reason || (rating ? '' : 'Pontuação abaixo da primeira estrela.') };
  }
}
