import type { StreetCop } from './street-cop';
import { delayed as heldUp } from './pursuit-priority';
import type { StreetNavigation } from './street-navigation';

export const CONVOY_APPROACH = 90;

export function convoyExit(nav: StreetNavigation, list: readonly StreetCop[], sc: StreetCop, primary: number): number {
  const lane = nav.paths[sc.path]!;
  if (!sc.onRail || sc.mode !== 'chase' || sc.direct || (sc.support > 0 && sc.support <= 3) || sc.coverExit >= 0 || sc.passing || heldUp(sc) || sc.turnSide ||
    sc.squeezing || sc.pitReady || sc.escapeT > 0 || sc.rearTime > 0 || sc.boxing || sc.pitArmed ||
    lane.kind !== 'lane' || lane.succ.length < 2 || lane.length - sc.s < 10 ||
    lane.length - sc.s > CONVOY_APPROACH || nav.paths[primary]?.kind !== 'connector') return primary;
  const downstream = nav.paths[primary]!.succ[0];
  let ahead = 0, delayed = false;
  for (const other of list) {
    if (other === sc || !other.car.alive || other.car.parked || other.turnSide ||
        (!other.onRail && !other.queueRecovery) || (other.mode !== 'chase' && !other.queueRecovery)) continue;
    const committed = other.path === primary || (other.path === downstream && other.s < 45);
    if (!committed && !(other.path === sc.path && other.s > sc.s && other.next === primary)) continue;
    ahead++;
    if (committed && (heldUp(other) || other.car.speed < 5)) delayed = true;
  }
  if (ahead < 2 || (sc.close && !delayed)) return primary;
  const cost = nav.field.cost;
  const radius = sc.car.wheelbase / Math.tan(sc.car.spec.steerMax);
  const allowance = delayed ? 5 : Math.min(5, 2.5 + (ahead - 2) * 1.25);
  let best = primary, limit = Math.min(cost[sc.path]!, cost[primary]! + allowance);
  for (const id of lane.succ) {
    const turn = nav.paths[id]!;
    if (id === primary || !(cost[id]! < limit) || turn.kind !== 'connector' || turn.ring ||
      turn.succ.length !== 1 || (turn.turnRadius && turn.turnRadius < radius)) continue;
    const exit = nav.paths[turn.succ[0]!]!;
    if (exit.edgeId === lane.edgeId || exit.edgeId === nav.paths[nav.paths[primary]!.succ[0]!]?.edgeId ||
      exit.kind !== 'lane' || exit.terminal || exit.deadBound || !Number.isFinite(cost[exit.id])) continue;
    if (list.some(other => other !== sc && (other.onRail || other.queueRecovery) && (other.path === id || (other.path === exit.id && other.s < 35) || (other.path === sc.path && other.next === id)))) continue;
    best = id;
    limit = cost[id]!;
  }
  return best;
}
