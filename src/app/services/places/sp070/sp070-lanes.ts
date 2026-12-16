import { returnBeforeWorks } from './sp070-closure';
import { connectCampos } from '../taubate/corridor-lanes';
import { MathUtils } from 'three';
import { DRIVE_SIDE } from '../../../models/road-profile';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import {
  CELL_M, cellKey, conflictZone, END_DEAD, END_FOREIGN, finish, GHOST, hermite, pathCurvature, PLACE_EDGE_PREFIX, START_FOREIGN,
  type Draft, type StreetJunctionInfo, type StreetPath, type StreetTileLanes,
} from '../../traffic/street/lane-graph';
import { EDGE_INSET, LANE_WIDTH, type RoadSection } from '../real-road/real-road';
import type { Sp070Carriageway } from './sp070-pack';
import type { Sp070Frame, Sp070Road } from './sp070-road';
import { PAD_DROP_M, sectionAt, STATION_LANE_CAP_MPS, type Sp070Sites } from './sp070-sites';
import type { Sp070UTurn } from './sp070-uturn';

export const SP070_EXIT_PREFIX = 'pm/exit/';

const LANE_RANK = 3;
const BLEND_M = 40;
const MIN_PIECE_M = 0.5;
const TURN_CAP_MPS = 8;
const TURN_BAND = 1000;
const STATION_IN_BAND = 2000;
const STATION_OUT_BAND = 2001;
const STATION_LANE_INSET_M = 40;
const STATION_LANE_STRIDE = 2;
const DUPLICATE_M = 1e-4;
const SETTLED_EPS_M = 1e-6;
const YIELD_EVERY = 12;
const CARRIAGEWAYS: readonly Sp070Carriageway[] = ['e', 'w'];

export interface Sp070Port {
  readonly key: string;
  readonly direction: 1 | -1;
  readonly index: number;
  readonly x: number;
  readonly z: number;
}

export interface Sp070Lanes {
  has(i: number, j: number): boolean;
  tiles(): readonly (readonly [number, number])[];
  tile(i: number, j: number): Generator<void, StreetTileLanes | null, void>;
}

export interface Line { xs: number[]; zs: number[]; ys: number[]; tx: number[]; tz: number[] }
interface Point { x: number; z: number; y: number; tx: number; tz: number }
interface Part { readonly i: number; readonly j: number; readonly cap: number; readonly line: Line }
interface Split { readonly d: readonly [number, number]; readonly m: readonly [number, number] }
interface Station { readonly lanes: number | null; readonly cap: number }
interface Run { readonly n: number; readonly from: number; to: number }

export interface Chain {
  readonly id: string;
  readonly c: Sp070Carriageway;
  readonly kind: 'lane' | 'connector';
  readonly band: number;
  readonly line: Line;
  readonly caps: readonly number[];
  readonly next: number[];
  startKey: string | null;
  endKey: string | null;
  dead: boolean;
  split?: Split;
  readonly slot?: { readonly fromLeft: number; readonly count: number };
}

interface Piece {
  readonly key: string;
  readonly chain: Chain;
  readonly target: number;
  readonly i: number;
  readonly j: number;
  readonly cap: number;
  readonly line: Line;
  readonly succ: number[];
  readonly pred: number[];
  readonly final: boolean;
  readonly startsAtPort: boolean;
  readonly endsAtPort: boolean;
}

interface Layout {
  readonly pieces: readonly Piece[];
  readonly byTile: ReadonlyMap<string, readonly number[]>;
}

const tileKey = (i: number, j: number): string => `${i},${j}`;
const tileOfPiece = (piece: Piece): string => tileKey(piece.i, piece.j);
const emptyLine = (): Line => ({ xs: [], zs: [], ys: [], tx: [], tz: [] });

