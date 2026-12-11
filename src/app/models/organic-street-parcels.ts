import { districtCellAt, freezeDistrict } from './organic-district-geometry';
import type { NativeParcelAsset, NativeParcelMeasure, NativeParcelUse } from './organic-district-parcels';
import type { RegionCoord } from './regional-plan';
import type { BlockFace, FaceRun, StreetGeometry, StreetSurface } from './organic-street-geometry';
import { parseStreetUse, streetUse, type StreetLandUseAt, type StreetTier, type StreetUse, type StreetZone } from './organic-street-landuse';
import type { StreetEdge, StreetNetwork, StreetPointCm } from './organic-street-network';
import { artworkSite } from './organic-street-artwork-spacing';
import { hash2 } from './utils';

export const STREET_PARCELS_VERSION = 'organic-street-parcels-v1';

export const FRONT_SETBACK_CM = 200;
export const LOT_GAP_CM = 80;
// The building box must stay strictly inside the lot ring: its back corner sits at half - SEAM_CM, so a 10 cm gap leaves ~3 cm each side (rounding is +-0.5 cm). Do not shrink it.
export const ATTACHED_GAP_CM = 10;
export const RETAIL_INTERVAL = 3;
export const SLIDE_CM = 100;
export const LOT_CLEAR_CM = 20;
export const MIN_LOT_FRONTAGE_CM = 600;
export const MIN_LOT_DEPTH_CM = 800;
export const MIN_LOT_AREA_CM2 = 600 * 800;

const CINEMA_RECIPE = /[/-]cinema\//;
const MURAL_RECIPE = /\/mural-[^/]+\//;
const SEAM_CM = 2;

export const EDGE_CM = 2;

const OVERLAP_EPS = 1e-6;
const CAMERA_FACING = 0.5;
const PROBE_CM = 300;
const SEED_VARIANTS = 12;
const CIVIC_REACH_CM = 6000;
const CIVIC_SHARE = 2;
const KIT_FAMILY: Readonly<Partial<Record<StreetZone, { readonly narrow: number; readonly yard: number }>>> = {
  residential: { narrow: 0.25, yard: 0.75 },
  suburb: { narrow: 0, yard: 0.9 },
  commercial: { narrow: 0.4, yard: 0 },
};
const CORNER_SHARE: Readonly<Partial<Record<StreetZone, number>>> = { downtown: 0.7, commercial: 0.7, residential: 0.2, suburb: 0.1 };
const CORNER_TURN_DEG: Readonly<Partial<Record<StreetZone, readonly [number, number]>>> = { downtown: [75, 105], commercial: [75, 105], residential: [60, 120], suburb: [60, 120] };
const CORNER_RUN_MAX_CM = 1000;
const CORNER_REACH_CM = 1000;
const TANGENT_CM = 300;
const UINT32 = 0x100000000;
const GARDEN_SHARE = 0.18;
const FULL_HEIGHT_SHARE = 0.35;
const MURAL_SHARE = 0.2;
const VILLA_MIN_ROW_LENGTH = 5;
const VILLA_MIN_WIDTH_SHARE = 0.8;

export type StreetParcelUse = 'residential' | 'retail' | StreetUse;

export interface StreetLot {
  readonly id: string;
  readonly faceId: string;
  readonly runIndex: number;
  readonly edgeId: string;
  readonly side: 'left' | 'right';
  readonly outer: readonly StreetPointCm[];
}

export interface StreetPlacement {
  readonly id: string;
  readonly lotId: string;
  readonly use: StreetParcelUse;
  readonly zone: StreetZone;
  readonly styleSlot: number;
  readonly seed: number;
  readonly recipeId: string;
  readonly xCm: number;
  readonly zCm: number;
  readonly yaw: number;
  readonly halfWidthCm: number;
  readonly halfDepthCm: number;
}

export interface StreetCollider {
  readonly id: string;
  readonly placementId: string;
  readonly center: StreetPointCm;
  readonly half: StreetPointCm;
  readonly yaw: number;
  readonly cell: RegionCoord;
}

export interface StreetOpenSpace {
  readonly id: string;
  readonly faceId: string;
  readonly kind: 'park' | 'lawn';
  readonly outer: readonly StreetPointCm[];
  readonly holes: readonly (readonly StreetPointCm[])[];
}

export interface StreetParcels {
  readonly version: typeof STREET_PARCELS_VERSION;
  readonly seed: string;
  readonly lots: readonly StreetLot[];
  readonly placements: readonly StreetPlacement[];
  readonly colliders: readonly StreetCollider[];
  readonly openSpaces: readonly StreetOpenSpace[];
}

export interface ParcelViolation {
  readonly kind: 'lot-not-simple' | 'lot-outside-face' | 'lot-overlap' | 'lot-too-small' | 'coverage-mismatch'
    | 'footprint-outside-lot' | 'obb-mismatch' | 'obb-overlap' | 'obb-road-overlap' | 'no-frontage' | 'non-integer';
  readonly ids: readonly string[];
}

type Pt = StreetPointCm;
type Ring = readonly Pt[];
type RingClass = 'inside' | 'outside' | 'boundary';

interface Box { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }

interface Kit {
  readonly use: StreetParcelUse;
  readonly zone: StreetZone;
  readonly styleSlot: number;
  readonly seed: number;
  readonly asset: NativeParcelAsset;
  readonly gap: number;
  readonly hx: number;
  readonly hz: number;
}

interface Frame {
  readonly mid: Pt;
  readonly t: Pt;
  readonly n: Pt;
  readonly d0: number;
}

interface Obb {
  readonly c: Pt;
  readonly hx: number;
  readonly hz: number;
  readonly u: Pt;
  readonly v: Pt;
}

interface RunWindow { from: number; to: number }

