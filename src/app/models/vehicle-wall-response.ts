import type { Vector2 } from 'three';
import { CONFIG } from './constants';
import { clamp } from './utils';
import type { Vehicle } from './vehicle';

/** Seconds a wall touch stays open. A full timer after a tick means the body is on the wall now. */
export const WALL_CONTACT_TIME = 0.12;
const FULL_COST_SPEED = 10;
/** Share of sideways speed that counts as a full slide; a car that grips keeps its own heading. */
const SLIDE_FLANK = 0.3;

export type WallSurface = Readonly<typeof CONFIG.WALL_SURFACES.solid>;

/**
 * With a `surface` the car slides along the wall and pays for it; without one it takes the plain traffic bounce.
 * Returns the turn, in radians, that a hit on the tail still has to give the body to leave it in line with the wall.
 */
export function applyWallResponse(vehicle: Vehicle, n: Vector2, dt: number, surface: WallSurface | undefined, impact: number, firstTouch: boolean): number {
  const pn = vehicle.push.x * n.x + vehicle.push.y * n.y;
  if (pn < 0) {
    vehicle.push.x -= pn * n.x;
    vehicle.push.y -= pn * n.y;
  }

  const tx = -n.y;
  const tz = n.x;
  let vt = vehicle.vel.x * tx + vehicle.vel.y * tz;
  let rebound = 0;
  let swing = 0;

  if (surface) {
    const speed = Math.max(1, Math.hypot(vehicle.vel.x, vehicle.vel.y));
    const flank = Math.abs(vehicle.lateral) / speed;
    const pace = Math.min(1, Math.abs(vt) / FULL_COST_SPEED);
    if (Math.abs(vt) > impact) {
      alignToWall(vehicle, tx, tz, surface.align * dt, Math.abs(vt) * dt);
      const tail = Math.sin(vehicle.angle) * n.x + Math.cos(vehicle.angle) * n.y > 0;
      if (firstTouch && tail) swing = turnToWall(vehicle, tx, tz) * pace * Math.min(1, flank / SLIDE_FLANK) * Math.min(1, impact / surface.soft);
    }
    const loss = firstTouch
      ? Math.min(Math.abs(vt) * (1 - surface.keep), (surface.hit + surface.slam * flank) * impact * Math.min(1, impact / surface.soft))
      : Math.min(Math.abs(vt), surface.scrape * impact);
    // A car manoeuvring against a wall must not stick to it: the cost fades out below this slide speed.
    vt -= Math.sign(vt) * loss * pace;
  } else if (firstTouch) {
    rebound = 0.685 * Math.exp(-0.1677 * impact) * impact;
    vt -= Math.sign(vt) * Math.min(Math.abs(vt), CONFIG.WALL_FRICTION * (rebound + impact));
  } else {
    vehicle.speed *= Math.exp(-CONFIG.WALL_DRAG * dt);
  }

  vehicle.vel.x = n.x * rebound + tx * vt;
  vehicle.vel.y = n.y * rebound + tz * vt;
  if (!surface && !firstTouch) return 0;

  const fx = Math.sin(vehicle.angle), fz = Math.cos(vehicle.angle);
  const forward = vehicle.vel.x * fx + vehicle.vel.y * fz;
  // In a slide `speed` is the whole velocity; the forward part alone would brake the car on a light touch.
  const sliding = vehicle.drifting || vehicle.driftSpinT > 0;
  const along = sliding ? Math.sign(forward) * Math.hypot(vehicle.vel.x, vehicle.vel.y) : forward;
  vehicle.speed = clamp(along, -vehicle.spec.maxSpeed * CONFIG.REVERSE_MAX, vehicle.spec.maxSpeed);
  vehicle.lateral = vehicle.vel.x * fz - vehicle.vel.y * fx;
  return swing;
}

/** Sine of the angle between the body and the nearest direction along the wall. */
function turnToWall(vehicle: Vehicle, tx: number, tz: number): number {
  const fx = Math.sin(vehicle.angle);
  const fz = Math.cos(vehicle.angle);
  return (tx * fz - tz * fx) * Math.sign(tx * fx + tz * fz);
}

function alignToWall(vehicle: Vehicle, tx: number, tz: number, rate: number, travel: number): void {
  const turn = turnToWall(vehicle, tx, tz) * Math.min(1, rate);
  const limit = travel / vehicle.halfLen;
  vehicle.angle += clamp(turn, -limit, limit);
}
