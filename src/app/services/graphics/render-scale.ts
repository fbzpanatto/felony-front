const INTEGRATED_RATIO_CAP = 0.75;
const MAX_RENDER_PIXELS = 1920 * 1080;

export function cappedPixelRatio(width: number, height: number, ratio: number): number {
  return Math.min(ratio, Math.sqrt(MAX_RENDER_PIXELS / (width * height)));
}

export function renderRatioCap(renderer: string): number {
  const integrated = /intel/i.test(renderer) && !/arc\(tm\) a\d/i.test(renderer);
  return integrated ? INTEGRATED_RATIO_CAP : Infinity;
}
