import { STREET_CONFIG } from './street-config';

const WHEELBASE = 4.1;
const FIFTH_WHEEL_AHEAD = 0.30;
const KINGPIN_INSET = 1.8;
const TRAILER_AXLE_FROM_REAR = 1.5;
const TRAILER_AXLE_PITCH = 1.32;
export const NOSE_INSET = 0.60;
export const HITCH_LIMIT = 1.4;
export const SEMI_TRAILER_LEN = 12.0;

export function truckFrontAxle(length: number): number {
  return length * STREET_CONFIG.WHEELBASE_RATIO / 2;
}

const truckLength = STREET_CONFIG.VEHICLES.truck.len;
const cabOverhang = truckLength / 2 - NOSE_INSET - truckFrontAxle(truckLength);
export const SEMI_FRONT_AXLE = STREET_CONFIG.VEHICLES.semi.len / 2 - NOSE_INSET - cabOverhang;
export const SEMI_REAR_AXLE = SEMI_FRONT_AXLE - WHEELBASE;
export const SEMI_FIFTH_Z = SEMI_REAR_AXLE + FIFTH_WHEEL_AHEAD;
export const SEMI_KINGPIN_Z = SEMI_TRAILER_LEN / 2 - KINGPIN_INSET;
const axle0 = -SEMI_TRAILER_LEN / 2 + TRAILER_AXLE_FROM_REAR;
export const SEMI_TRAILER_AXLES = [axle0, axle0 + TRAILER_AXLE_PITCH] as const;
export const SEMI_TRAILER_AXLE_Z = axle0 + TRAILER_AXLE_PITCH / 2;
