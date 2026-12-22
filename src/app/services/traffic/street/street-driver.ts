import { CONFIG } from '../../../models/constants';
import { clamp } from '../../../models/utils';
import type { Vehicle } from '../../../models/vehicle';
import type { VehicleControls, VehicleDriveAdapter } from '../../../models/vehicle-physics';
import type { AimPoint } from '../car-step-motion';
import type { StreetPath } from './lane-graph';

export { swingAt } from './turn-swing';

export function steeringLook(car: Vehicle): number {
  return Math.max(3, car.wheelbase * .85) + Math.max(0, car.speed) * .48;
}

export function holdStop(car: Vehicle, target: number, terrain: VehicleDriveAdapter): void {
  if (target !== 0 || !terrain.road?.brakeGrip || Math.abs(car.speed) >= .4 || car.groundSpeed() >= .4) return;
  car.speed = 0;
  car.vel.set(0,0);
}

export function driveTo(car: Vehicle, aim: AimPoint, speed: number, dt: number, controls: VehicleControls,
  terrain: VehicleDriveAdapter): void {
  const dx = aim.x-car.pos.x, dz = aim.z-car.pos.y;
  const lateral = dx*Math.cos(car.angle)-dz*Math.sin(car.angle);
  const curvature = 2*lateral/Math.max(1, dx*dx+dz*dz);
  const fade = 1-CONFIG.STEER_SPEED_FADE*Math.pow(clamp(Math.abs(car.speed)/car.spec.maxSpeed,0,1), CONFIG.STEER_SPEED_CURVE);
  controls.steer = clamp(Math.atan(car.wheelbase*curvature)/(car.spec.steerMax*fade),-1,1);
  const correction = (speed-car.speed)/dt + 9.81*car.roadGrade;
  controls.throttle = clamp(correction/car.spec.accel,0,1);
  controls.brake = car.speed > 0 ? clamp(-correction/car.spec.brake,0,1) : 0;
  car.step(dt,controls,true,car.roadGrade,terrain);
  if (Math.abs(car.speed) < .01) holdStop(car,speed,terrain);
}

export function routeProgress(car: Vehicle, path: StreetPath, k: number, s: number, dt: number): number {
  const along = (car.pos.x-path.xs[k])*path.fx[k]+(car.pos.y-path.zs[k])*path.fz[k];
  return clamp(path.cum[k]+along-s,0,Math.max(0,car.speed)*dt*1.5);
}