export function sp070Ports(lanes: StreetTileLanes): Sp070Port[] {
  const ports: Sp070Port[] = [];
  lanes.graph.paths.forEach((path, n) => {
    const key = lanes.keys[n]!;
    if (!(lanes.flags[n]! & GHOST) || !key.startsWith(SP070_EXIT_PREFIX)) return;
    const [, direction, index] = /:(-?1):(\d+)$/.exec(key)!;
    const outbound = direction === '1';
    const at = outbound ? 0 : path.xs.length - 1;
    ports.push({ key, direction: outbound ? 1 : -1, index: Number(index), x: path.xs[at]!, z: path.zs[at]! });
  });
  return ports.sort((a, b) => (a.key < b.key ? -1 : 1));
}

function stationsOf(frame: Sp070Frame, c: Sp070Carriageway, sites: Sp070Sites): Station[] {
  const { road, stations, sections } = frame;
  let at = 0, run = 0;
  return road.sections.map(section => {
    while (at + 1 < stations.length && stations[at + 1]! <= section.meters) at++;
    while (run + 1 < sections.length && at >= sections[run + 1]!.fromIndex) run++;
    const settled = Math.abs(section.radius - (section.layout.lanes * LANE_WIDTH / 2 + EDGE_INSET)) < SETTLED_EPS_M;
    return { lanes: settled ? section.layout.lanes : null, cap: sites.capAt(c, section.meters) ?? sections[run]!.maxspeed / 3.6 };
  });
}

function runsOf(info: readonly Station[]): Run[] {
  const runs: Run[] = [];
  info.forEach((station, k) => {
    if (station.lanes === null) return;
    const last = runs[runs.length - 1];
    if (last && last.n === station.lanes && last.to === k - 1) last.to = k;
    else runs.push({ n: station.lanes, from: k, to: k });
  });
  return runs;
}

function tangentsOf(line: Line): void {
  const n = line.xs.length;
  line.tx = new Array<number>(n).fill(0);
  line.tz = new Array<number>(n).fill(-1);
  for (let k = 0; k < n; k++) {
    const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1);
    const dx = line.xs[b]! - line.xs[a]!, dz = line.zs[b]! - line.zs[a]!, l = Math.hypot(dx, dz);
    if (l < 1e-9) continue;
    line.tx[k] = dx / l;
    line.tz[k] = dz / l;
  }
}

function blend(line: Line, end: 'start' | 'end', target: { readonly x: number; readonly z: number }): void {
  const n = line.xs.length;
  const first = end === 'start' ? 0 : n - 1, step = end === 'start' ? 1 : -1;
  const dx = target.x - line.xs[first]!, dz = target.z - line.zs[first]!;
  const walked: number[] = [0];
  for (let k = 1; k < n && walked[k - 1]! < BLEND_M; k++) {
    walked.push(walked[k - 1]! + Math.hypot(line.xs[first + step * k]! - line.xs[first + step * (k - 1)]!, line.zs[first + step * k]! - line.zs[first + step * (k - 1)]!));
  }
  walked.forEach((s, k) => {
    const weight = 1 - MathUtils.smoothstep(s, 0, BLEND_M);
    line.xs[first + step * k] += dx * weight;
    line.zs[first + step * k] += dz * weight;
  });
}

function runLine(sections: readonly RoadSection[], run: Run, lane: number): Line {
  const line = emptyLine();
  const offset = (run.n / 2 - lane - 0.5) * LANE_WIDTH;
  for (let k = run.from; k <= run.to; k++) {
    const s = sections[k]!;
    line.xs.push(s.p.x + s.tz * offset);
    line.zs.push(s.p.z - s.tx * offset);
    line.ys.push(s.p.y);
  }
  tangentsOf(line);
  return line;
}

function capsOf(info: readonly Station[], run: Run): number[] {
  return info.slice(run.from, run.to + 1).map(station => station.cap);
}

