import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { AimPoint } from '../../traffic/car-step-motion';

export function pursuitBrake(car: Vehicle, grip: number): number {
  const nominal = car.spec.brake * 0.82;
  return Math.max(nominal * 0.35, nominal * grip + 9.81 * Math.min(0, car.roadGrade));
}

export function racingLine(car: Vehicle, turn: number, distance: number, look: number): number {
  if (!turn || distance > look + 14) return 0;
  const width = car.type === 'interceptor-c5' ? 0.38 : car.type === 'swat' ? 0.18 : 0.28;
  const phase = distance - look;
  const outside = clamp(phase / 7, 0, 1) * clamp((14 - phase) / 7, 0, 1);
  const inside = clamp(1 - Math.abs(phase) / 6, 0, 1);
  return clamp(turn * 30, -1, 1) * width * (outside - inside);
}

export function leadTurn(player: Vehicle, seconds: number, aim: AimPoint): void {
  if (player.speed < 5 || Math.abs(player.steer) < 0.015 || seconds <= 0) return;
  const yaw = player.speed * Math.tan(player.steer) / player.wheelbase;
  const limit = Math.min(1, 9.81 * player.spec.maxLateralG / player.speed);
  const arc = clamp(yaw, -limit, limit) * seconds;
  const forward = seconds * (1 - arc * arc / 6);
  const side = seconds * arc * (0.5 - arc * arc / 24);
  aim.x = player.pos.x + player.vel.x * forward + player.vel.y * side;
  aim.z = player.pos.y + player.vel.y * forward - player.vel.x * side;
}

export function slideRecovery(car: Vehicle): number {
  if (car.speed < 6 || car.driftSpinT > 0 || Math.abs(car.lateral) < 2) return 0;
  return Math.sign(car.slipAngle) * clamp((Math.abs(car.slipAngle) - 0.14) * 2, 0, 0.6);
}

export function corridorOffset(left: number, right: number, preferred: number, inset: number): number {
  const mid = (left + right) * 0.5;
  const margin = Math.min((right - left) * 0.5, Math.max(inset, 1.2));
  return preferred === 0 ? mid : clamp(preferred, left + margin, right - margin);
}

export function pressureSpeed(c: Vehicle, player: Vehicle, distance: number, grip: number, cap: number): number {
  const along = Math.max(0, player.vel.x * Math.sin(c.angle) + player.vel.y * Math.cos(c.angle));
  const gap = distance - c.halfLen - player.halfLen;
  const closing = Math.max(0, c.speed - along);
  const buffer = 0.85 + along * 0.18 + closing * 0.16;
  const brake = pursuitBrake(c, grip);
  const safe = Math.sqrt(along * along + 2 * brake * Math.max(0, gap - 0.6 - closing * 0.15));
  return clamp(along + (gap - buffer) * 1.15, 0, Math.min(safe, cap));
}
