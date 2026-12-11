/**
 * Ground levels of the city, in metres above the road surface (y = 0).
 * Builders take the sidewalk top from here instead of repeating its value.
 */

/** Sidewalk and lot paving top (Porto Norte curb, 0.15 m at pilot scale): low enough for cars to climb. */
export const SIDEWALK_H = 0.2;

/** Lot paint (lawns, plazas, markings) floats this far above the paving to avoid z-fighting at camera distance. */
export const PAINT_LIFT = 0.03;

/** Top of lot paint laid on the sidewalk level. */
export const SIDEWALK_PAINT_Y = SIDEWALK_H + PAINT_LIFT;
