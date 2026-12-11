import { Object3D, Vector3, Vector4 } from 'three';
import { CITY_TILE_RADIUS, TILE_DEPTH_M, TILE_WIDTH_M } from '../../models/world-descriptor';
import { RESIDENT_RADIUS } from '../city/street-tile-stream';

const GRID_M = 4800;
const TRIGGER_M = 2800;

export interface RenderOrigin { x: number; z: number }

export const renderOrigin: RenderOrigin = { x: 0, z: 0 };

export const worldOriginUniform = { value: new Vector4() };

// O stays 0 while any city tile can be resident, so city frames stay byte-identical.
export const HOME_TILES = CITY_TILE_RADIUS + RESIDENT_RADIUS + 1;

// Scene-child lights take their direction from world position, so it must cancel the scene offset.
export function pinLightToWorld(light: Object3D, base: Vector3, origin: RenderOrigin): void {
  light.position.set(base.x + origin.x, base.y, base.z + origin.z);
}

const snap = (value: number): number => Math.round(value / GRID_M) * GRID_M;
const nearHome = (px: number, pz: number): boolean =>
  Math.abs(Math.round(px / TILE_WIDTH_M)) <= HOME_TILES && Math.abs(Math.round(pz / TILE_DEPTH_M)) <= HOME_TILES;

export function followOrigin(origin: RenderOrigin, px: number, pz: number): boolean {
  if (nearHome(px, pz)) {
    if (origin.x === 0 && origin.z === 0) return false;
    origin.x = 0;
    origin.z = 0;
    return true;
  }
  if (Math.max(Math.abs(px - origin.x), Math.abs(pz - origin.z)) <= TRIGGER_M) return false;
  origin.x = snap(px);
  origin.z = snap(pz);
  return true;
}