interface RunContext {
  readonly artworkSites: Set<string>;
  readonly network: StreetNetwork;
  readonly measure: NativeParcelMeasure;
  readonly face: BlockFace;
  readonly faceLots: StreetLot[];
  readonly exclusions: readonly Ring[];
  readonly civicExclusions: readonly Ring[];
  readonly landUse?: StreetLandUseAt;
  readonly yawQuantum?: number;
  readonly windows: Map<number, RunWindow>;
  readonly out: { readonly lots: StreetLot[]; readonly placements: StreetPlacement[]; readonly colliders: StreetCollider[] };
}

function sequence(key: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193);
  return hash >>> 0;
}

function cross(o: Pt, a: Pt, b: Pt): number { return (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x); }

function area2(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    sum += a.x * b.z - b.x * a.z;
  }
  return sum;
}

function boxOf(points: Ring): Box {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ };
}

function boxesMeet(a: Box, b: Box): boolean {
  return a.minX <= b.maxX && b.minX <= a.maxX && a.minZ <= b.maxZ && b.minZ <= a.maxZ;
}

function onSegment(p: Pt, a: Pt, b: Pt): boolean {
  return cross(a, b, p) === 0 && p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x)
    && p.z >= Math.min(a.z, b.z) && p.z <= Math.max(a.z, b.z);
}

function segmentsTouch(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = Math.sign(cross(a, b, c)), d2 = Math.sign(cross(a, b, d));
  const d3 = Math.sign(cross(c, d, a)), d4 = Math.sign(cross(c, d, b));
  if (d1 * d2 < 0 && d3 * d4 < 0) return true;
  return onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
}

function ringClass(p: Pt, ring: Ring): RingClass {
  let hit = false;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    if (onSegment(p, a, b)) return 'boundary';
    if ((a.z > p.z) === (b.z > p.z)) continue;
    const side = cross(a, b, p);
    if (b.z > a.z ? side > 0 : side < 0) hit = !hit;
  }
  return hit ? 'inside' : 'outside';
}

function selfIntersects(ring: Ring): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!, c = ring[(i + 2) % n]!;
    if (onSegment(c, a, b) || onSegment(a, b, c)) return true;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segmentsTouch(a, b, ring[j]!, ring[(j + 1) % n]!)) return true;
    }
  }
  return false;
}

export function ringsTouch(a: Ring, b: Ring): boolean {
  if (!boxesMeet(boxOf(a), boxOf(b))) return false;
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (segmentsTouch(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!)) return true;
    }
  }
  return ringClass(a[0]!, b) !== 'outside' || ringClass(b[0]!, a) !== 'outside';
}

export function strictlyInside(ring: Ring, outer: Ring): boolean {
  if (ring.some(p => ringClass(p, outer) !== 'inside')) return false;
  const box = boxOf(ring);
  for (let j = 0; j < outer.length; j++) {
    const c = outer[j]!, d = outer[(j + 1) % outer.length]!;
    if (!boxesMeet(box, { minX: Math.min(c.x, d.x), maxX: Math.max(c.x, d.x), minZ: Math.min(c.z, d.z), maxZ: Math.max(c.z, d.z) })) continue;
    for (let i = 0; i < ring.length; i++) {
      if (segmentsTouch(ring[i]!, ring[(i + 1) % ring.length]!, c, d)) return false;
    }
  }
  return true;
}

export function runPoints(outer: Ring, run: FaceRun): Pt[] {
  const n = outer.length;
  const count = run.from === run.to ? n : (run.to - run.from + n) % n;
  return Array.from({ length: count + 1 }, (_, k) => outer[(run.from + k) % n]!);
}

export function cumulative(points: readonly Pt[]): number[] {
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1]! + Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.z - points[i - 1]!.z));
  return cum;
}

export function pointAt(points: readonly Pt[], cum: readonly number[], s: number): Pt {
  for (let i = 1; i < points.length; i++) {
    if (cum[i]! < s) continue;
    const length = cum[i]! - cum[i - 1]!;
    const f = length > 0 ? (s - cum[i - 1]!) / length : 0;
    const a = points[i - 1]!, b = points[i]!;
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
  }
  return points[points.length - 1]!;
}

function useFor(cls: string, slot: number): StreetParcelUse {
  if (cls === 'P3' || cls === 'P4') return 'retail';
  if (cls === 'P2' && slot % RETAIL_INTERVAL === 0) return 'retail';
  return 'residential';
}

function kitFor(measure: NativeParcelMeasure, use: StreetParcelUse, seed: number, zone: StreetZone, styleSlot: number): Kit | null {
  const asset = measure(use, seed);
  if (!asset) return null;
  const b = asset.bounds;
  if (![b.minX, b.maxX, b.minZ, b.maxZ].every(Number.isFinite)) return null;
  const hx = Math.ceil(Math.max(Math.abs(b.minX), Math.abs(b.maxX)) * 100);
  const hz = Math.ceil(Math.max(Math.abs(b.minZ), Math.abs(b.maxZ)) * 100);
  const frontage = 2 * (hx + LOT_CLEAR_CM), depth = FRONT_SETBACK_CM + 2 * hz;
  if (hx <= 0 || hz <= 0 || frontage < MIN_LOT_FRONTAGE_CM || depth < MIN_LOT_DEPTH_CM || frontage * depth < MIN_LOT_AREA_CM2) return null;
  const gap = ['narrow', 'yard'].includes(parseStreetUse(use)?.tier ?? '') ? ATTACHED_GAP_CM : LOT_GAP_CM;
  return { use, zone, styleSlot, seed, asset, gap, hx, hz };
}

function pickKit(measure: NativeParcelMeasure, use: StreetParcelUse, seed: number): Kit | null {
  const zone = (u: StreetParcelUse): StreetZone => u === 'retail' ? 'commercial' : 'residential';
  return kitFor(measure, use, seed, zone(use), 0) ?? (use === 'retail' ? kitFor(measure, 'residential', seed, 'residential', 0) : null);
}

function ringDistance(p: Pt, ring: Ring): number {
  const box = boxOf(ring);
  return Math.hypot(Math.max(box.minX - p.x, 0, p.x - box.maxX), Math.max(box.minZ - p.z, 0, p.z - box.maxZ));
}

