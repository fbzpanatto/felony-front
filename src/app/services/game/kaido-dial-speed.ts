const RISE_SECONDS = 0.9;

export function kaidoDialSpeed(shown: number, previous: number, speed: number, dt: number): number {
  if (speed < previous) return shown * speed / previous;
  return shown + (speed - shown) * -Math.expm1(-dt / (speed > previous ? RISE_SECONDS : 0.32));
}
