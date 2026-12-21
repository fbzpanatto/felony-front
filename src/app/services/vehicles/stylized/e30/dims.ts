import { CONFIG } from '../../../../models/constants';
import { StylizedRigSpec, StylizedWheelSlot } from '../types';

export const E30_SPEC: StylizedRigSpec = { len: CONFIG.VEHICLES.bavarian.len, wid: CONFIG.VEHICLES.bavarian.wid, hgt: CONFIG.VEHICLES.bavarian.hgt };
export const SCALE = E30_SPEC.len / 4.325;
export const TIRE_RADIUS = E30_SPEC.hgt * 0.25034;
export const TIRE_WIDTH = 0.205 * SCALE;
export const WHEELBASE = E30_SPEC.len * 0.58395;
const OVERHANG = (E30_SPEC.len - WHEELBASE) / 2;
export const FRONT_AXLE = E30_SPEC.len / 2 - OVERHANG;
export const REAR_AXLE = FRONT_AXLE - WHEELBASE;
export const HUB_Y = TIRE_RADIUS;
export const ARCH_R = TIRE_RADIUS + 0.055;
export const BOTTOM = 0.23;
export const FRONT = 2.245;
export const REAR = -2.235;
export const COWL = 1.05;
export const ROOF_FRONT = 0.15;
export const ROOF_REAR = -0.80;
export const HATCH_BASE = -1.42;
export const HOOD_BEVEL = 0.06;
export const capReach = (end: number): number => end > 0 ? 2.337 : 2.364;
export const E30_SLOTS: readonly StylizedWheelSlot[] = [FRONT_AXLE, REAR_AXLE].flatMap((z, i) => [-1, 1].map((side) => ({
  x: side * E30_SPEC.wid * 0.4085, y: HUB_Y, z, r: TIRE_RADIUS, w: TIRE_WIDTH, front: i === 0,
})));
