import { STREET_BORDER_STUB_CM, STREET_HALF_EXTENT_CM, streetEdgeSamples, streetHalfWidthsCm, type StreetNetwork, type StreetNode, type StreetPointCm } from './organic-street-network';
import { BRIDGE_MAX_GRADE } from './world-bridges';

export const FLYOVER_CLEARANCE_M = 4.5;
export const FLYOVER_DECK_DEPTH_M = 0.9;
export const FLYOVER_CREST_M = FLYOVER_CLEARANCE_M + FLYOVER_DECK_DEPTH_M;
export const FLYOVER_GRADE = 0.07;
export const FLYOVER_CURVE_M = 12;
export const FLYOVER_RAMP_M = FLYOVER_CREST_M / FLYOVER_GRADE + FLYOVER_CURVE_M;
export const FLYOVER_CUT_MARGIN_M = 15;
export const FLYOVER_STUB_MARGIN_M = 10;
export const FLYOVER_BODY_Y = 0.3;
export const FLYOVER_WALL_M = 0.5;
export const FLYOVER_TILE_MARGIN_CM = 1000;
const FLYOVER_FACE_GAP_M = 1;
const SPINE_SAMPLE_CM = 50;

const LINE_TOLERANCE_CM = 5;
const REACH_M = 1;

export interface StreetFlyover {
  readonly i: number;
  readonly j: number;
  readonly cx: number;
  readonly cz: number;
  readonly dx: number;
  readonly dz: number;
  readonly halfM: number;
  readonly curbM: number;
}

export interface FlyoverSample { s: number; lateral: number; y: number; dy: number }
export interface OverpassSample extends FlyoverSample { flyover: StreetFlyover | null }

export const flyoverToeM = (f: StreetFlyover): number => f.halfM + FLYOVER_RAMP_M;

export function flyoverProfile(halfM: number, dM: number): { readonly y: number; readonly slope: number } {
  const u = halfM + FLYOVER_RAMP_M - dM;
  if (u <= 0) return { y: 0, slope: 0 };
  if (u >= FLYOVER_RAMP_M) return { y: FLYOVER_CREST_M, slope: 0 };
  const g = FLYOVER_GRADE, c = FLYOVER_CURVE_M;
  if (u < c) return { y: g * u * u / (2 * c), slope: -g * u / c };
  if (u <= FLYOVER_RAMP_M - c) return { y: g * (u - c / 2), slope: -g };
  const rest = FLYOVER_RAMP_M - u;
  return { y: FLYOVER_CREST_M - g * rest * rest / (2 * c), slope: -g * rest / c };
}

export const FLYOVER_PARAPET_START = FLYOVER_RAMP_M - Math.sqrt(2 * FLYOVER_CURVE_M * FLYOVER_BODY_Y / FLYOVER_GRADE);
export const FLYOVER_PARAPET_EASE = 6;

// Both straight ramps use the same cross sections measured from the end of the flat deck.
function rampStations() {
  const marks = [0];
  function span(a: number, b: number, step: number) {
    const count = Math.ceil((b-a)/step);
    for (let k = 1; k <= count; k++) marks.push(a + (b-a)*k/count);
  }
  const end = FLYOVER_RAMP_M - FLYOVER_CURVE_M;
  span(0, FLYOVER_CURVE_M, 3);
  span(FLYOVER_CURVE_M, end, 14);
  span(end, FLYOVER_RAMP_M, 3);
  for (let k = 0; k <= FLYOVER_PARAPET_EASE; k += 1.5) marks.push(FLYOVER_PARAPET_START-k);
  return marks.sort((a,b) => a-b).map(d => ({ d, y: flyoverProfile(0,d).y }));
}

export const FLYOVER_RAMP = rampStations();

export function flyoverAt(f: StreetFlyover, x: number, z: number, out: FlyoverSample): void {
  const rx = x - f.cx, rz = z - f.cz;
  out.s = rx * f.dx + rz * f.dz;
  out.lateral = -rx * f.dz + rz * f.dx;
  const d = Math.abs(out.s) - f.halfM;
  if (d <= 0 || d >= FLYOVER_RAMP_M) {
    out.y = d <= 0 ? FLYOVER_CREST_M : 0;
    out.dy = 0;
    return;
  }
  let lo = 0, hi = FLYOVER_RAMP.length-1;
  while (hi-lo > 1) {
    const mid = (lo+hi) >> 1;
    if (FLYOVER_RAMP[mid]!.d <= d) lo = mid;
    else hi = mid;
  }
  const a = FLYOVER_RAMP[lo]!, b = FLYOVER_RAMP[hi]!;
  const slope = (b.y-a.y)/(b.d-a.d);
  out.y = a.y + slope*(d-a.d);
  out.dy = out.s < 0 ? -slope : slope;
}

export function flyoverReaches(f: StreetFlyover, x: number, z: number): boolean {
  const rx = x - f.cx, rz = z - f.cz;
  return Math.abs(rx * f.dx + rz * f.dz) <= flyoverToeM(f) + REACH_M && Math.abs(-rx * f.dz + rz * f.dx) <= f.curbM + FLYOVER_WALL_M + REACH_M;
}