function connectorLine(from: Line, to: Line, id: string, cap: number, station?: Sp070Sites): Line {
  const a = from.xs.length - 1;
  const draft = hermite('connector', id, -1, LANE_RANK, cap, from.xs[a]!, from.zs[a]!, from.tx[a]!, from.tz[a]!, to.xs[0]!, to.zs[0]!, to.tx[0]!, to.tz[0]!);
  const n = draft.xs.length - 1;
  draft.xs[0] = from.xs[a]!; draft.zs[0] = from.zs[a]!;
  draft.xs[n] = to.xs[0]!; draft.zs[n] = to.zs[0]!;
  const ys = draft.xs.map((x, k) => {
    if (!k) return from.ys[a]!;
    if (k === n) return to.ys[0]!;
    return station?.stationHeight(x,draft.zs[k]!) ?? MathUtils.lerp(from.ys[a]!,to.ys[0]!,k/n);
  });
  return { xs: draft.xs, zs: draft.zs, ys, tx: draft.tx, tz: draft.tz };
}

function pointLine(line: Line, k: number): Line {
  return { xs: [line.xs[k]!], zs: [line.zs[k]!], ys: [line.ys[k]!], tx: [line.tx[k]!], tz: [line.tz[k]!] };
}

function nearestVertex(line: Line, x: number, z: number): number {
  let best = 0, nearest = Infinity;
  line.xs.forEach((vx, k) => {
    const distance = Math.hypot(vx - x, line.zs[k]! - z);
    if (distance < nearest) { best = k; nearest = distance; }
  });
  return best;
}

function forecourtLine(frame: Sp070Frame, sites: Sp070Sites): Line {
  const { from, to, lateral } = sites.station;
  const line = emptyLine();
  const inside = frame.road.sections.filter(s => s.meters >= from + STATION_LANE_INSET_M && s.meters <= to - STATION_LANE_INSET_M);
  inside.forEach((s, k) => {
    if (k % STATION_LANE_STRIDE && k !== inside.length - 1) return;
    line.xs.push(s.p.x - s.tz * lateral);
    line.zs.push(s.p.z + s.tx * lateral);
    line.ys.push(s.p.y - PAD_DROP_M);
  });
  tangentsOf(line);
  return line;
}

function stationChains(frame: Sp070Frame, sites: Sp070Sites, lane: Chain, base: number): Chain[] {
  const { from, to } = sites.station;
  const pick = (meters: number): number => {
    const s = sectionAt(frame.road.sections, meters);
    return nearestVertex(lane.line, s.p.x, s.p.z);
  };
  const a = pick(from), b = pick(to);
  const forecourt = forecourtLine(frame, sites);
  const cap = STATION_LANE_CAP_MPS;
  const entry = connectorLine(pointLine(lane.line, a), forecourt, 'st.in', cap, sites);
  const exit = connectorLine(forecourt, pointLine(lane.line, b), 'st.out', cap, sites);
  lane.split = { d: [lane.line.xs[a]!, lane.line.zs[a]!], m: [lane.line.xs[b]!, lane.line.zs[b]!] };
  const c: Sp070Carriageway = 'e';
  return [
    { id: 'st.in', c, kind: 'connector', band: STATION_IN_BAND, line: entry, caps: entry.xs.map(() => cap), next: [base + 1], startKey: null, endKey: null, dead: false },
    { id: 'st.lane', c, kind: 'lane', band: -1, line: forecourt, caps: forecourt.xs.map(() => cap), next: [base + 2], startKey: null, endKey: null, dead: false },
    { id: 'st.out', c, kind: 'connector', band: STATION_OUT_BAND, line: exit, caps: exit.xs.map(() => cap), next: [], startKey: null, endKey: null, dead: false },
  ];
}

