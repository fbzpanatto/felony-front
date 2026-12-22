import { MathUtils } from 'three';
import type { TownManifest, TownSpan } from './town-pack';

type Approach = TownSpan & { radius: number; endRadius: number };
const RUN = 40;

// Follow the side street only up to its next junction, even across a tile seam.
export function widenTurns(connections: ReadonlyMap<number, Approach[]>, edge: number) {
  for (const [junction, arms] of connections) {
    if (arms.length < 3 || arms.filter(s => s.road.lanes === 4).length !== 2) continue;
    const limit = arms.find(s => s.road.lanes === 4)!.radius;
    for (const first of arms) {
      if (first.corridor || first.road.oneWay) continue;
      const path: Approach[] = [];
      let from = junction, span = first, length = 0;
      while (length < RUN && !span.road.oneWay && !span.corridor) {
        path.push(span);
        length += 1 / Math.sqrt(span.invLengthSq);
        from = from === span.a ? span.b : span.a;
        const links = connections.get(from)!;
        if (links.length !== 2) break;
        span = links[0] === span ? links[1] : links[0];
      }

      const run = Math.min(length, RUN);
      const extra = Math.min(limit - first.laneWidth - edge, run * .12, first.laneWidth * (first.road.highway.endsWith('_link') ? .8 : .5));
      const width = (s: number) => first.laneWidth + edge + extra * (1 - MathUtils.smoothstep(s, Math.min(12, run / 2), run));
      let distance = 0;
      from = junction;
      for (const leg of path) {
        const forward = from === leg.a;
        const start = distance;
        distance += 1 / Math.sqrt(leg.invLengthSq);
        leg.radius = Math.max(leg.radius, width(forward ? start : distance));
        leg.endRadius = Math.max(leg.endRadius, width(forward ? distance : start));
        from = forward ? leg.b : leg.a;
      }
    }
  }
}

const widthAt = (s: Approach, node: number) => s.a === node ? s.radius : s.endRadius;

/** Eases a street that starts at `node` out of a road `reach` wide, down to its own width. */
export function easeFrom(connections: ReadonlyMap<number, Approach[]>, node: number, first: Approach, reach: number) {
  const own = widthAt(first, node), extra = reach - own, run = Math.min(8 * extra, 60);
  if (extra < .05) return;
  // Past its own width it keeps falling, for a street that narrows again on the way.
  const width = (d: number) => own + extra * (1 - MathUtils.smoothstep(d, 0, run)) - Math.max(0, d - run) / 8;
  let span = first, from = node, distance = 0;
  while (width(distance) > Math.min(span.radius, span.endRadius)) {
    const forward = span.a === from, start = distance;
    distance += 1 / Math.sqrt(span.invLengthSq);
    span.radius = Math.max(span.radius, width(forward ? start : distance));
    span.endRadius = Math.max(span.endRadius, width(forward ? distance : start));
    from = forward ? span.b : span.a;
    const links = connections.get(from)!;
    if (links.length !== 2) break;
    span = links[0] === span ? links[1] : links[0];
  }
}

/** A sudden change of width folds the kerb, and past the end of a wide avenue leaves none. */
export function easeWidths(connections: ReadonlyMap<number, Approach[]>) {
  const steps = [...connections].filter(([, arms]) => arms.length === 2).flatMap(([node, [a, b]]) => {
    const gap = widthAt(a, node) - widthAt(b, node);
    return Math.abs(gap) < .2 ? [] : [{ node, arm: gap < 0 ? a : b, reach: Math.max(widthAt(a, node), widthAt(b, node)) }];
  });
  for (const { node, arm, reach } of steps) easeFrom(connections, node, arm, reach);
}

// Keep the paired approaches together until there is room for a rounded median.
export function taperSplits(connections: ReadonlyMap<number, Approach[]>, roads: TownManifest['roads']) {
  for (const [node, arms] of connections) {
    if (!arms.some(s => s.road.junction === 'roundabout')) continue;
    const first = arms.find(s => s.road === roads[81644970] || s.road === roads[266695411]);
    if (!first) continue;
    let span = first, from = node, distance = 0;
    const width = (r: number, d: number) => MathUtils.lerp(first.laneWidth, r, MathUtils.smoothstep(d, 16, 52));
    while (distance < 52 && span.road.oneWay) {
      const start = distance;
      distance += 1 / Math.sqrt(span.invLengthSq);
      const forward = span.a === from;
      span.radius = width(span.radius, forward ? start : distance);
      span.endRadius = width(span.endRadius, forward ? distance : start);
      from = forward ? span.b : span.a;
      const links = connections.get(from)!;
      if (links.length !== 2) break;
      span = links[0] === span ? links[1] : links[0];
    }
  }
}
