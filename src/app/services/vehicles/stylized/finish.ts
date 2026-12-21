export interface Finish {
  readonly roughness: number;
  readonly metalness: number;
  readonly envMapIntensity: number;
}

export const PAINT_FINISH: Finish = { roughness: 0.6, metalness: 0.08, envMapIntensity: 0.3 };
export const TRIM_FINISH: Finish = { roughness: 0.8, metalness: 0.05, envMapIntensity: 0.15 };
export const RIM_FINISH: Finish = { roughness: 0.5, metalness: 0.3, envMapIntensity: 0.3 };
export const TIRE_FINISH: Finish = { roughness: 0.9, metalness: 0, envMapIntensity: 0.1 };
export const GLASS_COLOR = 0x232b38;
export const GLASS_FINISH: Finish = { roughness: 0.3, metalness: 0, envMapIntensity: 0.45 };
export const PAINT_CHANNEL_CAP = 0xcc;
export const CLEARCOAT_ROUGHNESS_MIN = 0.38;

// Painted texels in tools/glb-bench/finish_map.py, with the runtime clearcoat floor.
export const GLB_PAINT_FINISH = {
  roughness: 0.42, metalness: 0.1, envMapIntensity: PAINT_FINISH.envMapIntensity,
  clearcoat: 1, clearcoatRoughness: CLEARCOAT_ROUGHNESS_MIN,
} as const;

export const PAINT_ROUGHNESS_RANGE = [0.55, 0.7] as const;
export const PAINT_METALNESS_MAX = 0.1;

export function paintFinish(roughness: number, metalness: number): Finish {
  return {
    roughness: Math.min(Math.max(roughness, PAINT_ROUGHNESS_RANGE[0]), PAINT_ROUGHNESS_RANGE[1]),
    metalness: Math.min(metalness, PAINT_METALNESS_MAX),
    envMapIntensity: PAINT_FINISH.envMapIntensity,
  };
}