function chainsOf(c: Sp070Carriageway, frame: Sp070Frame, ports: readonly Sp070Port[], sites: Sp070Sites): Chain[] {
  const info = stationsOf(frame, c, sites);
  const runs = runsOf(info);
  const sections = frame.road.sections;
  const chains: Chain[] = [];
  const rows: number[][] = [];
  runs.forEach((run, r) => {
    rows.push([]);
    for (let lane = 0; lane < run.n; lane++) {
      const line = runLine(sections, run, lane);
      const start = r === 0 && c === 'e' ? ports.find(port => port.direction === 1 && port.index === lane) : undefined;
      const end = r === runs.length - 1 && c === 'w' ? ports.find(port => port.direction === -1 && port.index === lane) : undefined;
      if (start) blend(line, 'start', start);
      if (end) blend(line, 'end', end);
      if (start || end) tangentsOf(line);
      const chain: Chain = {
        id: `r${r}.${lane}`, c, kind: 'lane', band: -1, line, caps: capsOf(info, run), next: [],
        startKey: start?.key ?? null, endKey: end?.key ?? null, dead: c === 'e' && r === runs.length - 1,
        slot: { fromLeft: lane, count: run.n },
      };
      rows[r]!.push(chains.length);
      chains.push(chain);
    }
  });
  const link = (r: number, lane: number, to: Chain, id: string): void => {
    const from = chains[rows[r]![lane]!]!;
    const cap = Math.min(from.caps[from.caps.length - 1]!, to.caps[0]!);
    const line = connectorLine(from.line, to.line, id, cap);
    from.next.push(chains.length);
    chains.push({ id, c, kind: 'connector', band: r, line, caps: line.xs.map(() => cap), next: [chains.indexOf(to)], startKey: null, endKey: null, dead: false });
  };
  const holdsPlaza = (run: Run): boolean => sites.plazas.some(plaza => plaza.c === c
    && sections[run.from]!.meters <= plaza.meters && plaza.meters <= sections[run.to]!.meters);
  runs.forEach((run, r) => {
    const after = runs[r + 1];
    if (!after) return;
    for (let lane = 0; lane < run.n; lane++) link(r, lane, chains[rows[r + 1]![Math.min(lane, after.n - 1)]!]!, `b${r}.${lane}`);
    if (after.n <= run.n || !holdsPlaza(after)) return;
    for (let t = run.n; t < after.n; t++) link(r, run.n - 1, chains[rows[r + 1]![t]!]!, `b${r}.f${t}`);
  });
  const home = c === 'e' ? runs.findIndex(run => sections[run.from]!.meters <= sites.station.meters && sites.station.meters <= sections[run.to]!.meters) : -1;
  if (home >= 0) chains.push(...stationChains(frame, sites, chains[rows[home]![runs[home]!.n - 1]!]!, chains.length));
  return chains;
}

function crossings(line: Line, k: number): Point[] {
  const a = { x: line.xs[k]!, z: line.zs[k]!, y: line.ys[k]!, tx: line.tx[k]!, tz: line.tz[k]! };
  const b = { x: line.xs[k + 1]!, z: line.zs[k + 1]!, y: line.ys[k + 1]!, tx: line.tx[k + 1]!, tz: line.tz[k + 1]! };
  const hits: { t: number; axis: 'x' | 'z'; at: number }[] = [];
  for (const [axis, size] of [['x', TILE_WIDTH_M], ['z', TILE_DEPTH_M]] as const) {
    const ua = a[axis] / size + 0.5, ub = b[axis] / size + 0.5;
    const lo = Math.min(ua, ub), hi = Math.max(ua, ub);
    for (let m = Math.floor(lo) + 1; m < hi; m++) hits.push({ t: (m - ua) / (ub - ua), axis, at: (m - 0.5) * size });
  }
  hits.sort((p, q) => p.t - q.t);
  const points: Point[] = [];
  for (const hit of hits) {
    const previous = points[points.length - 1];
    const mix = (u: number, v: number): number => u + (v - u) * hit.t;
    const tx = mix(a.tx, b.tx), tz = mix(a.tz, b.tz), l = Math.hypot(tx, tz) || 1;
    const point: Point = { x: mix(a.x, b.x), z: mix(a.z, b.z), y: mix(a.y, b.y), tx: tx / l, tz: tz / l };
    point[hit.axis] = hit.at;
    if (previous && Math.abs(previous.x - point.x) < 1e-9 && Math.abs(previous.z - point.z) < 1e-9) {
      previous[hit.axis] = hit.at;
      continue;
    }
    points.push(point);
  }
  return points;
}