function camera(n: Pt): boolean {
  return (n.x + n.z) * Math.SQRT1_2 > CAMERA_FACING;
}

function streetKits(ctx: RunContext, runIndex: number, points: readonly Pt[], cum: readonly number[], s0: number, id: string, edgeClass: string): Kit[] {
  const length = cum[cum.length - 1]!;
  const probe = pointAt(points, cum, Math.min(s0 + PROBE_CM, length));
  const found = ctx.landUse!(probe);
  const seed = sequence(`${STREET_PARCELS_VERSION}/${ctx.network.seed}/${id}`);
  const civic = ctx.civicExclusions.some(ring => ringDistance(probe, ring) < CIVIC_REACH_CM) && sequence(`${STREET_PARCELS_VERSION}/civic/${ctx.network.seed}/${id}`) % CIVIC_SHARE === 0;
  const zone: StreetZone = civic ? 'civic' : found.zone === 'residential' && (edgeClass === 'P3' || edgeClass === 'P4') ? 'commercial' : found.zone;
  const start = pointAt(points, cum, s0);
  const run = Math.hypot(probe.x - start.x, probe.z - start.z) || 1;
  const cameraFacing = camera({ x: -(probe.z - start.z) / run, z: (probe.x - start.x) / run });
  const tier: StreetTier = !cameraFacing && hash2(seed, 154) < FULL_HEIGHT_SHARE ? 'full' : 'low';
  const family = KIT_FAMILY[zone];
  const familyRoll = sequence(`${STREET_PARCELS_VERSION}/narrow/${ctx.network.seed}/${ctx.face.id}:${runIndex}`) / UINT32;
  const narrow = !!family && familyRoll < family.narrow;
  const yard = !!family && !narrow && familyRoll < family.narrow + family.yard;
  const tiers: StreetTier[] = [tier, tier === 'low' ? 'smallLow' : 'small'];
  if (narrow) tiers.unshift('narrow');
  if (yard) tiers.unshift('yard');
  const variety = hash2(seed, 153);
  if (!narrow && !yard && (zone === 'residential' || zone === 'commercial' || zone === 'downtown') && variety < GARDEN_SHARE) {
    tiers.unshift('garden');
  }
  if (!narrow && tier === 'full' && (zone === 'commercial' || zone === 'downtown') && variety >= GARDEN_SHARE && variety < GARDEN_SHARE + MURAL_SHARE) {
    tiers.unshift(probe.x + probe.z < start.x + start.z ? 'muralRight' : 'muralLeft');
  }
  const kits = tiers.map(t => kitFor(ctx.measure, streetUse(found.styleSlot, zone, t), seed % SEED_VARIANTS, zone, found.styleSlot)).filter((kit): kit is Kit => !!kit);
  const cinema = kits.find(kit => CINEMA_RECIPE.test(kit.asset.recipeId));
  if (cinema) {
    for (let offset = 1; offset < SEED_VARIANTS; offset++) {
      const alternate = kitFor(ctx.measure, cinema.use, (cinema.seed + offset) % SEED_VARIANTS, zone, found.styleSlot);
      if (!alternate || CINEMA_RECIPE.test(alternate.asset.recipeId)) continue;
      kits.push(alternate);
      break;
    }
  }
  return kits;
}

function frameFor(points: readonly Pt[], cum: readonly number[], s0: number, s1: number, kit: Kit): Frame | null {
  const p0 = pointAt(points, cum, s0), p1 = pointAt(points, cum, s1);
  const length = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  if (length < 2 * kit.hx + Math.min(2 * LOT_CLEAR_CM, kit.gap)) return null;
  const t = { x: (p1.x - p0.x) / length, z: (p1.z - p0.z) / length };
  const n = { x: -t.z, z: t.x };
  const chain = points.filter((_, i) => cum[i]! > s0 && cum[i]! < s1);
  const d0 = Math.max(0, ...chain.map(q => (q.x - p0.x) * n.x + (q.z - p0.z) * n.z));
  return { mid: { x: (p0.x + p1.x) / 2, z: (p0.z + p1.z) / 2 }, t, n, d0 };
}

function lotRing(frame: Frame, kit: Kit): Pt[] {
  const { mid, t, n, d0 } = frame;
  const w = kit.hx + LOT_CLEAR_CM;
  const front = d0 + LOT_CLEAR_CM, back = d0 + FRONT_SETBACK_CM + 2 * kit.hz + LOT_CLEAR_CM;
  const corner = (lateral: number, depth: number): Pt => ({
    x: Math.round(mid.x + t.x * lateral + n.x * depth), z: Math.round(mid.z + t.z * lateral + n.z * depth),
  });
  return [corner(-w, front), corner(w, front), corner(w, back), corner(-w, back)];
}

// lotViolations reads outer[1]-outer[0] as frontage and outer[2]-outer[1] as depth, so the ring starts at the back corners.
function frontRing(points: readonly Pt[], cum: readonly number[], s0: number, s1: number, frame: Frame, kit: Kit): Pt[] {
  const { mid, t, n, d0 } = frame;
  const p0 = pointAt(points, cum, s0), p1 = pointAt(points, cum, s1);
  const half = Math.hypot(p1.x - p0.x, p1.z - p0.z) / 2;
  const sEnd = s1 - SEAM_CM;
  const back = d0 + FRONT_SETBACK_CM + 2 * kit.hz + LOT_CLEAR_CM;
  const at = (lateral: number): Pt => ({ x: mid.x + t.x * lateral + n.x * back, z: mid.z + t.z * lateral + n.z * back });
  const inward = (p: Pt): Pt => ({ x: p.x + n.x * EDGE_CM, z: p.z + n.z * EDGE_CM });
  const front = [p0, ...points.filter((_, i) => cum[i]! > s0 && cum[i]! < sEnd), pointAt(points, cum, sEnd)].map(inward);
  const ring = [at(half - SEAM_CM), at(-half), ...front].map(p => ({ x: Math.round(p.x), z: Math.round(p.z) }));
  return ring.filter((p, i) => i === 0 || p.x !== ring[i - 1]!.x || p.z !== ring[i - 1]!.z);
}

