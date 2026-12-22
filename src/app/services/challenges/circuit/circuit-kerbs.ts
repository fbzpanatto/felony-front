import { MathUtils } from 'three';
import type { Span } from './circuit-pack';
import type { Strip } from './circuit-track';

export const kerbProfile = [[0, 0], [.24, .048], [.82, .055], [1, 0]] as const;
export const STRIPE_LENGTH = 1.32;

export function apronWidths(edge: readonly number[], wall: readonly (number | null)[], kerb: Float32Array) {
  return Float64Array.from(edge, (offset, i) => {
    const gap = (wall[i] ?? offset) - offset;
    return gap === 0 ? .08 : Math.max(kerb[i] + .24, Math.min(2.15, gap + .18));
  });
}

export function edgeDistances(track: Strip, side: 'left' | 'right') {
  const distance = new Float64Array(track.segments + 1);
  const sign = side === 'left' ? 1 : -1;
  let prev = track.point(0, sign * track[side][0]);
  for (let k = 1; k <= track.segments; k++) {
    const i = k % track.segments;
    const p = track.point(i, sign * track[side][i]);
    distance[k] = distance[k - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    prev = p;
  }
  return distance;
}

export function kerbSections(spans: readonly Span[], step: number, count: number) {
  const width = new Float32Array(count), lift = new Float32Array(count);
  for (const span of spans) {
    const a = Math.round(span.from / step), b = Math.round(span.to / step);
    const end = b > a ? b : b + count;
    for (let k = a; k <= end; k++) {
      width[k % count] = span.width;
      lift[k % count] = MathUtils.smoothstep(Math.min(k - a, end - k) * step, 0, 4);
    }
  }
  return { width, lift };
}

export function kerbHeight(section: ReturnType<typeof kerbSections>, i: number, j: number, t: number, outside: number): number {
  if (outside <= 0 || outside >= 2) return 0;
  const { width, lift } = section;
  const w = width[i] || width[j];
  if (outside >= w) return 0;
  const u = outside / w;
  for (let k = 1; k < kerbProfile.length; k++) {
    const [start, low] = kerbProfile[k - 1], [end, high] = kerbProfile[k];
    if (u > end) continue;
    return MathUtils.lerp(lift[i], lift[j], t) * MathUtils.lerp(low, high, (u - start) / (end - start));
  }
  return 0;
}