export function flyoverFootprintCm(f: StreetFlyover): readonly StreetPointCm[] {
  const along = (flyoverToeM(f) + 0.5) * 100, across = (f.curbM + 0.6) * 100;
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => ({
    x: Math.round(f.cx * 100 + f.dx * along * a - f.dz * across * b),
    z: Math.round(f.cz * 100 + f.dz * along * a + f.dx * across * b),
  }));
}

export function flyoverFrameCm(f: StreetFlyover, origin: { readonly x: number; readonly z: number }): { readonly cx: number; readonly cz: number } {
  return { cx: Math.round(f.cx * 100) - origin.x, cz: Math.round(f.cz * 100) - origin.z };
}

export function flyoverZoneM(f: StreetFlyover): number {
  return flyoverToeM(f) + FLYOVER_CUT_MARGIN_M;
}

export function stubOf(network: StreetNetwork, side: -1 | 1): StreetNode | null {
  const at = side * (STREET_HALF_EXTENT_CM.z - STREET_BORDER_STUB_CM);
  const avenue = new Set(network.edges.filter(edge => edge.strokeId === 'avenue').flatMap(edge => [edge.from, edge.to]));
  return network.nodes.find(node => node.z === at && avenue.has(node.id)) ?? null;
}

function footprintFits(f: StreetFlyover, origin: { readonly x: number; readonly z: number }): boolean {
  const { cx, cz } = flyoverFrameCm(f, origin);
  const reach = (flyoverToeM(f) + FLYOVER_WALL_M) * 100, wide = (f.curbM + FLYOVER_WALL_M) * 100;
  const hx = STREET_HALF_EXTENT_CM.x - FLYOVER_TILE_MARGIN_CM, hz = STREET_HALF_EXTENT_CM.z - FLYOVER_TILE_MARGIN_CM;
  return [-1, 1].every(end => [-1, 1].every(side => {
    const x = cx + f.dx * reach * end - f.dz * wide * side, z = cz + f.dz * reach * end + f.dx * wide * side;
    return Math.abs(x) <= hx && Math.abs(z) <= hz;
  }));
}

/** `cut` holds the edge ids the carve removes, so they do not count as neighbours. */
export function flyoverNeighboursClear(network: StreetNetwork, f: StreetFlyover, origin: { readonly x: number; readonly z: number }, cut: ReadonlySet<string>): boolean {
  const { cx, cz } = flyoverFrameCm(f, origin);
  const lo = (f.halfM - 1) * 100, hi = (flyoverToeM(f) + 1) * 100;
  return network.edges.every(edge => {
    if (edge.strokeId === 'avenue' || edge.role === 'spine' || cut.has(edge.id)) return true;
    const reach = (f.curbM + FLYOVER_WALL_M + streetHalfWidthsCm(edge.class).b / 100) * 100;
    return streetEdgeSamples(network, edge).every(p => {
      const rx = p.x - cx, rz = p.z - cz;
      const s = Math.abs(rx * f.dx + rz * f.dz);
      return s < lo || s > hi || Math.abs(-rx * f.dz + rz * f.dx) > reach;
    });
  });
}

function deckHalfM(network: StreetNetwork, centre: { readonly x: number; readonly z: number }, dx: number, dz: number, curbM: number): number {
  const band = streetHalfWidthsCm('P4').b / 100, wall = curbM + FLYOVER_WALL_M;
  let reach = 0;
  for (const edge of network.edges) {
    if (edge.role !== 'spine') continue;
    for (const p of streetEdgeSamples(network, edge, SPINE_SAMPLE_CM)) {
      const rx = (p.x - centre.x) / 100, rz = (p.z - centre.z) / 100;
      const lateral = Math.abs(-rx * dz + rz * dx);
      if (lateral > wall + band) continue;
      reach = Math.max(reach, Math.abs(rx * dx + rz * dz) + Math.sqrt(band * band - Math.max(0, lateral - wall) ** 2));
    }
  }
  return reach === 0 ? 0 : Math.ceil((reach + FLYOVER_FACE_GAP_M) * 100) / 100;
}

export function planFlyover(i: number, j: number, network: StreetNetwork): StreetFlyover | null {
  const origin = { x: i * 2 * STREET_HALF_EXTENT_CM.x, z: j * 2 * STREET_HALF_EXTENT_CM.z };
  const { center } = network.features.roundabout;
  const north = stubOf(network, -1), south = stubOf(network, 1);
  if (!north || !south) return null;
  if (network.edges.some(edge => edge.strokeId === 'avenue' && edge.sagittaCm !== 0)) return null;
  const length = Math.hypot(south.x - north.x, south.z - north.z);
  const dx = (south.x - north.x) / length, dz = (south.z - north.z) / length;
  const off = (center.x - north.x) * dz - (center.z - north.z) * dx;
  if (Math.abs(off) > LINE_TOLERANCE_CM) return null;
  const curbM = streetHalfWidthsCm('P3').c / 100;
  const halfM = deckHalfM(network, center, dx, dz, curbM);
  if (halfM === 0) return null;
  const f: StreetFlyover = { i, j, cx: (center.x + origin.x) / 100, cz: (center.z + origin.z) / 100, dx, dz, halfM, curbM };
  const along = (node: StreetNode): number => Math.abs((node.x - center.x) * dx + (node.z - center.z) * dz) / 100;
  if (Math.min(along(north), along(south)) < flyoverToeM(f) + FLYOVER_STUB_MARGIN_M) return null;
  return footprintFits(f, origin) ? f : null;
}