function fitsFace(face: BlockFace, ring: Ring, faceLots: readonly StreetLot[], exclusions: readonly Ring[]): boolean {
  return strictlyInside(ring, face.outer) && faceLots.every(lot => !ringsTouch(ring, lot.outer)) && exclusions.every(ex => !ringsTouch(ring, ex));
}

function centerOf(frame: Frame, kit: Kit): Pt {
  const depth = frame.d0 + FRONT_SETBACK_CM + kit.hz;
  return { x: Math.round(frame.mid.x + frame.n.x * depth), z: Math.round(frame.mid.z + frame.n.z * depth) };
}

function yawOf(frame: Frame): number { return Math.atan2(-frame.n.x, -frame.n.z); }

/** Math.atan2 differs by an ULP between JS engines; streamed tiles round it so every runtime builds the same bytes. */
function quantized(yaw: number, quantum: number | undefined): number {
  return quantum ? Math.round(yaw / quantum) * quantum : yaw;
}

function emit(ctx: RunContext, runIndex: number, slot: number | string, kit: Kit, frame: Frame, ring: Ring): void {
  const { face, out } = ctx;
  const run = face.runs[runIndex]!;
  const id = `${face.id}:${runIndex}:${slot}`;
  const { x: xCm, z: zCm } = centerOf(frame, kit);
  const yaw = quantized(yawOf(frame), ctx.yawQuantum);
  const lot: StreetLot = { id, faceId: face.id, runIndex, edgeId: run.source.edgeId!, side: run.source.side!, outer: ring };
  const placement: StreetPlacement = {
    id: `${id}:building`, lotId: id, use: kit.use, zone: kit.zone, styleSlot: kit.styleSlot, seed: kit.seed, recipeId: kit.asset.recipeId, xCm, zCm, yaw,
    halfWidthCm: kit.hx, halfDepthCm: kit.hz,
  };
  ctx.faceLots.push(lot);
  out.lots.push(lot);
  out.placements.push(placement);
  out.colliders.push({
    id: `${id}:collider`, placementId: placement.id, center: { x: xCm, z: zCm }, half: { x: kit.hx, z: kit.hz }, yaw,
    cell: districtCellAt({ x: xCm / 100, z: zCm / 100 }),
  });
}

function frontValid(ring: Ring): boolean {
  return ring.length >= 4 && !lotTooSmall(ring) && !selfIntersects(ring) && area2(ring) > 0;
}

function tryKits(ctx: RunContext, runIndex: number, slot: number, kits: readonly Kit[], points: readonly Pt[], cum: readonly number[], s0: number, end: number): number | null {
  for (const kit of kits) {
    const s1 = s0 + 2 * kit.hx + kit.gap;
    if (s1 > end) continue;
    const frame = frameFor(points, cum, s0, s1, kit);
    if (!frame) continue;
    const recipe = kit.asset.recipeId;
    const artwork = CINEMA_RECIPE.test(recipe) ? 'cinema' : MURAL_RECIPE.test(recipe) ? 'mural' : null;
    let artworkKey: string | undefined;
    if (artwork) {
      const site = artworkSite(ctx.face.outer[0]!, centerOf(frame, kit), Math.hypot(kit.hx, kit.hz));
      if (site === null) continue;
      artworkKey = `${artwork}/${site}`;
      if (ctx.artworkSites.has(artworkKey)) continue;
    }
    const front = ctx.landUse ? frontRing(points, cum, s0, s1, frame, kit) : null;
    const sealed = front && frontValid(front) && fitsFace(ctx.face, front, ctx.faceLots, ctx.exclusions);
    if (!sealed && kit.gap < LOT_GAP_CM) continue;
    const ring = sealed ? front : lotRing(frame, kit);
    if (ring !== front && !fitsFace(ctx.face, ring, ctx.faceLots, ctx.exclusions)) continue;
    emit(ctx, runIndex, slot, kit, frame, ring);
    if (artworkKey !== undefined) ctx.artworkSites.add(artworkKey);
    return s1;
  }
  return null;
}

interface RowSpan { readonly slot: number; readonly start: number; readonly end: number; readonly placement: StreetPlacement }

function replaceRowsWithVilla(ctx: RunContext, runIndex: number, points: readonly Pt[], cum: readonly number[], rows: readonly RowSpan[]): void {
  const { slot, start, placement } = rows[0]!;
  const { end } = rows[2]!;
  const { lotId, styleSlot, seed } = placement;
  const kit = kitFor(ctx.measure, streetUse(styleSlot, 'residential', 'villa'), seed, 'residential', styleSlot);
  const cost = kit?.asset.renderCost;
  if (!kit || !cost) return;
  let triangles = 0, pieces = 0;
  for (const { placement: row } of rows) {
    const old = ctx.measure(row.use, row.seed)?.renderCost;
    if (!old) return;
    triangles += old.triangles;
    pieces += old.pieces;
  }
  // Leave triangle headroom for the changed parcel and lawn clipping.
  if (cost.triangles * 2 > triangles || cost.pieces >= pieces) return;
  const frame = frameFor(points, cum, start, end, kit);
  if (!frame || end - start > 2 * kit.hx / VILLA_MIN_WIDTH_SHARE) return;
  const ring = frontRing(points, cum, start, end, frame, kit);
  const replaced = new Set(rows.map(({ placement: row }) => row.lotId));
  const remaining = ctx.faceLots.filter(lot => !replaced.has(lot.id));
  if (!frontValid(ring) || !fitsFace(ctx.face, ring, remaining, ctx.exclusions)) return;
  const out: RunContext['out'] = { lots: [], placements: [], colliders: [] };
  emit({ ...ctx, faceLots: [], out }, runIndex, slot, kit, frame, ring);
  const index = ctx.out.placements.findIndex(row => row.lotId === lotId);
  ctx.faceLots.splice(ctx.faceLots.findIndex(lot => lot.id === lotId), rows.length, ...out.lots);
  ctx.out.lots.splice(index, rows.length, ...out.lots);
  ctx.out.placements.splice(index, rows.length, ...out.placements);
  ctx.out.colliders.splice(index, rows.length, ...out.colliders);
}

