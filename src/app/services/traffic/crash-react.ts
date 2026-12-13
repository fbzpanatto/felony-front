import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { clamp, lerp } from '../../models/utils';

export type SpinState = 'none' | 'spinning' | 'ended';

export function spinKick(t: Vehicle, other: Vehicle, ix: number, iz: number, gain: number): void {
  const fx = Math.sin(t.angle), fz = Math.cos(t.angle);
  const rx = fz, rz = -fx;
  const dx = other.pos.x - t.pos.x, dz = other.pos.y - t.pos.y;
  const hw = t.spec.wid / 2;
  const along = clamp(dx * fx + dz * fz, -t.halfLen, t.halfLen);
  const side = clamp(dx * rx + dz * rz, -hw, hw);
  const jAlong = ix * fx + iz * fz, jSide = ix * rx + iz * rz;
  const inertia = t.mass * (4 * t.halfLen * t.halfLen + t.spec.wid * t.spec.wid) / 12;
  const dw = gain * (along * jSide - side * jAlong) / inertia;
  t.spinRate = clamp(t.spinRate + dw, -CONFIG.TRAFFIC_SPIN_MAX, CONFIG.TRAFFIC_SPIN_MAX);
}

export function crashReact(t: Vehicle, other: Vehicle, ix: number, iz: number, approach: number): void {
  spinKick(t, other, ix, iz, CONFIG.TRAFFIC_SPIN_GAIN);
  if (Math.abs(t.spinRate) > CONFIG.TRAFFIC_SPIN_SLIDE || Math.hypot(ix, iz) / t.mass > CONFIG.TRAFFIC_KNOCK_PUSH) {
    const fx = Math.sin(t.angle), fz = Math.cos(t.angle);
    t.push.x += fx * t.speed;
    t.push.y += fz * t.speed;
    t.speed = 0;
  }
  if (approach < CONFIG.TRAFFIC_SHAKEN_SPEED) return;
  t.shakenT = t.driver === 'nervous'
    ? CONFIG.TRAFFIC_SHAKEN_NERVOUS
    : lerp(CONFIG.TRAFFIC_SHAKEN_MIN, CONFIG.TRAFFIC_SHAKEN_MAX, Math.random());
  t.honkCd = 0.5;
}

export function stepSpin(t: Vehicle, dt: number): SpinState {
  if (t.spinRate === 0) return 'none';
  t.angle += t.spinRate * dt;
  t.spinRate *= Math.exp(-CONFIG.TRAFFIC_SPIN_DAMP * dt);
  if (Math.abs(t.spinRate) >= CONFIG.TRAFFIC_SPIN_STEER_OFF) return 'spinning';
  t.spinRate = 0;
  return 'ended';
}
