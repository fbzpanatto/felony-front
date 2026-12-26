import { ShapeUtils, Vector2, Vector3 } from 'three';
import { pacer } from '../../city/street-pacer';
import type { EdgePaint } from '../real-road/road-border';
import { EDGE_INSET, RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import type { TownBarriers } from './town-walls';

/** Line steps in cm, street heights in cm steps, walk widths in dm, and 0 for a street, 1 for a roundabout, 2 for a bridge, 4 more for a height that is final. */
type Kerb = readonly [line: readonly number[], heights: readonly number[], walks: readonly number[], kinds: readonly number[]];
/** Ring steps in cm and street heights in cm steps; the marked ones are final. */
type Opening = readonly [ring: readonly number[], heights: readonly number[], kept?: readonly number[]];

/** Kerbs and open asphalt of one level of a tile, laid out offline around the union of its streets (`kerb_outline.py`). */
export interface TileOutline {
  readonly kerbs: readonly Kerb[];
  readonly paving: readonly Opening[];
}

/** Half the asphalt drawn with a kerb: enough to close the joint between its gutter and the street. */
const RIM = .15;
const STEP = 4;
const PAVED_STEP = 2.5;
const SETBACK = RAIL_OFFSET + EDGE_INSET - .13;
const CM = 100, DM = 10;
const KEPT = 4;
/** Over how many metres the slope of the street gives open asphalt its shading. */
const LEAN_M = 1.5;

type Height = (x: number, z: number, near?: number) => number;

/** Asphalt between the street strips, with the normals of the street surface. */
export interface Paving { vertices: number[]; indices: number[]; normals: number[] }

function* points(steps: readonly number[]): Generator<[number, number]> {
  let x = 0, z = 0;
  for (let k = 0; k < steps.length; k += 2) yield [(x += steps[k]) / CM, (z += steps[k + 1]) / CM];
}

function sums(steps: readonly number[], unit: number): number[] {
  let sum = 0;
  return steps.map(step => (sum += step) / unit);
}

/** The outline of each piece of asphalt that no street covers, as x, z pairs, and the height of the road there. */
export function openingRings(outline: TileOutline): { ring: number[]; y: number }[] {
  return outline.paving.map(([ring, heights]) => ({ ring: [...points(ring)].flat(), y: heights[0] / CM }));
}

/**
 * A point of a kerb line, with the direction it runs in: the land is on its right, on the side of (tz, -tx).
 * `near` is the height of its street, or where a corner climbs from one street to another the kerb's own, `kept` as it is.
 */
export interface KerbPoint { x: number; z: number; near: number; kept: boolean; walk: number; kind: number; tx: number; tz: number; meters: number }

type Bare = Omit<KerbPoint, 'tx' | 'tz' | 'meters'>;

function decode([line, heights, walks, kinds]: Kerb): Bare[] {
  const near = sums(heights, CM), found: Bare[] = [];
  let k = 0;
  for (const [x, z] of points(line)) {
    const point = { x, z, near: near[k], kept: kinds[k] >= KEPT, walk: walks[k] / DM, kind: kinds[k] % KEPT }, last = found[found.length - 1];
    // The first and the last point only give the line its direction where it runs on in another tile or level.
    if (last && k > 1 && k < kinds.length - 1) {
      const parts = Math.ceil(Math.hypot(x - last.x, z - last.z) / STEP);
      for (let i = 1; i < parts; i++) {
        const t = i / parts, at = (a: number, b: number) => a + (b - a) * t;
        found.push({ x: at(last.x, x), z: at(last.z, z), near: at(last.near, point.near), kept: last.kept, walk: at(last.walk, point.walk), kind: last.kind });
      }
    }
    found.push(point);
    k++;
  }
  return found;
}

/** The points of a kerb line that are drawn in this tile. */
export function kerbPoints(kerb: Kerb): KerbPoint[] {
  const line = decode(kerb), found: KerbPoint[] = [];
  let meters = 0;
  for (let k = 1; k < line.length - 1; k++) {
    const point = line[k], before = line[k - 1], after = line[k + 1];
    const a = Math.hypot(point.x - before.x, point.z - before.z) || 1, b = Math.hypot(after.x - point.x, after.z - point.z) || 1;
    const tx = (point.x - before.x) / a + (after.x - point.x) / b, tz = (point.z - before.z) / a + (after.z - point.z) / b;
    const size = Math.hypot(tx, tz) || 1;
    found.push({ ...point, tx: tx / size, tz: tz / size, meters });
    meters += b;
  }
  return found;
}

/** Points on the kerb lines and across the open asphalt, never more than a few metres apart, with the height of the street there. */
export function* outlinePoints({ kerbs, paving }: TileOutline): Generator<[x: number, z: number, y: number]> {
  for (const kerb of kerbs) for (const { x, z, near } of decode(kerb).slice(1, -1)) yield [x, z, near];
  for (const [steps, rises] of paving) {
    const near = sums(rises, CM);
    for (const [x, z, k, next, t] of rim(steps)) yield [x, z, near[k] + (near[next] - near[k]) * t];
  }
}

/** The outline of an opening at least every few metres: each point with the corners before and after it and how far it is between them. */
function* rim(steps: readonly number[]): Generator<[x: number, z: number, before: number, after: number, t: number]> {
  const corners = [...points(steps)];
  for (let k = 0; k < corners.length; k++) {
    const next = (k + 1) % corners.length, [x, z] = corners[k], [u, w] = corners[next];
    const parts = Math.max(1, Math.ceil(Math.hypot(u - x, w - z) / PAVED_STEP));
    for (let i = 0; i < parts; i++) yield [x + (u - x) * i / parts, z + (w - z) * i / parts, k, next, i / parts];
  }
}

/** The kerbs of a tile as narrow road sections with the land on their right, and the asphalt between them and the streets. */
export function* drawOutline(outline: TileOutline, sections: RoadSection[], spans: number[], barriers: TownBarriers, level: Height) {
  const walks = new Map<RoadSection, number>(), settled = new Set<RoadSection>();
  const pause = pacer();
  for (const kerb of outline.kerbs) {
    if (pause()) yield;
    let last: { x: number; z: number; y: number } | undefined;
    for (const { x, z, near, kept, walk, kind, tx, tz, meters } of kerbPoints(kerb)) {
      const y = kept ? near : level(x, z, near), reach = RIM + RAIL_OFFSET;
      const section: RoadSection = {
        p: new Vector3(x - tz * reach, 0, z + tx * reach), tx, tz, radius: RIM, meters, divider: 0, leftCut: 0, rightCut: 0, pavementBands: 1,
        gutters: kind ? 0 : 2, layout: { radius: RIM, lanes: 1, travelLanes: 1, divider: 0, structure: kind === 2 ? 'bridge' : 'road' },
      };
      section.p.y = kept ? near : level(section.p.x, section.p.z, near);
      if (last) {
        spans.push(sections.length - 1);
        barriers.add(last.x, last.z, x, z, true, last.y + .16, y + .16);
      }
      sections.push(section);
      walks.set(section, walk);
      if (kept) settled.add(section);
      last = { x, z, y };
    }
  }
  const paving: Paving = { vertices: [], indices: [], normals: [] };
  for (const opening of outline.paving) {
    if (pause()) yield;
    pave(opening, paving, level);
  }
  return {
    paving, lines: true,
    skipEdge: (s: RoadSection, side: -1 | 1) => side < 0 || !walks.has(s),
    settled: (s: RoadSection) => settled.has(s),
    walkWidth: (s: RoadSection) => walks.get(s) ?? 0,
    edgeLine: (s: RoadSection): EdgePaint => {
      const reach = RIM + RAIL_OFFSET - SETBACK;
      return { x: s.p.x + s.tz * reach, z: s.p.z - s.tx * reach, nx: s.tz, nz: -s.tx };
    },
  };
}

function pave([steps, rises, kept]: Opening, { vertices, indices, normals }: Paving, level: Height) {
  const ring: Vector2[] = [], heights: number[] = [], near = sums(rises, CM);
  for (const [x, z, k, next, t] of rim(steps)) {
    const at = (n: number) => kept?.[n] ? near[n] : level(x, z, near[n]);
    ring.push(new Vector2(x, z));
    heights.push(t ? at(k) * (1 - t) + at(next) * t : at(k));
  }
  const base = vertices.length / 3;
  ring.forEach(({ x, y }, k) => {
    vertices.push(x, heights[k], y);
    // The triangles themselves are too thin: a centimetre of rounding would tilt them out of the light of the street beside them.
    const here = level(x, y, heights[k]);
    const dx = (here - level(x + LEAN_M, y, heights[k])) / LEAN_M, dz = (here - level(x, y + LEAN_M, heights[k])) / LEAN_M;
    const size = Math.hypot(dx, 1, dz);
    normals.push(dx / size, 1 / size, dz / size);
  });
  for (const [a, b, c] of ShapeUtils.triangulateShape(ring, [])) {
    const p = ring[a], q = ring[b], r = ring[c], up = (q.x - p.x) * (r.y - p.y) < (q.y - p.y) * (r.x - p.x);
    indices.push(base + a, base + (up ? b : c), base + (up ? c : b));
  }
}
