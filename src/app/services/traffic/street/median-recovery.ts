import type { Vehicle } from '../../../models/vehicle';
import type { VehicleDriveAdapter } from '../../../models/vehicle-physics';
import { VERT_GATE } from '../scan-passes';
import type { SensorContext, TrafficSensors } from '../sensors';

export class MedianRecovery {
  private elapsed = 0;
  private startX = 0;
  private startZ = 0;
  private remaining = 0;
  private yields = false;
  private readonly controls = { throttle: 0, brake: 1, reverseThrottle: 0, steer: 0, handbrake: false };

  reset(): void {
    this.elapsed = this.remaining = 0;
    this.yields = false;
  }

  observe(car: Vehicle, nx: number, nz: number, dt: number): void {
    if (this.remaining > 0) {
      if ((nx || nz) && nx*Math.sin(car.angle) + nz*Math.cos(car.angle) > .2) this.reset();
      return;
    }
    if (this.elapsed > 0) {
      this.elapsed += dt;
      if (this.elapsed > 1.5 || (car.pos.x - this.startX)**2 + (car.pos.y - this.startZ)**2 > .36) this.elapsed = 0;
    }
    if ((!nx && !nz) || nx*Math.sin(car.angle) + nz*Math.cos(car.angle) >= -.5 || Math.abs(car.speed) > 1.5) return;
    if (!this.elapsed) {
      this.startX = car.pos.x;
      this.startZ = car.pos.y;
      this.elapsed = dt;
    } else if (this.elapsed >= .4) {
      this.elapsed = 0;
      this.remaining = Math.min(3, car.wheelbase * .85);
      this.yields = false;
    }
  }

  get active(): boolean { return this.remaining > 0; }

  backUp(car: Vehicle, metres: number, sensors: TrafficSensors, ctx: SensorContext): void {
    const room = Math.min(3, metres);
    if (this.remaining > 0 || this.blockedBehind(car, room, sensors, ctx)) return;
    this.remaining = room;
    this.yields = true;
  }

  step(car: Vehicle, fx: number, fz: number, dt: number, sensors: TrafficSensors,
    ctx: SensorContext, terrain: VehicleDriveAdapter): boolean {
    if (this.remaining <= 0) return false;
    if (this.blockedBehind(car, this.remaining, sensors, ctx)) {
      if (this.yields) {
        this.reset();
        return false;
      }
      car.speed = 0;
      car.vel.set(0, 0);
      car.braking = true;
      return true;
    }

    const ctl = this.controls, x = Math.sin(car.angle), z = Math.cos(car.angle);
    ctl.steer = Math.max(-1, Math.min(1, (x*fz - z*fx)*2));
    ctl.reverseThrottle = Math.min(.4, Math.max(0, ((2 + car.speed)/dt - 9.81*car.roadGrade)/car.spec.accel));
    car.step(dt, ctl, true, car.roadGrade, terrain);
    this.remaining -= Math.max(0, -car.speed)*dt;
    return true;
  }

  private blockedBehind(car: Vehicle, room: number, sensors: TrafficSensors, ctx: SensorContext): boolean {
    const x = Math.sin(car.angle), z = Math.cos(car.angle);
    sensors.fillNeighbors(car.pos.x, car.pos.y, 20, ctx);
    for (const other of sensors.neighbors) {
      if (other === car || Math.abs(car.roadY - other.roadY) > VERT_GATE) continue;
      const dx = car.pos.x - other.pos.x, dz = car.pos.y - other.pos.y;
      const back = dx*x + dz*z;
      if (back <= 0 || back > car.halfLen + other.halfLen + room + .5) continue;
      const side = Math.abs(dx*z - dz*x);
      const cross = Math.abs(Math.sin(other.angle - car.angle));
      if (side <= car.radius + other.radius + other.halfLen*cross + .5) return true;
    }
    return false;
  }
}
