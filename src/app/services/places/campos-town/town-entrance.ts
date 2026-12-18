import { EDGE_INSET } from '../real-road/real-road';
import type { TownPack, TownSpan } from './town-pack';

const INBOUND = 229002366;
const OUTBOUND = 258848034;
const JOIN = 51.63;
const SLOPE = .70 / JOIN;

const RETURN = new Set([258848030, 266394060, 266394062, 229002360, 266394061, 266394063]);

export function entranceFlare(way: number, x: number): number {
  return RETURN.has(way) ? .85 * Math.min(1, Math.max(0, (-x - 10) / 12)) : 0;
}

// OSM joins the two one-way axes at the road centre, not at the lane centres.
export function entranceLane(way: number, distance: number, halfWidth: number, laneWidth: number) {
  if (way !== INBOUND && way !== OUTBOUND) return;
  const inbound = way === INBOUND;
  const length = (inbound ? 97.72 : 97.92) - JOIN;
  const t = (distance - JOIN) / length;
  if (t < 0 || t > 1) return;
  const start = .70 + (inbound ? 1 : -1) * halfWidth / 2;
  const end = inbound ? 6.85 : -8.63;
  const slope = inbound ? 1.45 / 7.98 : -.45 / 6.94;
  const x = start + (end - start) * t * t * (3 - 2 * t)
    + length * t * (1 - t) * ((1 - t) * SLOPE - t * slope);
  const startWidth = halfWidth + EDGE_INSET;
  const radius = (startWidth + (laneWidth - startWidth) * t*t*(3-2*t)) / 2;
  return { x, radius };
}

export function paintEntrance(ctx: CanvasRenderingContext2D, pack: TownPack, spans: Set<TownSpan>): void {
  const legs = [INBOUND, OUTBOUND].map(id => [...spans].filter(s => s.road === pack.manifest.roads[id]));
  if (legs.some(leg => !leg.length)) return;
  function edge(leg: TownSpan[], distance: number, side: number) {
    const s = leg.find(s => (distance + s.z) * (distance + s.z + s.dz) <= .00001)!;
    const t = (-distance - s.z) / s.dz;
    return s.x + s.dx * t - side * (s.radius + (s.endRadius - s.radius) * t - .18);
  }
  const right = (d: number) => edge(legs[0], d, 1);
  const left = (d: number) => edge(legs[1], d, -1);
  ctx.save();
  ctx.fillStyle = '#45494a';
  ctx.beginPath();
  for (let d = 49; d <= 73; d++) ctx.lineTo(right(d < JOIN ? JOIN : d) + .4, -d);
  for (let d = 73; d >= 49; d--) ctx.lineTo(left(d < JOIN ? JOIN : d) - .4, -d);
  ctx.fill();
  ctx.strokeStyle = '#f1bf50';
  ctx.lineWidth = .17;
  for (const [side, boundary] of [[1, right], [-1, left]] as const) {
    ctx.beginPath();
    ctx.moveTo(43 * SLOPE + side * .15, -43);
    ctx.lineTo(boundary(JOIN), -JOIN);
    for (let d = 52; d <= 107; d++) ctx.lineTo(boundary(d), -d);
    ctx.stroke();
    ctx.save();
    ctx.translate(boundary(83) + side * 2.85, -83);
    ctx.rotate(side === 1 ? .09 : Math.PI - .18);
    ctx.fillStyle = '#e7e3d6';
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(1.05, -.35);
    ctx.lineTo(.22, -.85);
    ctx.lineTo(.22, 3);
    ctx.lineTo(-.22, 3);
    ctx.lineTo(-.22, -.85);
    ctx.lineTo(-1.05, -.35);
    ctx.fill();
    ctx.restore();
  }
  ctx.beginPath();
  for (let d = 60; d <= 72; d += 2) {
    ctx.moveTo(left(d), -d);
    ctx.lineTo(right(d + 1), -d - 1);
  }
  ctx.stroke();
  ctx.restore();
}
