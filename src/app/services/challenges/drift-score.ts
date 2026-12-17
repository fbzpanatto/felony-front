import type { Vehicle } from '../../models/vehicle';
import { RANK_LIMIT_MS } from './course';

export const scoreWeights = { drift: 60, speed: 20, time: 20 } as const;
const POINTS_PER_METER = 5;
const REFERENCE_SPEED = 150 / 3.6;
const MIN_ANGLE = 7 * Math.PI / 180;
const REFERENCE_ANGLE = 25 * Math.PI / 180;
const MIN_DURATION = .35;
const LINK_SECONDS = 3;
const REFERENCE_TIME_MS = 420_000;

function points(meters: number, weight: number): number {
  return Math.floor(meters * POINTS_PER_METER * weight / 100);
}

export class DriftScore {
  private meters = 0;
  private quality = 0;
  private speed = 0;
  private duration = 0;
  private slideMeters = 0;
  private slideQuality = 0;
  private slideSpeed = 0;
  private side = 0;
  private gap = Infinity;
  private previousSide = 0;
  combo = 0;
  driftPoints = 0;
  speedPoints = 0;
  timePoints = 0;

  get total(): number { return this.driftPoints + this.speedPoints + this.timePoints; }

  private get validSlide(): boolean { return this.duration + 1e-9 >= MIN_DURATION; }
  private get nextCombo(): number {
    return this.gap <= LINK_SECONDS && this.previousSide === -this.side ? Math.min(5, this.combo + 1) : 1;
  }
  private get adjustedQuality(): number {
    const link = 1 + .1 * (this.nextCombo - 1);
    const control = .5 + .5 * Math.min(1, this.duration / 2);
    return this.slideQuality * control * link;
  }

  get driftMeters(): number {
    return this.meters + (this.validSlide ? this.slideMeters : 0);
  }

  get averageDriftSpeed(): number | null {
    const meters = this.driftMeters;
    const speed = this.speed + (this.validSlide ? this.slideSpeed : 0);
    return meters ? speed * REFERENCE_SPEED / meters : null;
  }

  tick(dt: number, car: Vehicle, advance: number, finishMs?: number): void {
    const angle = Math.abs(car.slipAngle);
    const side = Math.sign(car.slipAngle);
    if (car.driftBlocked || car.traumaTimer > 0 || car.driftSpinT > 0) {
      this.resetSlide();
      this.combo = 0;
      this.previousSide = 0;
    } else if (car.drifting && car.speed > 0 && advance > 0 && angle >= MIN_ANGLE) {
      if (this.side && side !== this.side) this.bank();
      this.side = side;
      this.duration += dt;
      this.slideMeters += advance;
      this.slideQuality += advance * (angle / REFERENCE_ANGLE);
      this.slideSpeed += advance * (car.groundSpeed() / REFERENCE_SPEED);
    } else {
      this.bank();
      this.gap += dt;
      if (this.gap > LINK_SECONDS) this.combo = 0;
    }
    if (finishMs === undefined) return;
    this.bank();
    this.timePoints = points(this.meters * this.pace(finishMs), scoreWeights.time);
  }

  pace(finishMs: number): number {
    return Math.max(0, (RANK_LIMIT_MS - finishMs) / (RANK_LIMIT_MS - REFERENCE_TIME_MS));
  }

  private bank(): void {
    if (!this.side) return;
    if (this.validSlide) {
      this.quality += this.adjustedQuality;
      this.combo = this.nextCombo;
      this.speed += this.slideSpeed;
      this.meters += this.slideMeters;
      this.driftPoints = points(this.quality, scoreWeights.drift);
      this.speedPoints = points(this.speed, scoreWeights.speed);
      this.previousSide = this.side;
      this.gap = 0;
    }
    this.resetSlide();
  }

  private resetSlide(): void {
    this.side = this.duration = this.slideMeters = this.slideQuality = this.slideSpeed = 0;
  }
}
