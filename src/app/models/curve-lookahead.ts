// For a short arc the chord cuts inside the curve by about curvature * length² / 8.
export function curveLookahead(look: number, curvature: number, clearance: number): number {
  if (!curvature) return look;
  return Math.min(look, Math.max(4, Math.sqrt(8 * clearance / Math.abs(curvature))));
}
