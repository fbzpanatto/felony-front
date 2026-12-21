import { BUS_WHEELBASE_RATIO, STREET_CONFIG } from '../../../models/street-config';
import { ENTRANCE_SPLIT, type TownSpan } from './town-pack';
import type { Approach } from './town-traffic';
import type { StreetPath } from '../../traffic/street/lane-graph';

const bus = STREET_CONFIG.VEHICLES.bus;
const truck = STREET_CONFIG.VEHICLES.truck;
export const TURN_RADIUS = Math.ceil(Math.max(
  bus.len*BUS_WHEELBASE_RATIO/Math.tan(bus.steerMax),
  truck.len*STREET_CONFIG.WHEELBASE_RATIO/Math.tan(truck.steerMax),
)*1.25);
export const APPROACH = TURN_RADIUS + bus.wid + 2;

type Span = TownSpan & { radius: number; endRadius: number };
const PARTING_COS = .5;
export const THROUGH_COS = Math.cos(Math.PI / 6);

function ordinary(arms: readonly TownSpan[]): boolean {
  return arms.length >= 3 && !arms.some(s => s.road.junction === 'roundabout' || s.a === ENTRANCE_SPLIT || s.b === ENTRANCE_SPLIT);
}

// A two-way street parting into its one-way pair: its kerbs run on along the pair and a mouth flare bulges them.
function parting(node: number, arms: readonly TownSpan[]): boolean {
  const pair = arms.filter(s => s.road.oneWay);
  if (arms.length !== 3 || pair.length !== 2) return false;
  const [a, b] = pair.map(s => (s.a === node ? 1 : -1) / Math.hypot(s.dx, s.dz));
  return (pair[0].dx*pair[1].dx + pair[0].dz*pair[1].dz) * a * b > PARTING_COS;
}

export function openCorners(streets: ReadonlyMap<number, Span[]>, flareThrough = false): void {
  for (const [node, arms] of streets) {
    if (!ordinary(arms) || parting(node, arms)) continue;
    const wide = [4027191287, 2377098171, 2734830540, 2724396335, 3773388398].includes(node) || arms.some(arm => {
      const other = streets.get(arm.a === node ? arm.b : arm.a)!;
      return ordinary(other) && arms.length + other.length >= 7 && 1/Math.sqrt(arm.invLengthSq) < bus.len;
    });
    const heading = (s: Span) => (s.a === node ? 1 : -1) * Math.sqrt(s.invLengthSq);
    for (const first of arms) {
      if (first.road.oneWay || first.corridor) continue;
      // A flare on a street that runs on through the junction bulges the kerb across from the mouth; Campos keeps its measured flares.
      const through = arms.some(s => s !== first && (s.dx*first.dx + s.dz*first.dz) * heading(s) * heading(first) < -THROUGH_COS);
      if (!flareThrough && through) continue;
      let span = first, from = node, distance = 0;
      const reach = node === 2377098339 ? 34 : wide ? 44 : APPROACH;
      const extra = reach > APPROACH ? 4.5 : node === 2376435104 ? 2.5 : 1;
      const width = (s: number) => {
        const t = Math.min(1,s/reach);
        return first.laneWidth + .3 + extra*(1-t*t*(3-2*t));
      };
      while (distance < reach) {
        const forward = from === span.a, start = distance;
        distance += 1/Math.sqrt(span.invLengthSq);
        span.radius = Math.max(span.radius,width(forward ? start : distance));
        span.endRadius = Math.max(span.endRadius,width(forward ? distance : start));
        from = forward ? span.b : span.a;
        const links = streets.get(from)!;
        if (links.length !== 2 || from === ENTRANCE_SPLIT) break;
        span = links[0] === span ? links[1] : links[0];
        if (span.road.oneWay || span.corridor) break;
      }
    }
  }
}

// Adjacent mouths with no storage between them share a single conflict area.
export function junctionPairs(roads: Approach[], routes: StreetPath[], streets: ReadonlyMap<number, readonly TownSpan[]>) {
  const group = new Map<number, number>(), internal = new Set<number>();
  const order = roads.map((_,i) => i).filter(i => routes[i].length < APPROACH).sort((a,b) => routes[a].length-routes[b].length);
  for (const i of order) {
    const { start, end } = roads[i];
    if (start === end || group.has(start) || group.has(end)) continue;
    const a = streets.get(start)!, b = streets.get(end)!;
    if (!ordinary(a) || !ordinary(b)) continue;
    const root = a.length >= b.length ? start : end;
    group.set(start,root);
    group.set(end,root);
  }
  for (const i of order) {
    const { start,end } = roads[i];
    if (group.has(start) && group.get(start) === group.get(end)) internal.add(i);
  }
  const exits = (id: number) => {
    const result = new Set<number>();
    const visited = new Set<number>();
    function follow(next: number) {
      if (!internal.has(next)) {
        result.add(next);
        return;
      }
      if (visited.has(next)) return;
      visited.add(next);
      for (const target of routes[next].succ) follow(target);
    }
    for (const next of routes[id].succ) follow(next);
    return result;
  };
  return { group, internal, exits };
}
