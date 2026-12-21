import { CONFIG } from './constants';

const ROLL = CONFIG.ROLLING_RESIST;
const V100 = 100 / CONFIG.MS_TO_KMH;
const LAUNCH_SAMPLES = 32;
const MAX_CAR_KW_PER_TONNE = 210;

export function terminalSpeed(accel: number, vmax: number): number {
  return accel <= ROLL ? 0 : vmax * Math.sqrt(1 - ROLL / accel);
}

function launchTime(accel: number, top: number, transition: number): number {
  const drag = (accel * transition / top - ROLL) / (top * top);
  const dv = V100 / LAUNCH_SAMPLES;
  let time = 0;
  for (let i = 0; i < LAUNCH_SAMPLES; i++) {
    const v = (i + 0.5) * dv;
    const drive = accel * Math.min(1, transition / v);
    time += dv / (drive - drag * v * v - ROLL);
  }
  return time;
}

export function specificPower(accel: number, vmax: number, cls: string): number {
  const top = terminalSpeed(accel, vmax);
  if (top <= V100 || cls === 'heavy') return accel * top;
  const seconds = launchTime(accel, top, top);
  let low = top * ROLL / accel;
  let high = V100;
  for (let i = 0; i < 14; i++) {
    const mid = (low + high) * 0.5;
    if (launchTime(accel, top, mid) > seconds) low = mid;
    else high = mid;
  }
  const power = accel * high;
  return cls === 'car' ? Math.min(power, MAX_CAR_KW_PER_TONNE) : power;
}

export function driveAcceleration(launch: number, power: number, speed: number): number {
  return speed > 0 ? Math.min(launch, power / speed) : launch;
}

export function roadLoad(accel: number, vmax: number, power: number): number {
  const top = terminalSpeed(accel, vmax);
  if (!top) return accel / (vmax * vmax);
  return Math.max(0, driveAcceleration(accel, power, top) - ROLL) / (top * top);
}
