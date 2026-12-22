import type { TrackPack } from '../../services/challenges/circuit/circuit-pack';

export function circuitProfile(track: TrackPack) {
  const min = Math.min(...track.y), max = Math.max(...track.y);
  const x = track.centre.map(([, z]) => -z);
  const y = track.centre.map(([east]) => east);
  const width = Math.max(...x) - Math.min(...x);
  const height = Math.max(...y) - Math.min(...y);
  const plan: string[] = [], elevation: string[] = [];
  const altitude = (i: number) => (80 - 76 * (track.y[i] - min) / Math.max(1, max - min)).toFixed(1);
  for (let i = 0; i < x.length; i += 6) {
    plan.push(Math.round(x[i]) + ',' + Math.round(y[i]));
    elevation.push((320 * i / x.length).toFixed(1) + ',' + altitude(i));
  }
  elevation.push('320,' + altitude(0));
  return {
    km: (track.length / 1000).toFixed(2).replace('.', ','),
    viewBox: [Math.min(...x) - 30, Math.min(...y) - 30, width + 60, height + 60].join(' '),
    path: 'M' + plan.join(' ') + 'Z',
    finish: { x: x[0], y: y[0] },
    elevation: 'M' + elevation.join(' '),
    low: Math.round(track.altitude + min),
    high: Math.round(track.altitude + max),
  };
}