function addPoint(line: Line, p: Point): void {
  line.xs.push(p.x); line.zs.push(p.z); line.ys.push(p.y); line.tx.push(p.tx); line.tz.push(p.tz);
}

function cutLine(line: Line, caps: readonly number[]): Part[] {
  const parts: { i: number; j: number; cap: number; line: Line }[] = [];
  let current: { i: number; j: number; cap: number; line: Line } | null = null;
  const n = line.xs.length;
  let from: Point = { x: line.xs[0]!, z: line.zs[0]!, y: line.ys[0]!, tx: line.tx[0]!, tz: line.tz[0]! };
  for (let k = 0; k + 1 < n; k++) {
    const end: Point = { x: line.xs[k + 1]!, z: line.zs[k + 1]!, y: line.ys[k + 1]!, tx: line.tx[k + 1]!, tz: line.tz[k + 1]! };
    for (const to of [...crossings(line, k), end]) {
      const i = Math.round((from.x + to.x) / 2 / TILE_WIDTH_M), j = Math.round((from.z + to.z) / 2 / TILE_DEPTH_M);
      if (!current || current.i !== i || current.j !== j || current.cap !== caps[k]) {
        current = { i, j, cap: caps[k]!, line: emptyLine() };
        parts.push(current);
        addPoint(current.line, from);
      }
      addPoint(current.line, to);
      from = to;
    }
  }
  return parts;
}

function lengthOf(line: Line): number {
  let total = 0;
  for (let k = 1; k < line.xs.length; k++) total += Math.hypot(line.xs[k]! - line.xs[k - 1]!, line.zs[k]! - line.zs[k - 1]!);
  return total;
}

function dedupe(line: Line): Line {
  const out = emptyLine();
  const n = line.xs.length;
  for (let k = 0; k < n; k++) {
    const m = out.xs.length;
    const p: Point = { x: line.xs[k]!, z: line.zs[k]!, y: line.ys[k]!, tx: line.tx[k]!, tz: line.tz[k]! };
    if (m > 0 && Math.hypot(p.x - out.xs[m - 1]!, p.z - out.zs[m - 1]!) < DUPLICATE_M) {
      if (k < n - 1) continue;
      if (m > 1) { for (const list of [out.xs, out.zs, out.ys, out.tx, out.tz]) list.pop(); } else continue;
    }
    addPoint(out, p);
  }
  return out;
}

function joined(a: Line, b: Line): Line {
  const out = emptyLine();
  for (const line of [a, b]) {
    for (let k = line === b ? 1 : 0; k < line.xs.length; k++) addPoint(out, { x: line.xs[k]!, z: line.zs[k]!, y: line.ys[k]!, tx: line.tx[k]!, tz: line.tz[k]! });
  }
  return out;
}

function absorbShort(parts: readonly Part[]): Part[] {
  const out: Part[] = [];
  let carry: Part | null = null;
  for (const part of parts) {
    const whole: Part = carry ? { ...part, line: joined(carry.line, part.line) } : part;
    carry = null;
    if (lengthOf(whole.line) >= MIN_PIECE_M) {
      out.push(whole);
      continue;
    }
    const previous = out[out.length - 1];
    if (previous) out[out.length - 1] = { ...previous, line: joined(previous.line, whole.line) };
    else carry = whole;
  }
  if (carry) out.push(carry);
  return out;
}

function uturnLine(from: Line, to: Line, uturn: Sp070UTurn): Line {
  const a = from.xs.length - 1;
  const path = uturn.lanePath({ x: from.xs[a]!, y: from.ys[a]!, z: from.zs[a]! }, { x: to.xs[0]!, y: to.ys[0]!, z: to.zs[0]! });
  const line: Line = { ...path, tx: [], tz: [] };
  tangentsOf(line);
  return line;
}

