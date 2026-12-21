import { CAMPOS_TOP as TOP } from '../../../models/world-descriptor';
import { entranceLane } from '../campos-town/town-entrance';
import { mountainSteps } from '../campos-town/town-mountain';
import { EDGE_INSET, LANE_WIDTH } from '../real-road/real-road';
import type { Chain, Line } from '../sp070/sp070-lanes';
import type { Sp070Carriageway } from '../sp070/sp070-pack';
import type { Sp070Road } from '../sp070/sp070-road';
import type { Sp070UTurn } from '../sp070/sp070-uturn';

function slice(line: Line, a: number, b?: number): Line {
  return { xs: line.xs.slice(a,b), zs: line.zs.slice(a,b), ys: line.ys.slice(a,b), tx: line.tx.slice(a,b), tz: line.tz.slice(a,b) };
}

function branch(chains: Chain[], c: Sp070Carriageway, z: number): [number, number] {
  const index = chains.findIndex(row => row.c === c && row.slot?.fromLeft === 0 &&
    (row.line.zs[0]! - z) * (row.line.zs.at(-1)! - z) < 0);
  const row = chains[index]!;
  const at = row.line.zs.reduce((best, v, i) => Math.abs(v-z) < Math.abs(row.line.zs[best]!-z) ? i : best, 0);
  const tail = chains.length;
  chains.push({ ...row, id: row.id + '.after', startKey: null, line: slice(row.line,at), caps: row.caps.slice(at) });
  chains[index] = { ...row, line: slice(row.line,0,at+1), caps: row.caps.slice(0,at+1), next: [tail], endKey: null };
  return [index,tail];
}

function interchange(chains: Chain[], c: Sp070Carriageway, turn: Sp070UTurn, orient: (line: Line) => void) {
  const [from] = branch(chains,c,turn.centre[0]!.z);
  const [,to] = branch(chains,c === 'e' ? 'w' : 'e',turn.centre.at(-1)!.z);
  const a = chains[from]!.line, b = chains[to]!.line;
  const points = turn.lanePath({ x: a.xs.at(-1)!, y: a.ys.at(-1)!, z: a.zs.at(-1)! },
    { x: b.xs[0]!, y: b.ys[0]!, z: b.zs[0]! });
  const line: Line = { ...points, tx: [], tz: [] };
  orient(line);
  chains[from]!.next.push(chains.length);
  chains.push({ c, id: 'taubate', line, caps: line.xs.map(() => 8), kind: 'connector', band: 1000,
    next: [to], startKey: null, endKey: null, dead: false });
}

export function* connectCampos(chains: Chain[], road: Sp070Road, orient: (line: Line) => void) {
  interchange(chains,'e',road.uturn,orient);
  interchange(chains,'w',road.reverseTurn!,orient);
  const up = chains.find(chain => chain.dead)!;
  const down = chains.findIndex(chain => chain.c === 'w' && chain.id === 'r0.0');
  const mountain = yield* mountainSteps();
  const line: Line = { xs: [], zs: [], ys: [], tx: [], tz: [] };
  const caps: number[] = [];
  function add(x: number, y: number, z: number, cap: number) {
    line.xs.push(x); line.zs.push(z); line.ys.push(y); caps.push(cap);
  }
  const last = mountain.sections.length-1;
  function slope(i: number, side: -1 | 1) {
    const s = mountain.sections[i]!;
    // Ease the divider's kinks at lane tapers so bus overhangs clear the paint.
    const from = Math.max(1, i - 2), to = Math.min(last, i + 2);
    let divider = 0;
    for (let k = from; k <= to; k++) divider += mountain.sections[k]!.divider;
    const shift = divider / (to - from + 1) + side * LANE_WIDTH / 2;
    add(TOP.x+s.p.x+s.tz*shift, TOP.y+s.p.y, TOP.z+s.p.z-s.tx*shift, 16);
  }
  add(up.line.xs.at(-1)!,up.line.ys.at(-1)!,up.line.zs.at(-1)!,16);
  for (let i=last-1; i>1; i--) {
    slope(i,1);
    if (i%500===0) yield;
  }
  const loop = road.townLoopCm!;
  loop.forEach(([x,y,z],i) => {
    const side = i < loop.length/2 ? 1 : -1;
    const lane = entranceLane(side>0 ? 229002366 : 258848034,-z/100,LANE_WIDTH+EDGE_INSET,LANE_WIDTH);
    const local = lane?.x ?? (x/100 + (z >= -5163 ? side*LANE_WIDTH/2 : 0));
    add(TOP.x+local,TOP.y+y/100,TOP.z+z/100,8);
  });
  for (let i=2; i<last; i++) {
    slope(i,-1);
    if (i%500===0) yield;
  }
  const end = chains[down]!.line;
  add(end.xs[0]!,end.ys[0]!,end.zs[0]!,16);
  orient(line);
  up.dead = false;
  up.next.push(chains.length);
  chains.push({ id: 'sp123', c: 'e', kind: 'lane', band: -1, line, caps, next: [down],
    startKey: null, endKey: null, dead: false, slot: { count: 1, fromLeft: 0 } });
}
