import { gamepad } from '../game/gamepad';
import { CONFIG } from '../../models/constants';
export interface Rect { x: number; z: number; w: number; d: number }
export interface Fixture extends Rect { model: string; turn?: number; lightBounds?: readonly [number,number,number,number] }
export interface FloorPlan {
  kit: string;
  width: number;
  depth: number;
  entryX: number;
  walls: readonly Rect[];
  furniture: readonly Fixture[];
  floors: readonly (Rect & { finish: 'rug' | 'stone' | 'tile' | 'mat'; color: number })[];
}

export function free(plan: FloorPlan, x: number, z: number): boolean {
  const radius = .27;
  if (Math.abs(x) > plan.width/2-radius || Math.abs(z) > plan.depth/2-radius) return false;
  for (const list of [plan.walls, plan.furniture]) {
    for (const item of list) {
      if (item.w && Math.abs(x-item.x) < item.w/2+radius && Math.abs(z-item.z) < item.d/2+radius) return false;
    }
  }
  return true;
}

export function walk(plan: FloorPlan, pos: { x: number; z: number }, dx: number, dz: number): void {
  const steps = Math.ceil(Math.hypot(dx,dz)/.12);
  for (let i=0; i<steps; i++) {
    if (free(plan,pos.x+dx/steps,pos.z)) pos.x += dx/steps;
    if (free(plan,pos.x,pos.z+dz/steps)) pos.z += dz/steps;
  }
}

export function walkIndoors(plan: FloorPlan, pos: { x: number; z: number }, dt: number, keys: Record<string,boolean>): number {
  if (dt <= 0) return 0;
  const dx = Number(!!(keys['KeyD'] || keys['ArrowRight'])) - Number(!!(keys['KeyA'] || keys['ArrowLeft'])) + gamepad.move.x;
  const dz = Number(!!(keys['KeyS'] || keys['ArrowDown'])) - Number(!!(keys['KeyW'] || keys['ArrowUp'])) + gamepad.move.y;
  if (!dx && !dz) return 0;
  const { x,z } = pos;
  const step = dt * CONFIG.FOOT_SPEED / Math.max(1, Math.hypot(dx,dz));
  walk(plan,pos,dx*step,dz*step);
  return Math.min(CONFIG.FOOT_SPEED, Math.hypot(pos.x-x,pos.z-z)/dt);
}