function turnAround(chains: Chain[], uturn: Sp070UTurn): void {
  const outbound = chains.filter(chain => chain.dead);
  const inbound = chains.filter(chain => chain.c === 'w' && chain.id.startsWith('r0.'));
  if (!inbound.length) return;
  outbound.forEach((from, lane) => {
    const to = inbound[Math.min(lane, inbound.length - 1)]!;
    const id = `u${lane}`;
    const cap = Math.min(TURN_CAP_MPS, from.caps[from.caps.length - 1]!, to.caps[0]!);
    const line = uturnLine(from.line, to.line, uturn);
    from.next.push(chains.length);
    from.dead = false;
    chains.push({ id, c: 'e', kind: 'connector', band: TURN_BAND, line, caps: line.xs.map(() => cap), next: [chains.indexOf(to)], startKey: null, endKey: null, dead: false });
  });
}

function splitAt(parts: Part[], names: string[], at: readonly [number, number], suffix: string): number {
  let hit = { part: 0, vertex: 0, gap: Infinity };
  parts.forEach((part, k) => part.line.xs.forEach((x, v) => {
    const gap = Math.hypot(x - at[0], part.line.zs[v]! - at[1]);
    if (gap < hit.gap) hit = { part: k, vertex: v, gap };
  }));
  const { part: k, vertex: v } = hit, line = parts[k]!.line, last = line.xs.length - 1;
  if (v === 0 && k > 0) return k - 1;
  if (v === last && k < parts.length - 1) return k;
  if (v === 0 || v === last) throw new Error('SP-070 station split falls on a chain end');
  const cut = (from: number, to: number): Line => ({
    xs: line.xs.slice(from, to), zs: line.zs.slice(from, to), ys: line.ys.slice(from, to), tx: line.tx.slice(from, to), tz: line.tz.slice(from, to),
  });
  const head: Part = { ...parts[k]!, line: cut(0, v + 1) }, tail: Part = { ...parts[k]!, line: cut(v, last + 1) };
  parts.splice(k, 1, head, tail);
  names.splice(k + 1, 0, names[k]! + suffix);
  return k;
}

function* layoutSteps(road: Sp070Road, ports: readonly Sp070Port[]): Generator<void, Layout, void> {
  const chains: Chain[] = [];
  for (const c of CARRIAGEWAYS) {
    const made = chainsOf(c, road.frames[c], ports, road.sites);
    made.forEach(chain => chain.next.forEach((id, k) => { chain.next[k] = id + chains.length; }));
    chains.push(...made);
    yield;
  }
  if (road.reverseTurn) yield* connectCampos(chains, road, tangentsOf);
  else turnAround(chains, road.uturn);
  if (road.reverseTurn && !ports.length) returnBeforeWorks(chains, tangentsOf);
  const pieces: Piece[] = [];
  const firstOf: number[] = [], lastOf: number[] = [];
  let stationJoin: { chain: number; inHead: number; outTail: number } | null = null;
  for (let ci = 0; ci < chains.length; ci++) {
    const chain = chains[ci]!;
    const parts = absorbShort(cutLine(chain.line, chain.caps)).map(part => ({ ...part, line: dedupe(part.line) }));
    const names = parts.map((_, k) => `s${k}`);
    firstOf.push(pieces.length);
    let inHead = -1, outTail = -1;
    if (chain.split) {
      inHead = splitAt(parts, names, chain.split.d, '~d');
      outTail = splitAt(parts, names, chain.split.m, '~m') + 1;
    }
    if (chain.split) stationJoin = { chain: ci, inHead: pieces.length + inHead, outTail: pieces.length + outTail };
    parts.forEach((part, k) => {
      const final = k === parts.length - 1;
      const startsAtPort = k === 0 && chain.startKey !== null, endsAtPort = final && chain.endKey !== null;
      const key = startsAtPort ? chain.startKey! : endsAtPort ? chain.endKey! : `sp070|${chain.c}|${chain.id}|${names[k]}`;
      pieces.push({ key, chain, target: chain.next[0] ?? -1, i: part.i, j: part.j, cap: part.cap, line: part.line, succ: [], pred: [], final, startsAtPort, endsAtPort });
    });
    lastOf.push(pieces.length - 1);
    if (ci % YIELD_EVERY === YIELD_EVERY - 1) yield;
  }
  const link = (from: number, to: number): void => {
    pieces[from]!.succ.push(to);
    pieces[to]!.pred.push(from);
  };
  chains.forEach((chain, ci) => {
    for (let p = firstOf[ci]!; p < lastOf[ci]!; p++) link(p, p + 1);
    for (const next of chain.next) link(lastOf[ci]!, firstOf[next]!);
  });
  if (stationJoin) {
    const { inHead, outTail } = stationJoin;
    link(inHead, firstOf[chains.findIndex(chain => chain.id === 'st.in')]!);
    link(lastOf[chains.findIndex(chain => chain.id === 'st.out')]!, outTail);
  }
  const byTile = new Map<string, number[]>();
  pieces.forEach((piece, p) => {
    const list = byTile.get(tileOfPiece(piece)) ?? byTile.set(tileOfPiece(piece), []).get(tileOfPiece(piece))!;
    list.push(p);
  });
  return { pieces, byTile };
}