function placeRun(ctx: RunContext, runIndex: number, edgeClass: string): (() => void) | undefined {
  const { network, face, measure } = ctx;
  const points = runPoints(face.outer, face.runs[runIndex]!);
  const cum = cumulative(points);
  const window = ctx.windows.get(runIndex);
  const length = Math.min(cum[cum.length - 1]!, window?.to ?? Infinity);
  const groups: RowSpan[][] = [];
  let rows: RowSpan[] = [];
  let s0 = window?.from ?? 0, slot = 0;
  while (s0 < length) {
    const id = `${face.id}:${runIndex}:${slot}`;
    const kits = ctx.landUse
      ? streetKits(ctx, runIndex, points, cum, s0, id, edgeClass)
      : [pickKit(measure, useFor(edgeClass, slot), sequence(`${STREET_PARCELS_VERSION}/${network.seed}/${id}`))].filter((kit): kit is Kit => !!kit);
    if (!kits.some(kit => s0 + 2 * kit.hx + kit.gap <= length)) break;
    const next = tryKits(ctx, runIndex, slot, kits, points, cum, s0, length);
    if (next === null) s0 += SLIDE_CM;
    else {
      const placement = ctx.out.placements.at(-1)!;
      if (placement.zone === 'residential' && placement.recipeId.includes('/row-')) {
        const previous = rows.at(-1);
        if (previous && s0 - previous.end > SLIDE_CM) rows = [];
        if (!rows.length) groups.push(rows);
        rows.push({ slot, start: s0, end: next, placement });
      } else rows = [];
      const attached = placement.recipeId.includes('/row-');
      const groupSize = placement.zone === 'residential' ? VILLA_MIN_ROW_LENGTH : 3;
      const openPassage = ctx.landUse && (!attached || (slot + 1) % groupSize === 0);
      s0 = next + (openPassage ? Math.round(350 + 250 * hash2(placement.seed, slot)) : 0);
      slot++;
    }
  }
  const longRows = groups.filter(group => group.length >= VILLA_MIN_ROW_LENGTH);
  if (!longRows.length) return;
  return () => {
    for (const group of longRows) {
      for (let first = 1; first + 3 < group.length; first += 5) {
        replaceRowsWithVilla(ctx, runIndex, points, cum, group.slice(first, first + 3));
      }
    }
  };
}

function unit(a: Pt, b: Pt): Pt {
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return { x: (b.x - a.x) / length, z: (b.z - a.z) / length };
}

function leftOf(t: Pt): Pt { return { x: -t.z, z: t.x }; }

function normalAt(points: readonly Pt[], cum: readonly number[], s: number): Pt {
  const i = Math.max(1, cum.findIndex(c => c >= s));
  return leftOf(unit(points[i - 1]!, points[i]!));
}

function along(v: Pt, a: Pt, b: Pt): number { return (a.x - b.x) * v.x + (a.z - b.z) * v.z; }

function between(points: readonly Pt[], cum: readonly number[], lo: number, hi: number): Pt[] {
  return points.filter((_, i) => cum[i]! > lo && cum[i]! < hi);
}

export function offsetInward(path: readonly Pt[], cm: number): Pt[] {
  const dirs = path.slice(1).map((p, i) => unit(path[i]!, p));
  return path.map((p, i) => {
    const a = dirs[i - 1] ?? dirs[i]!, b = dirs[i] ?? a;
    const nx = -(a.z + b.z), nz = a.x + b.x, length = Math.hypot(nx, nz) || 1;
    return { x: p.x + nx / length * cm, z: p.z + nz / length * cm };
  });
}

function crossing(pa: Pt, na: Pt, pb: Pt, nb: Pt): Pt | null {
  const det = nb.x * na.z - na.x * nb.z;
  if (Math.abs(det) < 1e-6) return null;
  const dx = pb.x - pa.x, dz = pb.z - pa.z;
  const lambda = (nb.x * dz - nb.z * dx) / det, mu = (na.x * dz - na.z * dx) / det;
  return lambda > 0 && mu > 0 ? { x: pa.x + na.x * lambda, z: pa.z + na.z * lambda } : null;
}

function setWindow(ctx: RunContext, runIndex: number, patch: Partial<RunWindow>): void {
  const window = ctx.windows.get(runIndex) ?? { from: 0, to: Infinity };
  ctx.windows.set(runIndex, { from: Math.max(window.from, patch.from ?? 0), to: Math.min(window.to, patch.to ?? Infinity) });
}

function cornerKit(ctx: RunContext, a: number, edgeClass: string, turn: number, at: Pt, c: number): Kit | null {
  const found = ctx.landUse!(at);
  const zone: StreetZone = found.zone === 'residential' && (edgeClass === 'P3' || edgeClass === 'P4') ? 'commercial' : found.zone;
  const range = CORNER_TURN_DEG[zone], share = CORNER_SHARE[zone];
  const interior = 180 - turn * 180 / Math.PI;
  if (!range || !share || interior < range[0] || interior > range[1]) return null;
  if (sequence(`${STREET_PARCELS_VERSION}/corner/${ctx.network.seed}/${ctx.face.id}:${c}`) / UINT32 >= share) return null;
  const seed = sequence(`${STREET_PARCELS_VERSION}/${ctx.network.seed}/${ctx.face.id}:${a}:c`);
  const houseTurn = zone === 'residential' || zone === 'suburb' ? 180 - Math.round(interior / 5) * 5 : undefined;
  return kitFor(ctx.measure, streetUse(found.styleSlot, zone, 'corner', houseTurn), seed % SEED_VARIANTS, zone, found.styleSlot);
}

