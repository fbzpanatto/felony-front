import { clamp } from '../utils';
import type { CornerSetup } from './calibration';

export class WheelSuspension {
  hub = 0;
  hubSpeed = 0;
  body = 0;
  bodySpeed = 0;
  normalForce = 0;
  road = 0;
  joint = 0;
  roughness = 0;
  /** Keeps its static load for one step, so a drop moves the wheel without costing grip. */
  steady = false;
  private phase = 0;
  private rough = false;

  constructor(public setup: CornerSetup, private readonly seed: number) {
    this.reset();
  }

  get hubHeight(): number {
    if (!this.normalForce) return this.hub;
    return Math.max(this.road - .003, this.hub);
  }

  get gripScale(): number {
    // Taper towards the compound limit at static load. Compression cannot add engine power.
    const load = clamp(this.normalForce / this.setup.staticLoad, 0, 1);
    return load / (load + (1 - load) ** 5);
  }

  get travel(): number { return this.hub - this.body; }

  reset(): void {
    this.hub = this.hubSpeed = this.body = this.bodySpeed = 0;
    this.road = this.joint = this.roughness = 0;
    this.steady = false;
    this.normalForce = this.setup.staticLoad;
    this.phase = this.seed;
    this.rough = false;
  }

  surface(speed: number, dt: number, amplitude: number): void {
    const intensity = Math.sqrt(clamp((speed - .55) / 23, 0, 1));
    if (!amplitude || !intensity) {
      this.rough = false;
      this.roughness = 0;
      return;
    }
    this.phase += dt * Math.min(99, speed * 4.5);
    const texture = Math.sin(this.phase) + .45 * Math.sin(this.phase * .63) + .25 * Math.sin(this.phase * 1.72);
    this.roughness = amplitude * intensity * (this.rough ? texture : 1.5);
    this.rough = true;
  }

  lift(dt: number): void {
    this.normalForce = 0;
    this.road = this.roughness = this.joint = 0;
    this.rough = false;
    const travel = this.travel;
    this.body *= Math.exp(-12 * dt);
    this.hub = this.body - this.setup.droop + (travel + this.setup.droop) * Math.exp(-15 * dt);
    this.hubSpeed = this.bodySpeed = 0;
  }

  land(speed: number): void {
    this.hub = this.road;
    this.hubSpeed = 0;
    this.bodySpeed = -clamp(speed, 0, 12) * .52;
  }
}
