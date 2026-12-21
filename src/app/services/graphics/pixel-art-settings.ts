export interface PixelArtSettings {
  readonly general: number;
  readonly asphalt: number;
  readonly foliage: number;
}

export const ORIGINAL: PixelArtSettings = { general: 100, asphalt: 100, foliage: 100 };
export const REFINED: PixelArtSettings = { general: 100, asphalt: 85, foliage: 65 };