function draftOf(piece: Piece, line: Line, junction: number): Draft {
  return {
    kind: piece.chain.kind, edgeId: `${PLACE_EDGE_PREFIX}${piece.chain.c}|${piece.chain.id}`, junction, rank: LANE_RANK, speedCap: piece.cap, ring: null, level: 0,
    xs: line.xs, zs: line.zs, tx: line.tx, tz: line.tz,
  };
}

function pathOf(draft: Draft, ys: readonly number[], id: number, key: string): StreetPath {
  const path = finish(draft, id, []);
  if (!path) throw new Error(`SP-070 lane piece ${key} is degenerate`);
  if (path.ys.length !== ys.length) throw new Error(`SP-070 lane piece ${key} lost heights`);
  path.ys.set(ys);
  return path;
}

function ghostLine(piece: Piece): Line {
  const { line } = piece, n = line.xs.length;
  const at = n - 2;
  return {
    xs: line.xs.slice(at), zs: line.zs.slice(at), ys: line.ys.slice(at), tx: line.tx.slice(at), tz: line.tz.slice(at),
  };
}

function bucketize(paths: readonly StreetPath[], flags: Uint8Array): Map<number, Int32Array> {
  const cells = new Map<number, Set<number>>();
  for (const path of paths) {
    if (flags[path.id]! & GHOST) continue;
    for (let k = 0; k < path.xs.length; k++) {
      const key = cellKey(Math.floor(path.xs[k]! / CELL_M), Math.floor(path.zs[k]! / CELL_M));
      (cells.get(key) ?? cells.set(key, new Set()).get(key)!).add(path.id);
    }
  }
  return new Map([...cells].map(([key, ids]) => [key, Int32Array.from(ids)] as const));
}

function markMerges(paths: StreetPath[], pieces: readonly (Piece | undefined)[]): void {
  const found = new Map<number, { ids: number[]; from: number[]; to: number[]; right: number[] }>();
  paths.forEach((a, ia) => {
    const pa = pieces[ia];
    if (!pa || pa.chain.kind !== 'connector') return;
    paths.forEach((b, ib) => {
      const pb = pieces[ib];
      if (ia === ib || !pb || pb.chain === pa.chain || pb.chain.kind !== 'connector' || pb.chain.c !== pa.chain.c || pb.chain.band !== pa.chain.band || pb.target !== pa.target) return;
      const zone = conflictZone(a, b, pa.final && pb.final);
      if (!zone) return;
      const list = found.get(ia) ?? found.set(ia, { ids: [], from: [], to: [], right: [] }).get(ia)!;
      list.ids.push(ib);
      list.from.push(zone[0]);
      list.to.push(zone[1]);
      if (DRIVE_SIDE * (Math.sin(a.angle[0]!) * (b.zs[0]! - a.zs[0]!) - Math.cos(a.angle[0]!) * (b.xs[0]! - a.xs[0]!)) < 0) list.right.push(ib);
    });
  });
  for (const [id, list] of found) {
    const path = paths[id]!;
    path.conflicts = Int32Array.from(list.ids);
    path.zoneFrom = Float64Array.from(list.from);
    path.zoneTo = Float64Array.from(list.to);
    path.rightOf = Int32Array.from(list.right);
  }
}

