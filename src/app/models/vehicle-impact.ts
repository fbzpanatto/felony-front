import { CONFIG } from './constants';
import { clamp } from './utils';
import type { Vehicle } from './vehicle';
import { axleGrip, type VehicleDriveAdapter } from './vehicle-physics';
import { terrainGrip } from './vehicle-longitudinal';

const standard = { rotation: 0.48, steerLimit: 0.45, pushLimit: 3, grip: 0.65 };
const heavy = { rotation: 0.225, steerLimit: 0.6, pushLimit: 5, grip: 0.75 };

function response(v: Vehicle) {
  return v.spec.cls === 'heavy' ? heavy : standard;
}

export function impactMass(v: Vehicle): number {
  return v.mass + (v.trailer?.mass ?? v.tractor?.mass ?? 0);
}

export function inverseInertia(v: Vehicle): number {
  const size = 4 * v.halfLen * v.halfLen + v.spec.wid * v.spec.wid;
  return 12 * response(v).rotation / (impactMass(v) * size);
}

export function applyContactImpulse(v: Vehicle, nx: number, nz: number, impulse: number,
  spinDelta: number, approach: number | undefined): void {
  const body = v.tractor ?? v;
  const j = impulse * body.mass / impactMass(body);
  const previousSpeed = body.speed;
  body.applyImpulse(nx * j, nz * j, approach);
  body.spinRate = clamp(body.spinRate + spinDelta, -CONFIG.IMPACT_SPIN_MAX, CONFIG.IMPACT_SPIN_MAX);
  if (body.trailer) body.trailer.vel.copy(body.vel);
  const limits = response(body);
  const reversed = body.speed * previousSpeed <= 0 && Math.abs(body.speed) >= limits.pushLimit;
  if (reversed || Math.abs(body.spinRate) >= limits.steerLimit || body.push.lengthSq() >= limits.pushLimit ** 2) {
    body.impactRollingSpeed ??= previousSpeed;
  }
}

export function stepSpin(v: Vehicle, dt: number): void {
  if (!v.spinRate) return;
  v.angle += v.spinRate * dt;
  v.spinRate *= Math.exp(-CONFIG.IMPACT_SPIN_DAMP * dt);
  if (Math.abs(v.spinRate) < 0.02) v.spinRate = 0;
}

export function stepImpactSlide(v: Vehicle, dt: number, adapter?: VehicleDriveAdapter): number {
  v.driveForce = 0;
  const angle = v.angle;
  stepSpin(v, dt);
  const fx = Math.sin(v.angle), fz = Math.cos(v.angle);
  const forward = fx * v.vel.x + fz * v.vel.y;
  // Preserve existing rolling motion without restoring speed lost in the collision.
  const prior = v.impactRollingSpeed ?? 0;
  const rolling = clamp(forward, Math.min(0, prior), Math.max(0, prior));
  const contact = axleGrip(adapter?.road) * terrainGrip(adapter?.offroad ?? 0);
  const loss = 1 - Math.exp(-v.spec.grip * response(v).grip * contact * dt);
  v.vel.x -= (v.vel.x - fx * rolling) * loss;
  v.vel.y -= (v.vel.y - fz * rolling) * loss;
  const x = v.pos.x + v.vel.x * dt, z = v.pos.y + v.vel.y * dt;
  if (adapter?.canMove && !adapter.canMove(x, z, v.angle)) {
    v.angle = angle;
    v.vel.set(0, 0);
    v.spinRate = v.speed = v.lateral = 0;
    v.push.set(0, 0);
    v.impactRollingSpeed = null;
    return 0;
  }
  v.pos.set(x, z);
  v.speed = fx * v.vel.x + fz * v.vel.y;
  v.lateral = fz * v.vel.x - fx * v.vel.y;
  v.push.set(fz * v.lateral, -fx * v.lateral);
  const slip = v.speed - rolling;
  v.braking = contact > 0 && Math.abs(slip) >= 1;
  const sliding = slip * slip + v.lateral * v.lateral >= 1 || Math.abs(v.spinRate) >= response(v).steerLimit;
  v.impactRollingSpeed = sliding ? rolling : null;
  return v.vel.length() * dt;
}
