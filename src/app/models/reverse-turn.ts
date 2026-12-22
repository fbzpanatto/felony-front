import { CONFIG } from './constants';
import { clamp } from './utils';
import type { Vehicle } from './vehicle';
import { axleGrip, rollingResistance, terrainDrag, terrainGrip, type VehicleControls, type VehicleDriveAdapter } from './vehicle-physics';

const MIN_REVERSE = 20 / 3.6;

export class ReverseTurn {
  private held = false;
  private direction = 0;
  private rotation = 0;
  private rate = 0;
  private agility = 0;
  private catchRate = 0;

  reset(): void {
    this.held = false;
    this.direction = 0;
  }

  engage(car: Vehicle, ctl: VehicleControls): boolean {
    const pressed = ctl.handbrake && !this.held;
    this.held = ctl.handbrake;
    if (car.role !== 'player' || !car.alive || car.trailer || !car.usesDriftBrake || car.driftBlocked ||
        car.traumaTimer > 0 || car.drifting || car.driftSpinT > 0 || car.driftKickT > 0) {
      this.direction = 0;
      return false;
    }
    if (this.direction) return true;
    if (!pressed || car.speed > -MIN_REVERSE || Math.abs(ctl.steer) < .35) return false;
    const backward = -car.vel.x * Math.sin(car.angle) - car.vel.y * Math.cos(car.angle);
    if (backward < MIN_REVERSE - .1) return false;

    const spec = car.spec;
    this.direction = -Math.sign(ctl.steer);
    this.rotation = this.catchRate = 0;
    this.agility = clamp(2.8 / car.wheelbase * Math.sqrt(spec.steerRate / 4) *
      Math.sqrt(1.35 / spec.mass), .72, 1.25);
    const launch = clamp(backward / 9, .55, 1.35);
    this.rate = this.agility * (1.9 + 1.55 * launch) * Math.abs(ctl.steer);
    return true;
  }

  step(car: Vehicle, ctl: VehicleControls, dt: number, grade: number, offroad: number, adapter?: VehicleDriveAdapter): number {
    const speed = car.vel.length();
    const road = adapter?.road;
    const base = terrainGrip(offroad) * (car.gutter?.grip ?? 1);
    const grip = base * axleGrip(road);
    const spec = car.spec;
    const steering = -this.direction * ctl.steer;
    const catching = this.rotation > Math.PI - .85;
    const torque = catching ? 0 : (road?.frontGrip ?? 1) * this.agility * Math.min(1, speed / MIN_REVERSE) * (1.4 + 3.2 * steering);
    if (catching && !this.catchRate) this.catchRate = this.rate;
    const damping = catching ? (.65 + .83 * this.catchRate) * (1 + .27 * ctl.throttle - .4 * steering)
      : .58 + .45 * grip + Math.max(0, -steering) * 2;
    this.rate = (this.rate + torque * dt) * Math.exp(-damping * dt);
    const turn = this.rate * dt;
    const angle = car.angle + this.direction * turn;
    const fx = Math.sin(angle), fz = Math.cos(angle);

    // Project existing momentum onto the rotating axes so crossing 90 degrees never flips velocity.
    const drag = rollingResistance(speed) + terrainDrag(offroad, spec.offroadMult, speed) + (road?.drag ?? 0);
    const keep = Math.max(0, 1 - dt * drag / Math.max(speed, .01));
    const forward = (car.vel.x * fx + car.vel.y * fz) * keep;
    const lateral = (car.vel.x * fz - car.vel.y * fx) * keep;
    const recovery = clamp((this.rotation - 2.5) / .65, 0, 1);
    const friction = (spec.driftGrip * .22 + recovery ** 2 * spec.grip) * grip;
    const side = lateral * Math.exp(-friction * dt) + ((car.gutter?.lateral ?? 0) + (road?.lateral ?? 0)) * dt;
    const brake = Math.min(Math.max(0, forward), ctl.brake * spec.brake * grip * dt);
    const thrust = ctl.throttle * spec.accel * base * (road?.driveGrip ?? 1);
    const along = forward - brake + (thrust - 9.81 * grade + (car.gutter?.longitudinal ?? 0)) * dt;
    const vx = fx * along + fz * side, vz = fz * along - fx * side;
    const x = car.pos.x + vx * dt, z = car.pos.y + vz * dt;
    if (adapter?.canMove && !adapter.canMove(x, z, angle)) {
      this.direction = 0;
      return 0;
    }
    car.angle = angle;
    car.pos.set(x, z);
    car.vel.set(vx, vz);
    car.speed = along;
    car.lateral = side;
    car.braking = brake > 0;
    car.steer += clamp(ctl.steer * spec.steerMax - car.steer, -spec.steerRate * dt, spec.steerRate * dt);
    this.rotation += turn;
    if (this.rate < .45 || this.rotation > Math.PI + .38 || speed < 1) this.direction = 0;
    return car.vel.length() * dt;
  }
}