function* tileSteps(layout: Layout, i: number, j: number): Generator<void, StreetTileLanes | null, void> {
  const here = tileKey(i, j);
  const ids = layout.byTile.get(here);
  if (!ids) return null;
  const local = new Map<number, number>(ids.map((id, n) => [id, n] as const));
  const groups = new Map<string, number>();
  const paths: StreetPath[] = [];
  const keys: string[] = [];
  const flags: number[] = [];
  const owners: (Piece | undefined)[] = [];
  const junctions: { id: string; members: number[] }[] = [];
  for (const id of ids) {
    const piece = layout.pieces[id]!;
    let group = -1;
    if (piece.chain.kind === 'connector') {
      const name = `sp070|${piece.chain.c}|b${piece.chain.band}`;
      if (!groups.has(name)) {
        groups.set(name, junctions.length);
        junctions.push({ id: name, members: [] });
      }
      group = groups.get(name)!;
    }
    const path = pathOf(draftOf(piece, piece.line, group), piece.line.ys, paths.length, piece.key);
    if (group >= 0) junctions[group]!.members.push(path.id);
    const foreign = piece.succ.some(next => !local.has(next));
    path.succ = Int32Array.from(piece.succ.filter(next => local.has(next)).map(next => local.get(next)!));
    path.prefer = path.succ;
    path.terminal = path.succ.length === 0;
    if (piece.chain.slot) path.laneSlot = piece.chain.slot;
    paths.push(path);
    keys.push(piece.key);
    flags.push((foreign || piece.endsAtPort ? END_FOREIGN : 0) | (piece.startsAtPort ? START_FOREIGN : 0) | (piece.chain.dead && piece.final ? END_DEAD : 0));
    owners.push(piece);
    if (paths.length % YIELD_EVERY === 0) yield;
  }
  const ghosts = new Map<number, number[]>();
  for (const id of ids) for (const from of layout.pieces[id]!.pred) {
    if (local.has(from)) continue;
    (ghosts.get(from) ?? ghosts.set(from, []).get(from)!).push(local.get(id)!);
  }
  for (const [from, successors] of ghosts) {
    const piece = layout.pieces[from]!;
    const line = ghostLine(piece);
    const path = pathOf(draftOf(piece, line, -1), line.ys, paths.length, piece.key);
    path.succ = Int32Array.from(successors);
    path.prefer = path.succ;
    path.terminal = false;
    paths.push(path);
    keys.push(piece.key);
    flags.push(GHOST);
    owners.push(undefined);
  }
  markMerges(paths, owners);
  for (const path of paths) path.curv = pathCurvature(path);
  const flagBytes = Uint8Array.from(flags);
  const info: StreetJunctionInfo[] = junctions.map(group => ({ id: group.id, kind: 'seam', paths: Int32Array.from(group.members) }));
  return { graph: { paths, buckets: bucketize(paths, flagBytes), junctions: info }, flags: flagBytes, keys };
}

export function* sp070LanesSteps(road: Sp070Road, ports: readonly Sp070Port[]): Generator<void, Sp070Lanes, void> {
  const layout = yield* layoutSteps(road, ports);
  const built = new Map<string, StreetTileLanes | null>();
  return {
    has: (i, j) => layout.byTile.has(tileKey(i, j)),
    tiles: () => [...layout.byTile.keys()].map(key => key.split(',').map(Number) as [number, number]),
    *tile(i, j) {
      const key = tileKey(i, j);
      if (built.has(key)) return built.get(key)!;
      const lanes = yield* tileSteps(layout, i, j);
      built.set(key, lanes);
      return lanes;
    },
  };
}
