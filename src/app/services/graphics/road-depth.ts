// Ground effects must share the pavement bias, which varies with zoom and slope.
export const ROAD_DEPTH = {
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -2,
} as const;
