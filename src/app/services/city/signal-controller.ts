import { CONFIG } from '../../models/constants';

export type LightColor = 'red' | 'yellow' | 'green';

export interface SignalCtl {
  phase: number;
  start: number;
  t: number;
  lastDemand: number;
  ns: number;
  ew: number;
  nsAcc: number;
  ewAcc: number;
}

export const SIGNAL_PHASES: ReadonlyArray<{ end: number; ns: LightColor; ew: LightColor }> = [
  { end: 0.42, ns: 'green',  ew: 'red' },
  { end: 0.50, ns: 'yellow', ew: 'red' },
  { end: 0.55, ns: 'red',    ew: 'red' },
  { end: 0.88, ns: 'red',    ew: 'green' },
  { end: 0.95, ns: 'red',    ew: 'yellow' },
  { end: 1.00, ns: 'red',    ew: 'red' },
];

export function signalPhaseSpan(p: number): number {
  const P = SIGNAL_PHASES;
  return (P[p].end - (p === 0 ? 0 : P[p - 1].end)) * CONFIG.LIGHT_CYCLE;
}

function isGreen(p: number): boolean {
  const ph = SIGNAL_PHASES[p];
  return ph.ns === 'green' || ph.ew === 'green';
}

export function makeSignal(f: number, t: number): SignalCtl {
  const P = SIGNAL_PHASES;
  let p = 0;
  while (p < P.length - 1 && f >= P[p].end) p++;
  const start = t - (f - (p === 0 ? 0 : P[p - 1].end)) * CONFIG.LIGHT_CYCLE;
  return { phase: p, start, t, lastDemand: t, ns: 0, ew: 0, nsAcc: 0, ewAcc: 0 };
}

export function advanceSignal(c: SignalCtl, t: number, restOnGreen = false) {
  if (t <= c.t) return;
  c.ns = c.nsAcc; c.ew = c.ewAcc;
  c.nsAcc = 0; c.ewAcc = 0;
  c.t = t;
  const P = SIGNAL_PHASES;
  for (let guard = 0; guard < P.length; guard++) {
    const p = c.phase, el = t - c.start;
    if (isGreen(p)) {
      const nsGreen = P[p].ns === 'green';
      const own = (nsGreen ? c.ns : c.ew) > 0;
      const other = (nsGreen ? c.ew : c.ns) > 0 || (restOnGreen && !nsGreen && !own);
      if (own) c.lastDemand = t;
      if (restOnGreen && !other) break;
      const maxOut = el >= CONFIG.LIGHT_MAX_GREEN;
      const gapOut = el >= CONFIG.LIGHT_MIN_GREEN && other && t - c.lastDemand >= CONFIG.LIGHT_GAP_OUT;
      if (!maxOut && !gapOut) break;
      c.start = maxOut && !restOnGreen ? c.start + CONFIG.LIGHT_MAX_GREEN : t;
    } else {
      const span = signalPhaseSpan(p);
      if (el < span) break;
      c.start += span;
    }
    c.phase = (p + 1) % P.length;
    c.lastDemand = c.start;
  }
}
