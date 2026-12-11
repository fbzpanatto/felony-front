const INTEGRATED_RATIO_CAP = 0.75;

export function renderRatioCap(renderer: string): number {
  const integrated = /intel/i.test(renderer) && !/arc\(tm\) a\d/i.test(renderer);
  return integrated ? INTEGRATED_RATIO_CAP : Infinity;
}