function placeCorner(ctx: RunContext, c: number, a: number, b: number, edgeClass: string): void {
  const { face } = ctx;
  const around = runPoints(face.outer, face.runs[c]!);
  if (cumulative(around).at(-1)! >= CORNER_RUN_MAX_CM) return;
  const ptsA = runPoints(face.outer, face.runs[a]!), cumA = cumulative(ptsA), lenA = cumA.at(-1)!;
  const ptsB = runPoints(face.outer, face.runs[b]!), cumB = cumulative(ptsB), lenB = cumB.at(-1)!;
  const ae = ptsA.at(-1)!, bs = ptsB[0]!;
  const tA = unit(pointAt(ptsA, cumA, Math.max(0, lenA - TANGENT_CM)), ae), tB = unit(bs, pointAt(ptsB, cumB, Math.min(lenB, TANGENT_CM)));
  const nA = leftOf(tA), nB = leftOf(tB);
  const sin = tA.x * tB.z - tA.z * tB.x, cos = tA.x * tB.x + tA.z * tB.z;
  const kit = sin > 0 ? cornerKit(ctx, a, edgeClass, Math.atan2(sin, cos), ae, c) : null;
  if (!kit) return;
  const reach = 2 * kit.hx + CORNER_REACH_CM;
  const d0A = Math.max(0, ...ptsA.filter((_, i) => cumA[i]! >= lenA - reach).map(p => along(nA, p, ae)));
  const d0B = Math.max(0, ...ptsB.filter((_, i) => cumB[i]! <= reach).map(p => along(nB, p, bs)));
  const wA = d0A + FRONT_SETBACK_CM;
  const lateral = Math.floor((along(nB, ae, bs) + Math.min(wA * cos, (wA + 2 * kit.hz) * cos) - FRONT_SETBACK_CM - d0B) / sin) - kit.hx;
  const frame: Frame = { mid: { x: ae.x + tA.x * lateral, z: ae.z + tA.z * lateral }, t: tA, n: nA, d0: d0A };
  const centre = centerOf(frame, kit);
  const box = cornersOf(obbOf(centre, kit.hx, kit.hz, yawOf(frame)));
  const sA = lenA + lateral - kit.hx - LOT_CLEAR_CM, sB = Math.max(...box.map(p => along(tB, p, bs))) + LOT_CLEAR_CM;
  if (sA <= 0 || sB >= lenB) return;
  const pa = pointAt(ptsA, cumA, sA), pb = pointAt(ptsB, cumB, sB);
  const x = crossing(pa, normalAt(ptsA, cumA, sA), pb, normalAt(ptsB, cumB, sB));
  if (!x) return;
  const path = offsetInward([pa, ...between(ptsA, cumA, sA, lenA), ...around, ...between(ptsB, cumB, 0, sB), pb], EDGE_CM);
  // lotTooSmall reads ring[0]->ring[1] as frontage and ring[1]->ring[2] as depth, so the ring starts at P_B, X, P_A.
  const ring = [path.at(-1)!, x, path[0]!, ...path.slice(1, -1)].map(p => ({ x: Math.round(p.x), z: Math.round(p.z) }))
    .filter((p, i, all) => p.x !== all[(i + all.length - 1) % all.length]!.x || p.z !== all[(i + all.length - 1) % all.length]!.z);
  if (!frontValid(ring) || !fitsFace(face, ring, ctx.faceLots, ctx.exclusions) || box.some(p => ringClass(p, ring) !== 'inside')) return;
  emit(ctx, a, 'c', kit, frame, ring);
  setWindow(ctx, a, { to: sA - SEAM_CM });
  setWindow(ctx, b, { from: sB + 2 * SEAM_CM });
}

function placeCorners(ctx: RunContext, edges: readonly (StreetEdge | undefined)[]): void {
  const count = ctx.face.runs.length;
  ctx.face.runs.forEach((run, c) => {
    const a = (c + count - 1) % count, b = (c + 1) % count;
    const edgeA = edges[a], edgeB = edges[b];
    if (run.source.kind !== 'corner' || a === b || !edgeA || !edgeB || edgeA.role === 'roundabout' || edgeB.role === 'roundabout') return;
    placeCorner(ctx, c, a, b, edgeA.class);
  });
}

function copyRing(ring: Ring): Pt[] { return ring.map(p => ({ x: p.x, z: p.z })); }

export function buildStreetParcels(network: StreetNetwork, geometry: StreetGeometry, measure: NativeParcelMeasure, exclusions: readonly Ring[] = [], landUse?: StreetLandUseAt, yawQuantum?: number, blocked: readonly Ring[] = []): StreetParcels {
  const edges = new Map(network.edges.map(edge => [edge.id, edge]));
  const out = { lots: [] as StreetLot[], placements: [] as StreetPlacement[], colliders: [] as StreetCollider[] };
  const openSpaces: StreetOpenSpace[] = [];
  const artworkSites = new Set<string>();
  for (const face of geometry.faces) {
    const faceLots: StreetLot[] = [];
    const ctx: RunContext = { artworkSites, network, measure, face, faceLots, exclusions: [...exclusions, ...blocked], civicExclusions: exclusions, landUse, yawQuantum, windows: new Map(), out };
    const sides = face.runs.map(run => run.source.kind === 'edge' && run.source.side && run.source.edgeId ? edges.get(run.source.edgeId) : undefined);
    const island = sides.some(edge => edge) && sides.every(edge => !edge || edge.role === 'roundabout');
    if (!island) {
      if (landUse) placeCorners(ctx, sides);
      const finishRuns = sides.map((edge, runIndex) => edge && placeRun(ctx, runIndex, edge.class));
      for (const finish of finishRuns) finish?.();
    }
    openSpaces.push({
      id: `${face.id}:open`, faceId: face.id, kind: faceLots.length === 0 ? 'park' : 'lawn',
      outer: copyRing(face.outer), holes: faceLots.map(lot => copyRing(lot.outer).reverse()),
    });
  }
  return freezeDistrict({ version: STREET_PARCELS_VERSION, seed: network.seed, ...out, openSpaces });
}

