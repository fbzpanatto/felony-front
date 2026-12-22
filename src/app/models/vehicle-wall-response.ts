import type { Vector2 } from 'three';
import { CONFIG } from './constants';
import { clamp } from './utils';
import type { Vehicle } from './vehicle';

export function applyWallResponse(vehicle: Vehicle, n: Vector2, dt: number, slide: boolean, impact: number, firstTouch: boolean): void {
  const pn = vehicle.push.x * n.x + vehicle.push.y * n.y;
  if (pn < 0) {
    vehicle.push.x -= pn * n.x;
    vehicle.push.y -= pn * n.y;
  }

  const tx = -n.y;
  const tz = n.x;
  let vt = vehicle.vel.x * tx + vehicle.vel.y * tz;
  const grazing = slide && Math.abs(vt) > impact;
  const velMag = slide ? Math.hypot(vehicle.vel.x, vehicle.vel.y) : 0;
  if (grazing) alignToWall(vehicle, tx, tz, dt, Math.abs(vt) * dt);

  if (firstTouch) {
    const e = slide ? 0 : 0.685 * Math.exp(-0.1677 * impact);
    const jn = (1 + e) * impact;
    let loss = Math.min(Math.abs(vt), CONFIG.WALL_FRICTION * jn);
    if (grazing) loss *= impact / Math.abs(vt);
    if (slide) loss = Math.min(loss, Math.abs(vt) * (1 - CONFIG.WALL_GRAZE_KEEP));
    vt -= Math.sign(vt) * loss;

    vehicle.vel.x = n.x * (e * impact) + tx * vt;
    vehicle.vel.y = n.y * (e * impact) + tz * vt;
  } else {
    const drag = slide && velMag > 1e-6 ? CONFIG.WALL_DRAG * impact / velMag : CONFIG.WALL_DRAG;
    if (slide) vt *= Math.exp(-drag * dt);
    else vehicle.speed *= Math.exp(-drag * dt);
    vehicle.vel.x = tx * vt;
    vehicle.vel.y = tz * vt;
  }

  if (slide || firstTouch) {
    const fx = Math.sin(vehicle.angle), fz = Math.cos(vehicle.angle);
    const along = vehicle.vel.x * fx + vehicle.vel.y * fz;
    vehicle.speed = clamp(along, -vehicle.spec.maxSpeed * CONFIG.REVERSE_MAX, vehicle.spec.maxSpeed);
    vehicle.lateral = vehicle.vel.x * fz - vehicle.vel.y * fx;
  }
}

function alignToWall(vehicle: Vehicle, tx: number, tz: number, dt: number, travel: number): void {
  const fx = Math.sin(vehicle.angle);
  const fz = Math.cos(vehicle.angle);
  const turn = (tx * fz - tz * fx) * Math.sign(tx * fx + tz * fz) * Math.min(1, CONFIG.WALL_ALIGN * dt);
  const limit = travel / vehicle.halfLen;
  vehicle.angle += clamp(turn, -limit, limit);
}
