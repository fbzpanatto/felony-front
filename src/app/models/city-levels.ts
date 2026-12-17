import { SIDEWALK_H } from './street-config';

export { SIDEWALK_H } from './street-config';

/** Lot paint (lawns, plazas, markings) floats this far above the paving to avoid z-fighting at camera distance. */
export const PAINT_LIFT = 0.03;

/** Top of lot paint laid on the sidewalk level. */
export const SIDEWALK_PAINT_Y = SIDEWALK_H + PAINT_LIFT;