function obbOf(center: Pt, hx: number, hz: number, yaw: number): Obb {
  return { c: center, hx, hz, u: { x: Math.cos(yaw), z: -Math.sin(yaw) }, v: { x: Math.sin(yaw), z: Math.cos(yaw) } };
}

function cornersOf(o: Obb): Pt[] {
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([a, b]) => ({
    x: o.c.x + o.u.x * a * o.hx + o.v.x * b * o.hz, z: o.c.z + o.u.z * a * o.hx + o.v.z * b * o.hz,
  }));
}

function projectionGap(axis: Pt, a: readonly Pt[], b: readonly Pt[]): number {
  const pa = a.map(p => p.x * axis.x + p.z * axis.z), pb = b.map(p => p.x * axis.x + p.z * axis.z);
  return Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb));
}

function obbsOverlap(a: Obb, b: Obb): boolean {
  if (Math.hypot(a.c.x - b.c.x, a.c.z - b.c.z) > Math.hypot(a.hx, a.hz) + Math.hypot(b.hx, b.hz)) return false;
  const ca = cornersOf(a), cb = cornersOf(b);
  return [a.u, a.v, b.u, b.v].every(axis => projectionGap(axis, ca, cb) > OVERLAP_EPS);
}

function edgeCrossesObb(o: Obb, a: Pt, b: Pt): boolean {
  const local = (p: Pt): Pt => ({ x: (p.x - o.c.x) * o.u.x + (p.z - o.c.z) * o.u.z, z: (p.x - o.c.x) * o.v.x + (p.z - o.c.z) * o.v.z });
  const p = local(a), q = local(b);
  let tMin = 0, tMax = 1;
  for (const [start, delta, half] of [[p.x, q.x - p.x, o.hx], [p.z, q.z - p.z, o.hz]] as const) {
    if (Math.abs(delta) < 1e-12) {
      if (Math.abs(start) >= half) return false;
      continue;
    }
    const t1 = (-half - start) / delta, t2 = (half - start) / delta;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }
  return tMax - tMin > OVERLAP_EPS;
}

function obbHitsSurface(o: Obb, corners: readonly Pt[], surface: StreetSurface): boolean {
  const covered = (p: Pt): boolean => ringClass(p, surface.outer) === 'inside' && !surface.holes.some(hole => ringClass(p, hole) === 'inside');
  if (corners.some(covered)) return true;
  return [surface.outer, ...surface.holes].some(ring => ring.some((a, i) => edgeCrossesObb(o, a, ring[(i + 1) % ring.length]!)));
}

function group<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(key(item), [...(groups.get(key(item)) ?? []), item]);
  return groups;
}

function samePoints(a: Ring, b: Ring): boolean {
  return a.length === b.length && a.every((p, i) => p.x === b[i]!.x && p.z === b[i]!.z);
}

function lotTooSmall(ring: Ring): boolean {
  const frontage = Math.hypot(ring[1]!.x - ring[0]!.x, ring[1]!.z - ring[0]!.z);
  const depth = ring.length > 2 ? Math.hypot(ring[2]!.x - ring[1]!.x, ring[2]!.z - ring[1]!.z) : 0;
  return frontage < MIN_LOT_FRONTAGE_CM || depth < MIN_LOT_DEPTH_CM || area2(ring) / 2 < MIN_LOT_AREA_CM2;
}

function lotViolations(faces: ReadonlyMap<string, BlockFace>, lots: readonly StreetLot[]): ParcelViolation[] {
  const out: ParcelViolation[] = [];
  for (const lot of lots) {
    const face = faces.get(lot.faceId);
    if (lot.outer.length < 3 || area2(lot.outer) <= 0 || selfIntersects(lot.outer)) out.push({ kind: 'lot-not-simple', ids: [lot.id] });
    else {
      if (!face || !strictlyInside(lot.outer, face.outer)) out.push({ kind: 'lot-outside-face', ids: [lot.id] });
      if (lotTooSmall(lot.outer)) out.push({ kind: 'lot-too-small', ids: [lot.id] });
    }
  }
  for (const faceLots of group(lots, lot => lot.faceId).values()) {
    for (let i = 0; i < faceLots.length; i++) {
      for (let j = i + 1; j < faceLots.length; j++) {
        if (ringsTouch(faceLots[i]!.outer, faceLots[j]!.outer)) out.push({ kind: 'lot-overlap', ids: [faceLots[i]!.id, faceLots[j]!.id] });
      }
    }
  }
  return out;
}

function coverageViolations(geometry: StreetGeometry, parcels: StreetParcels): ParcelViolation[] {
  const out: ParcelViolation[] = [];
  const lotsByFace = group(parcels.lots, lot => lot.faceId);
  const spacesByFace = group(parcels.openSpaces, space => space.faceId);
  for (const face of geometry.faces) {
    const lots = lotsByFace.get(face.id) ?? [], spaces = spacesByFace.get(face.id) ?? [];
    const space = spaces[0];
    const bad = spaces.length !== 1 || !space || space.id !== `${face.id}:open` || !samePoints(space.outer, face.outer)
      || space.kind !== (lots.length === 0 ? 'park' : 'lawn') || space.holes.length !== lots.length
      || space.holes.some((hole, i) => !samePoints(hole, [...lots[i]!.outer].reverse()))
      || area2(space.outer) + space.holes.reduce((sum, hole) => sum + area2(hole), 0)
        + lots.reduce((sum, lot) => sum + area2(lot.outer), 0) !== face.area2;
    if (bad) out.push({ kind: 'coverage-mismatch', ids: [face.id] });
  }
  for (const space of parcels.openSpaces) {
    if (!geometry.faces.some(face => face.id === space.faceId)) out.push({ kind: 'coverage-mismatch', ids: [space.id] });
  }
  return out;
}

function placementViolations(parcels: StreetParcels): ParcelViolation[] {
  const out: ParcelViolation[] = [];
  const lots = new Map(parcels.lots.map(lot => [lot.id, lot]));
  const placements = new Map(parcels.placements.map(placement => [placement.id, placement]));
  const colliders = group(parcels.colliders, collider => collider.placementId);
  const placed = new Set(parcels.placements.map(placement => placement.lotId));
  for (const lot of parcels.lots) if (!placed.has(lot.id)) out.push({ kind: 'obb-mismatch', ids: [lot.id] });
  for (const collider of parcels.colliders) if (!placements.has(collider.placementId)) out.push({ kind: 'obb-mismatch', ids: [collider.id] });
  for (const placement of parcels.placements) {
    const own = colliders.get(placement.id) ?? [];
    const cell = districtCellAt({ x: placement.xCm / 100, z: placement.zCm / 100 });
    const collider = own[0];
    if (own.length !== 1 || !collider || collider.center.x !== placement.xCm || collider.center.z !== placement.zCm
      || collider.half.x !== placement.halfWidthCm || collider.half.z !== placement.halfDepthCm || collider.yaw !== placement.yaw
      || collider.cell.i !== cell.i || collider.cell.j !== cell.j) out.push({ kind: 'obb-mismatch', ids: [placement.id] });
    const lot = lots.get(placement.lotId);
    const corners = cornersOf(obbOf({ x: placement.xCm, z: placement.zCm }, placement.halfWidthCm, placement.halfDepthCm, placement.yaw));
    if (!lot || corners.some(corner => ringClass(corner, lot.outer) !== 'inside')) out.push({ kind: 'footprint-outside-lot', ids: [placement.id] });
  }
  return out;
}

function overlapViolations(parcels: StreetParcels, geometry: StreetGeometry): ParcelViolation[] {
  const out: ParcelViolation[] = [];
  const obbs = parcels.colliders.map(collider => obbOf(collider.center, collider.half.x, collider.half.z, collider.yaw));
  const reach = obbs.map(obb => Math.hypot(obb.hx, obb.hz));
  const widest = Math.max(0, ...reach);
  const order = obbs.map((_, index) => index).sort((a, b) => obbs[a]!.c.x - obbs[b]!.c.x || a - b);
  const pairs: [number, number][] = [];
  order.forEach((i, k) => {
    for (let m = k + 1; m < order.length; m++) {
      const j = order[m]!;
      if (obbs[j]!.c.x - obbs[i]!.c.x > reach[i]! + widest) break;
      if (obbsOverlap(obbs[i]!, obbs[j]!)) pairs.push(i < j ? [i, j] : [j, i]);
    }
  });
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  for (const [i, j] of pairs) out.push({ kind: 'obb-overlap', ids: [parcels.colliders[i]!.id, parcels.colliders[j]!.id] });
  const surfaces = geometry.surfaces.map(surface => ({ surface, box: boxOf(surface.outer) }));
  obbs.forEach((obb, i) => {
    const corners = cornersOf(obb), box = boxOf(corners);
    const hit = surfaces.find(entry => boxesMeet(box, entry.box) && obbHitsSurface(obb, corners, entry.surface));
    if (hit) out.push({ kind: 'obb-road-overlap', ids: [parcels.colliders[i]!.id, hit.surface.id] });
  });
  return out;
}

function frontageViolations(network: StreetNetwork, geometry: StreetGeometry, parcels: StreetParcels): ParcelViolation[] {
  const out: ParcelViolation[] = [];
  const faces = new Map(geometry.faces.map(face => [face.id, face]));
  const edges = new Set(network.edges.map(edge => edge.id));
  const internal = new Set(geometry.junctions.flatMap(junction => junction.internalEdgeIds));
  const placements = new Map(parcels.placements.map(placement => [placement.lotId, placement]));
  for (const lot of parcels.lots) {
    const face = faces.get(lot.faceId), run = face?.runs[lot.runIndex], placement = placements.get(lot.id);
    const valid = !!face && !!run && !!placement && run.source.kind === 'edge' && run.source.edgeId === lot.edgeId
      && run.source.side === lot.side && edges.has(lot.edgeId) && !internal.has(lot.edgeId);
    if (!valid) {
      out.push({ kind: 'no-frontage', ids: [lot.id] });
      continue;
    }
    const o = { x: Math.sin(placement.yaw), z: Math.cos(placement.yaw) };
    const nearest = runPoints(face.outer, run).reduce((best, p) =>
      Math.hypot(p.x - placement.xCm, p.z - placement.zCm) < Math.hypot(best.x - placement.xCm, best.z - placement.zCm) ? p : best);
    if (o.x * (nearest.x - placement.xCm) + o.z * (nearest.z - placement.zCm) <= 0) out.push({ kind: 'no-frontage', ids: [lot.id] });
  }
  return out;
}

function integerViolations(parcels: StreetParcels): ParcelViolation[] {
  const out: ParcelViolation[] = [];
  const bad = (ring: Ring): boolean => ring.some(p => !Number.isInteger(p.x) || !Number.isInteger(p.z));
  for (const lot of parcels.lots) if (bad(lot.outer)) out.push({ kind: 'non-integer', ids: [lot.id] });
  for (const space of parcels.openSpaces) if (bad(space.outer) || space.holes.some(bad)) out.push({ kind: 'non-integer', ids: [space.id] });
  for (const p of parcels.placements) {
    if (![p.xCm, p.zCm, p.halfWidthCm, p.halfDepthCm].every(Number.isInteger)) out.push({ kind: 'non-integer', ids: [p.id] });
  }
  for (const c of parcels.colliders) if (bad([c.center, c.half])) out.push({ kind: 'non-integer', ids: [c.id] });
  return out;
}

export function validateStreetParcels(network: StreetNetwork, geometry: StreetGeometry, parcels: StreetParcels): readonly ParcelViolation[] {
  const faces = new Map(geometry.faces.map(face => [face.id, face]));
  return [
    ...integerViolations(parcels), ...lotViolations(faces, parcels.lots), ...coverageViolations(geometry, parcels),
    ...placementViolations(parcels), ...frontageViolations(network, geometry, parcels), ...overlapViolations(parcels, geometry),
  ];
}
