import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { SIDEWALK_H } from '../../models/city-levels';
import { districtCellAt, districtCellBounds, districtCellsFor, freezeDistrict, type DistrictBounds, type DistrictPoint } from '../../models/organic-district-geometry';
import { sampleOrganicDistrictSurface, sliceOrganicSurfaces, type DistrictElevationBoundary, type DistrictSurface, type OrganicDistrictPhysicalSurface } from '../../models/organic-district-surfaces';
import { districtPolygonArea, districtPolygonBounds } from '../../models/organic-junction-layout';
import type { StreetSurface, StreetSurfaceKind } from '../../models/organic-street-geometry';
import { streetParcelReferences, type StreetCity } from '../../models/organic-street-city';
import type { StreetTileCity } from '../../models/organic-street-tile-city';
import { streetTileOrigin } from '../../models/organic-street-region';
import { TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../../models/world-descriptor';
import { styleSlotAt } from '../../models/organic-street-landuse';
import { deckAt, type DeckSample, type RiverSpan } from '../../models/world-bridges';
import { flyoverFootprintCm, flyoverAt, flyoverReaches, flyoverToeM, FLYOVER_WALL_M, type OverpassSample, type StreetFlyover } from '../../models/world-overpasses';
import { courtyardPlots, streetCourtyard, type LocalCourtyardStreet, type ReservedLocalStreet } from '../../models/organic-street-pockets';
import { landmarkRing } from '../../models/organic-street-density';
import { EDGE_CM, type StreetPlacement } from '../../models/organic-street-parcels';
import type { StreetPointCm } from '../../models/organic-street-network';
import type { RegionCoord } from '../../models/regional-plan';
import type { GraphicsService } from '../graphics.service';
import { Buckets } from './buckets';
import { MEDIAN_MARGIN, MEDIAN_WALL_WIDTH, MedianFaces, medianJoint, type MedianJoint } from './median-wall';
import { Lot } from './lot';
import { buildOpenLot } from './parks';
import { PILOT_REMAP } from './pilot-remap';
import { buildStreetSquare, type StreetSquareSite } from './street-squares';
import { drawStreetPlanting, streetLandscaping, type StreetPlanting } from './street-landscaping';
import { drawOverpass, overpassGeometry, overpassTile, type OverpassPiece } from './street-overpass';
import { drawRiverBed, drawRiverDeck, riverGeometry, riverTile, type RiverBed, type RiverDeck } from './street-river';
import { CITY_STYLES } from './styles/catalog';
import type { BuildingStyle } from './styles/style';
import type { OpenUse } from './zones';
import type { PreparoDeChunk } from './chunk-mesh';
import type { OrganicChunkInspection } from './organic-district-chunks';
import { materializeOrganicDistrictNativeSteps } from './organic-district-native';
import { drain, pacer } from './street-pacer';
import { organicSurfaceGeometrySteps, type Paint, type SurfaceLift } from './organic-district-surfaces';
import { streetPaintByCell } from './organic-street-paint';
import { drawServiceMarker, SERVICE_ZONE_R } from './service-markers';
import type { StreetServiceSpot } from './street-services';
import type { ServiceZone } from '../city.service';
import { drawStreetCentralOffice, type StreetCentralOffice } from './street-central-office';
import { drawStreetCommercialRework, type StreetCommercialRework } from './street-commercial-reworks';
import { lotBoundaryContainsSolid, StreetLotContact, streetLotBoundaries, type StreetLotBoundaries } from './street-lot-boundaries';

export type StreetPhysicalSurface = Pick<OrganicDistrictPhysicalSurface, 'extent' | 'surfaces' | 'coverage' | 'cellSurfaces' | 'boundaries'>
  & { readonly cellBoundaries: Readonly<Record<string, readonly DistrictElevationBoundary[]>> };

type Style = Pick<DistrictSurface, 'kind' | 'finish' | 'y'>;
const ROAD_STYLE: Style = { kind: 'road', finish: 'asphalt', y: 0 };
const STRIP_STYLE: Readonly<Record<StreetSurfaceKind, Style>> = {
  carriageway: ROAD_STYLE,
  junction: { kind: 'junction', finish: 'asphalt', y: 0 },
  sidewalk: { kind: 'sidewalk', finish: 'paving', y: SIDEWALK_H },
  median: { kind: 'sidewalk', finish: 'grass', y: SIDEWALK_H },
  corner: { kind: 'sidewalk', finish: 'paving', y: SIDEWALK_H },
  cap: { kind: 'sidewalk', finish: 'paving', y: SIDEWALK_H },
  island: { kind: 'sidewalk', finish: 'grass', y: SIDEWALK_H },
};
const LOT_STYLE: Style = { kind: 'parcel', finish: 'paving', y: SIDEWALK_H };
const OPEN_STYLE: Style = { kind: 'parcel', finish: 'grass', y: SIDEWALK_H };

// Stub medians below this length render as asphalt, not a raised boulevard.
export const MEDIAN_MIN_LENGTH_M = 8;
const CURB_PROBE_M = 0.05;

interface MedianWall {
  readonly start: MedianJoint;
  readonly end: MedianJoint;
  readonly before: DistrictPoint;
  readonly after: DistrictPoint;
  readonly x: number;
  readonly z: number;
  readonly length: number;
  readonly yaw: number;
}

interface OpenSite {
  readonly xCm: number;
  readonly zCm: number;
  readonly sizeCm: number;
  readonly kind: OpenUse;
  readonly cx: number;
  readonly cy: number;
  readonly qi: number;
}

function isYard({ recipeId }: StreetPlacement): boolean {
  return recipeId.includes('/yard-');
}

function extendYardAccess(matrix: THREE.Matrix4, ring: readonly StreetPointCm[]): number {
  const inverse = matrix.clone().invert();
  const points = ring.map(({ x, z }) => new THREE.Vector3(x / 100, 0, z / 100).applyMatrix4(inverse));
  let front = 0.5;
  for (const [index, a] of points.entries()) {
    const b = points[(index + 1) % points.length]!;
    for (const x of [-0.5, 0.5]) {
      if ((a.x > x) === (b.x > x)) continue;
      front = Math.max(front, a.z + (b.z - a.z) * ((x - a.x) / (b.x - a.x)));
    }
  }
  // Bridge the lot inset and roundoff where the access meets the public walk.
  const extra = front - 0.5 + (EDGE_CM + 2) / (100 * Math.hypot(matrix.elements[8], matrix.elements[10]));
  matrix.multiply(new THREE.Matrix4().makeScale(1, 1, 1 + extra).setPosition(0, 0, extra / 2));
  return 1 + extra;
}

const cellKey = ({ i, j }: RegionCoord): string => `${i},${j}`;

function ringOf(ring: readonly StreetPointCm[]): THREE.Vector2[] {
  const points = ring.map(({ x, z }) => new THREE.Vector2(x / 100, z / 100));
  const first = points[0], last = points[points.length - 1];
  if (points.length > 1 && first.equals(last)) points.pop();
  return points;
}

export function medianLengthM(ring: readonly StreetPointCm[]): number {
  let perimeter = 0, area = 0;
  for (const [index, a] of ring.entries()) {
    const b = ring[(index + 1) % ring.length];
    perimeter += Math.hypot(b.x - a.x, b.z - a.z);
    area += a.x * b.z - b.x * a.z;
  }
  const half = perimeter / 200;
  return (half + Math.sqrt(Math.max(0, half * half - 4 * Math.abs(area) / 2e4))) / 2;
}

export function isMedianStub({ kind, outer }: StreetSurface): boolean {
  return kind === 'median' && medianLengthM(outer) < MEDIAN_MIN_LENGTH_M;
}

function styleOf(surface: StreetSurface): Style {
  if (surface.kind === 'cap' && surface.id.includes(':cap:')) return ROAD_STYLE;
  if (isMedianStub(surface)) return ROAD_STYLE;
  return STRIP_STYLE[surface.kind];
}

function triangulate(id: string, style: Style, outer: readonly StreetPointCm[], holes: readonly (readonly StreetPointCm[])[]): DistrictSurface[] {
  const contour = ringOf(outer), cutouts = holes.map(ringOf);
  const vertices = [...contour, ...cutouts.flat()];
  const triangles: DistrictSurface[] = [];
  for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, cutouts)) {
    let points: DistrictPoint[] = [a, b, c].map(index => ({ x: vertices[index].x, z: vertices[index].y }));
    const area = districtPolygonArea(points);
    if (area === 0) continue;
    if (area < 0) points = [points[0], points[2], points[1]];
    triangles.push({ id: `${id}/${triangles.length}`, ...style, points, bounds: districtPolygonBounds(points) });
  }
  return triangles;
}

function* curbBoundaries(city: StreetCity, ground: Pick<StreetPhysicalSurface, 'extent' | 'cellSurfaces'>): Generator<void, DistrictElevationBoundary[], void> {
  const rings = city.geometry.surfaces.filter(surface => surface.kind === 'median' && !isMedianStub(surface)).map(({ outer }) => outer);
  const lines: { points: readonly StreetPointCm[]; closed: boolean }[] = [
    ...city.geometry.curbs.map(({ ownerId, points }) => ({ points, closed: ownerId.includes(':hole:') })),
    ...rings.map(points => ({ points, closed: true })),
  ];
  const levelAt = (x: number, z: number): number => sampleOrganicDistrictSurface(ground, x, z)?.y ?? 0;
  const boundaries: DistrictElevationBoundary[] = [];
  const due = pacer();
  for (const { points, closed } of lines) {
    if (due()) yield;
    const count = closed ? points.length : points.length - 1;
    for (let index = 0; index < count; index++) {
      const a = points[index], b = points[(index + 1) % points.length];
      const start = { x: a.x / 100, z: a.z / 100 }, end = { x: b.x / 100, z: b.z / 100 };
      const length = Math.hypot(end.x - start.x, end.z - start.z);
      if (length < 1e-6) continue;
      const nx = -(end.z - start.z) / length * CURB_PROBE_M, nz = (end.x - start.x) / length * CURB_PROBE_M;
      const mx = (start.x + end.x) / 2, mz = (start.z + end.z) / 2;
      const left = levelAt(mx + nx, mz + nz), right = levelAt(mx - nx, mz - nz);
      if (Math.abs(left - right) < 1e-9) continue;
      const level: readonly [number, number] = [Math.min(left, right), Math.max(left, right)];
      boundaries.push(left > right ? { start, end, startY: level, endY: level } : { start: end, end: start, startY: level, endY: level });
    }
  }
  return boundaries;
}

function* buildPhysical(city: StreetCity, frame: DistrictBounds, reach: DistrictBounds, localStreets: ReadonlyMap<string, LocalCourtyardStreet>): Generator<void, StreetPhysicalSurface, void> {
  const { parcels } = city;
  const yards = new Set(parcels.placements.filter(isYard).map(({ lotId }) => lotId));
  const surfaces: DistrictSurface[] = [];
  const due = pacer();
  const lay = function* (shapes: readonly { readonly id: string; readonly style: Style; readonly outer: readonly StreetPointCm[]; readonly holes: readonly (readonly StreetPointCm[])[] }[]): Generator<void, void, void> {
    for (const { id, style, outer, holes } of shapes) {
      surfaces.push(...triangulate(id, style, outer, holes));
      if (due()) yield;
    }
  };
  yield* lay(city.geometry.surfaces.map(surface => ({ id: surface.id, style: styleOf(surface), outer: surface.outer, holes: surface.holes })));
  yield* lay(parcels.openSpaces.map(({ id, outer, holes }) => ({ id, style: OPEN_STYLE, outer, holes })));
  yield* lay(parcels.lots.map(({ id, outer }) => ({ id, style: yards.has(id) ? OPEN_STYLE : LOT_STYLE, outer, holes: [] })));
  yield* lay([...localStreets].flatMap(([id, { road, walk }]) => [
    { id: `${id}:local-walk`, style: { ...STRIP_STYLE.sidewalk, y: SIDEWALK_H + 0.004 }, outer: walk, holes: [] },
    { id: `${id}:local-road`, style: { ...ROAD_STYLE, y: SIDEWALK_H + 0.008 }, outer: road, holes: [] },
  ]));
  const cells = districtCellsFor(reach);
  const first = districtCellBounds(cells[0]), last = districtCellBounds(cells[cells.length - 1]);
  const cellSurfaces: Record<string, DistrictSurface[]> = {};
  for (const surface of surfaces) {
    for (const cell of districtCellsFor(surface.bounds)) (cellSurfaces[cellKey(cell)] ??= []).push(surface);
    if (due()) yield;
  }
  const extent = { minX: first.minX, maxX: last.maxX, minZ: first.minZ, maxZ: last.maxZ };
  const boundaries = yield* curbBoundaries(city, { extent, cellSurfaces });
  const cellBoundaries: Record<string, DistrictElevationBoundary[]> = {};
  for (const boundary of boundaries) {
    for (const cell of districtCellsFor(districtPolygonBounds([boundary.start, boundary.end]))) (cellBoundaries[cellKey(cell)] ??= []).push(boundary);
    if (due()) yield;
  }
  for (const shape of [...surfaces, ...boundaries]) {
    freezeDistrict(shape);
    if (due()) yield;
  }
  for (const lists of [cellSurfaces, cellBoundaries]) for (const list of Object.values(lists)) Object.freeze(list);
  const physical: StreetPhysicalSurface = { extent, surfaces, coverage: [frame], cellSurfaces, boundaries, cellBoundaries };
  for (const part of [extent, surfaces, physical.coverage, cellSurfaces, boundaries, cellBoundaries]) Object.freeze(part);
  freezeDistrict(extent);
  freezeDistrict(frame);
  return Object.freeze(physical);
}

type PaintList = readonly Paint[];

interface CellParts {
  readonly owned: string[];
  readonly referenced: string[];
  readonly owners: string[];
}

interface TileData {
  readonly key: string;
  readonly rect: DistrictBounds;
  readonly physical: StreetPhysicalSurface;
  readonly lotBoundaries: StreetLotBoundaries;
  readonly lotProtection: { active: boolean };
  readonly paint: ReadonlyMap<string, PaintList>;
  readonly parts: ReadonlyMap<string, CellParts>;
  readonly claims: ReadonlyMap<string, readonly string[]>;
  readonly props: ReadonlyMap<string, StreetPlacement>;
  readonly yardRings: ReadonlyMap<string, readonly StreetPointCm[]>;
  readonly sites: ReadonlyMap<string, readonly OpenSite[]>;
  readonly squares: ReadonlyMap<string, readonly StreetSquareSite[]>;
  readonly plantings: ReadonlyMap<string, readonly StreetPlanting[]>;
  readonly medianWalls: ReadonlyMap<string, readonly MedianWall[]>;
  readonly riverBeds: ReadonlyMap<string, readonly RiverBed[]>;
  readonly riverDecks: ReadonlyMap<string, readonly RiverDeck[]>;
  readonly riverSpans: readonly RiverSpan[];
  readonly overpass: ReadonlyMap<string, readonly OverpassPiece[]>;
  readonly flyovers: readonly StreetFlyover[];
  readonly cells: ReadonlySet<string>;
}

const OVERHANG_M = 260;
const WHOLE_KEY = '*';
const SURFACES_PER_BATCH = 16;
const grow = (bounds: DistrictBounds, by: number): DistrictBounds => ({ minX: bounds.minX - by, maxX: bounds.maxX + by, minZ: bounds.minZ - by, maxZ: bounds.maxZ + by });

function* sliceInBatches(ground: Pick<OrganicDistrictPhysicalSurface, 'extent' | 'surfaces' | 'coverage'>, bounds: DistrictBounds): Generator<void, DistrictSurface[], void> {
  const pieces: DistrictSurface[] = [];
  const due = pacer();
  for (let at = 0; at < ground.surfaces.length; at += SURFACES_PER_BATCH) {
    pieces.push(...sliceOrganicSurfaces({ extent: ground.extent, coverage: [ground.extent], surfaces: ground.surfaces.slice(at, at + SURFACES_PER_BATCH) }, bounds));
    if (due()) yield;
  }
  pieces.push(...sliceOrganicSurfaces({ ...ground, surfaces: [] }, bounds));
  return pieces;
}

function push<V>(map: Map<string, V[]>, key: string, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function medianWallsOf({ outer }: StreetSurface, claim: (at: DistrictPoint, box: DistrictBounds) => string, walls: Map<string, MedianWall[]>): void {
  const ring = ringOf(outer).filter((p, i, points) => !p.equals(points[(i + 1) % points.length])).map(({ x, y }) => ({ x, z: y }));
  const inward = Math.sign(districtPolygonArea(ring));
  if (!inward) return;
  const joints = ring.map((a, i) => medianJoint(ring[(i + ring.length - 1) % ring.length], a, ring[(i + 1) % ring.length], inward));
  const segments = ring.map((a, index) => {
    const b = ring[(index + 1) % ring.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    const inset = (MEDIAN_WALL_WIDTH / 2 + MEDIAN_MARGIN) * inward / length;
    const x = (a.x + b.x) / 2 - dz * inset, z = (a.z + b.z) / 2 + dx * inset;
    return { x, z, length, yaw: Math.atan2(-dz, dx) };
  });
  for (const [index, segment] of segments.entries()) {
    const next = (index + 1) % segments.length, prev = (index + segments.length - 1) % segments.length;
    const start = joints[inward > 0 ? index : next], end = joints[inward > 0 ? next : index];
    const before = segments[inward > 0 ? prev : next], after = segments[inward > 0 ? next : prev];
    const bounds = districtPolygonBounds([start.outer, start.inner, end.outer, end.inner]);
    push(walls, claim(segment, bounds), { ...segment, start, end, before, after });
  }
}

function* buildTile(key: string, city: StreetCity & { readonly flyover?: StreetFlyover; readonly localStreets?: readonly ReservedLocalStreet[] }, rect: DistrictBounds, reach: DistrictBounds, seed: string): Generator<void, TileData, void> {
  const { parcels } = city;
  const paint = yield* streetPaintByCell(city, reach);
  const parts = new Map<string, CellParts>();
  const cells = new Set<string>();
  for (const cell of districtCellsFor(reach)) {
    const id = cellKey(cell);
    cells.add(id);
    parts.set(id, { owned: [], referenced: [], owners: [] });
  }
  const due = pacer();
  for (const { cell, id, owner, owned } of streetParcelReferences(parcels)) {
    const part = parts.get(cellKey(cell));
    if (part) {
      if (owned) part.owned.push(id);
      else {
        part.referenced.push(id);
        const ownerKey = cellKey(owner);
        if (!part.owners.includes(ownerKey)) part.owners.push(ownerKey);
      }
    }
    if (due()) yield;
  }
  const claims = new Map<string, string[]>();
  const claim = (at: DistrictPoint, box: DistrictBounds): string => {
    const owner = cellKey(districtCellAt(at));
    for (const cell of districtCellsFor(box)) {
      const id = cellKey(cell);
      cells.add(id);
      if (id !== owner) claims.set(id, [...new Set([...(claims.get(id) ?? []), owner])]);
    }
    return owner;
  };
  const sites = new Map<string, OpenSite[]>(), squares = new Map<string, StreetSquareSite[]>();
  const plantings = new Map<string, StreetPlanting[]>(), medianWalls = new Map<string, MedianWall[]>();
  for (const { xCm, zCm, sizeCm, kind, ci, cj, qi } of city.landmarks) {
    const half = sizeCm / 200, x = xCm / 100, z = zCm / 100;
    push(sites, claim({ x, z }, { minX: x - half, maxX: x + half, minZ: z - half, maxZ: z + half }), { xCm, zCm, sizeCm, kind, cx: ci, cy: cj, qi });
  }
  const faces = new Map(city.geometry.faces.map(face => [face.id, face.outer]));
  for (const { faceId, hub, gates, roll } of city.pockets) {
    const faceOuter = faces.get(faceId)!;
    const xs = faceOuter.map(p => p.x / 100), zs = faceOuter.map(p => p.z / 100);
    push(squares, claim({ x: hub.x / 100, z: hub.z / 100 }, { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }), { faceOuter, hub, gates, roll });
  }
  yield;
  const spaces = new Map(parcels.openSpaces.map(space => [space.faceId, space]));
  const exclusions = city.landmarks.map(landmarkRing);
  const localStreets = new Map(city.localStreets?.map(street => [street.faceId, street]));
  if (city.flyover) exclusions.push([...flyoverFootprintCm(city.flyover)]);
  for (const face of city.geometry.faces) {
    const space = spaces.get(face.id);
    if (!space) continue;
    const street = localStreets.get(face.id);
    const court = street ?? streetCourtyard(face, space, exclusions);
    if (!court) continue;
    const { hub } = court;
    const plots = courtyardPlots(face, space, court, exclusions, street);
    const gates = street?.gates ?? court.gates;
    const bounds = districtPolygonBounds([hub, ...gates, ...plots.flatMap(plot => plot.envelope)].map(p => ({ x: p.x / 100, z: p.z / 100 })));
    push(squares, claim({ x: hub.x / 100, z: hub.z / 100 }, grow(bounds, 5)), { faceOuter: face.outer, hub, gates, roll: 0, courtyard: true, plots, localStreet: !!street });
    yield;
  }
  const physical = yield* buildPhysical(city, rect, reach, localStreets);
  const lotBoundaries = yield* streetLotBoundaries(city, localStreets);
  for (const key of lotBoundaries.keys()) cells.add(key);
  const medians = city.geometry.surfaces.filter(surface => surface.kind === 'median' && !isMedianStub(surface));
  for (const median of medians) medianWallsOf(median, claim, medianWalls);
  for (const planting of streetLandscaping(city, medians)) {
    const x = planting.at.x / 100, z = planting.at.z / 100, r = planting.clearanceCm / 100;
    push(plantings, claim({ x, z }, { minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r }), planting);
  }
  const riverBeds = new Map<string, RiverBed[]>(), riverDecks = new Map<string, RiverDeck[]>();
  const river = riverTile(seed, rect, city.network, city.geometry);
  for (const bed of river.beds) push(riverBeds, claim(bed.at, bed.box), bed);
  for (const deck of river.decks) {
    const reachM = deck.length / 2 + deck.halfWidth;
    push(riverDecks, claim({ x: deck.x, z: deck.z }, { minX: deck.x - reachM, maxX: deck.x + reachM, minZ: deck.z - reachM, maxZ: deck.z + reachM }), deck);
  }
  const overpass = new Map<string, OverpassPiece[]>();
  if (city.flyover) for (const piece of overpassTile(city.flyover)) push(overpass, claim(piece.at, piece.box), piece);
  yield;
  const rings = new Map(parcels.lots.map(lot => [lot.id, lot.outer]));
  const props = new Map<string, StreetPlacement>(), yardRings = new Map<string, readonly StreetPointCm[]>();
  for (const placement of parcels.placements) {
    props.set(placement.id, placement);
    if (isYard(placement)) yardRings.set(placement.id, rings.get(placement.lotId)!);
  }
  return { key, rect, physical, lotBoundaries, lotProtection: { active: false }, paint, parts, claims, props, yardRings, sites, squares, plantings, medianWalls, riverBeds, riverDecks, riverSpans: river.spans, overpass, flyovers: city.flyover ? [city.flyover] : [], cells };
}

function wholeRect(city: StreetCity): DistrictBounds {
  const { x, z } = city.network.halfExtentCm;
  return { minX: -x / 100, maxX: x / 100, minZ: -z / 100, maxZ: z / 100 };
}

function tileRectM(i: number, j: number): DistrictBounds {
  const { x, z } = streetTileOrigin(i, j);
  return { minX: x / 100 - TILE_WIDTH_M / 2, maxX: x / 100 + TILE_WIDTH_M / 2, minZ: z / 100 - TILE_DEPTH_M / 2, maxZ: z / 100 + TILE_DEPTH_M / 2 };
}

export function tileKeyOf(i: number, j: number): string {
  return `${i},${j}`;
}

// The max side rounds like districtCellsFor: a tile that only touches the grown bounds is not near, or its cells would wait for a tile that never lists them.
function cityTilesNear(bounds: DistrictBounds, by: number): readonly { readonly i: number; readonly j: number }[] {
  const found: { i: number; j: number }[] = [];
  const i0 = Math.round((bounds.minX - by) / TILE_WIDTH_M), i1 = Math.ceil((bounds.maxX + by) / TILE_WIDTH_M - 0.5) || 0;
  const j0 = Math.round((bounds.minZ - by) / TILE_DEPTH_M), j1 = Math.ceil((bounds.maxZ + by) / TILE_DEPTH_M - 0.5) || 0;
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (tileKind(i, j) === 'street-city') found.push({ i, j });
  return found;
}

const DECK_PROBE: DeckSample = { y: 0, dy: 0, tx: 0, tz: 0 };
const FLYOVER_PROBE = { s: 0, lateral: 0, y: 0, dy: 0 };

function underFlyover(flyover: StreetFlyover, x: number, z: number): boolean {
  flyoverAt(flyover, x, z, FLYOVER_PROBE);
  return Math.abs(FLYOVER_PROBE.s) <= flyoverToeM(flyover) && Math.abs(FLYOVER_PROBE.lateral) <= flyover.curbM + FLYOVER_WALL_M;
}

function deckLift(spans: readonly RiverSpan[], cell: DistrictBounds): SurfaceLift | null {
  const near = spans.filter(({ box }) => box.maxX >= cell.minX && box.minX <= cell.maxX && box.maxZ >= cell.minZ && box.minZ <= cell.maxZ);
  if (near.length === 0) return null;
  const box = {
    minX: Math.min(...near.map(span => span.box.minX)), maxX: Math.max(...near.map(span => span.box.maxX)),
    minZ: Math.min(...near.map(span => span.box.minZ)), maxZ: Math.max(...near.map(span => span.box.maxZ)),
  };
  return { box, at: (x, z) => (deckAt(near, x, z, DECK_PROBE) ? DECK_PROBE.y : 0) };
}

const EMPTY_PHYSICAL: StreetPhysicalSurface = Object.freeze({ extent: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }, surfaces: [], coverage: [], cellSurfaces: {}, boundaries: [], cellBoundaries: {} });

export class StreetCityChunkSource {
  readonly cells = new Map<string, RegionCoord>();
  physical: StreetPhysicalSurface = EMPTY_PHYSICAL;
  onChange: (() => void) | null = null;
  private readonly tiles = new Map<string, TileData>();
  private readonly byCell = new Map<string, Set<TileData>>();
  private readonly slices = new Map<string, OrganicChunkInspection>();
  private readonly direct = new Map<string, readonly string[]>();
  private readonly owners = new Map<string, readonly string[]>();
  private readonly services = new Map<string, { spot: StreetServiceSpot; zone: ServiceZone }[]>();
  private readonly commercialReworks: ReadonlyMap<string, StreetCommercialRework>;
  private readonly streamed: boolean;
  private readonly seed: string;
  private readonly lotContact = new StreetLotContact();
  private spans: readonly RiverSpan[] = [];
  private flyovers: readonly StreetFlyover[] = [];

  constructor(private readonly graphics: GraphicsService, city: StreetCity | null, services: readonly StreetServiceSpot[] = [],
    private readonly centralOffice: StreetCentralOffice | null = null, commercialReworks: readonly StreetCommercialRework[] = [], seed = city?.network.seed ?? '') {
    this.seed = seed;
    this.streamed = city === null;
    this.commercialReworks = new Map(commercialReworks.map(rework => [rework.placementId, rework]));
    this.placeServices(services);
    if (!city) return;
    const rect = wholeRect(city);
    drain(this.activate(drain(buildTile(WHOLE_KEY, city, rect, rect, seed))));
  }

  *addTile(city: StreetTileCity): Generator<void, void, void> {
    const key = tileKeyOf(city.i, city.j);
    const rect = tileRectM(city.i, city.j);
    const data = yield* buildTile(key, city, rect, grow(rect, OVERHANG_M), this.seed);
    yield* this.activate(data);
  }

  removeTile(key: string): void {
    drain(this.removeTileSteps(key));
  }

  *removeTileSteps(key: string): Generator<void, void, void> {
    const data = this.tiles.get(key);
    if (!data) return;
    data.lotProtection.active = false;
    this.tiles.delete(key);
    this.spans = [...this.tiles.values()].flatMap(tile => tile.riverSpans);
    this.flyovers = [...this.tiles.values()].flatMap(tile => tile.flyovers);
    for (const cell of data.cells) {
      const there = this.byCell.get(cell);
      there?.delete(data);
      if (there?.size === 0) this.byCell.delete(cell);
    }
    this.unlist(data.cells);
    yield* this.closeOwners();
    this.onChange?.();
  }

  collideLotBoundary(pos: THREE.Vector2, radius: number, out: THREE.Vector2): THREE.Vector2 | null {
    const minX = Math.round((pos.x - radius) / CONFIG.CHUNK), maxX = Math.round((pos.x + radius) / CONFIG.CHUNK);
    const minZ = Math.round((pos.y - radius) / CONFIG.CHUNK), maxZ = Math.round((pos.y + radius) / CONFIG.CHUNK);
    this.lotContact.reset();
    for (let i = minX; i <= maxX; i++) for (let j = minZ; j <= maxZ; j++) {
      const key = `${i},${j}`;
      const data = this.byCell.get(key);
      if (!data) continue;
      for (const tile of data) {
        const boundaries = tile.lotBoundaries.get(key);
        if (!boundaries) continue;
        for (const boundary of boundaries) this.lotContact.test(boundary, pos.x, pos.y, radius);
      }
    }
    return this.lotContact.apply(pos, out);
  }

  riverDeckAt(x: number, z: number, out: DeckSample): boolean {
    return deckAt(this.spans, x, z, out);
  }

  overpassAt(x: number, z: number, out: OverpassSample): boolean {
    for (const flyover of this.flyovers) {
      if (!flyoverReaches(flyover, x, z)) continue;
      flyoverAt(flyover, x, z, out);
      out.flyover = flyover;
      return true;
    }
    return false;
  }

  get loadedFlyovers(): readonly StreetFlyover[] {
    return this.flyovers;
  }

  hasTile(key: string): boolean {
    return this.tiles.has(key);
  }

  physicalOf(key: string): StreetPhysicalSurface | undefined {
    return this.tiles.get(key)?.physical;
  }

  placeServices(spots: readonly StreetServiceSpot[]): void {
    for (const spot of spots) {
      const key = cellKey(districtCellAt(spot));
      const list = this.services.get(key) ?? [];
      list.push({ spot, zone: { type: spot.type, x: spot.x, z: spot.z, r: SERVICE_ZONE_R } });
      this.services.set(key, list);
    }
  }

  private *activate(data: TileData): Generator<void, void, void> {
    data.lotProtection.active = true;
    this.tiles.set(data.key, data);
    this.spans = [...this.tiles.values()].flatMap(tile => tile.riverSpans);
    this.flyovers = [...this.tiles.values()].flatMap(tile => tile.flyovers);
    if (this.physical === EMPTY_PHYSICAL) this.physical = data.physical;
    for (const cell of data.cells) {
      const there = this.byCell.get(cell) ?? new Set<TileData>();
      there.add(data);
      this.byCell.set(cell, there);
    }
    for (const cell of this.candidates(data)) {
      if (this.cells.has(cellKey(cell)) || !this.ready(cell)) continue;
      yield* this.list(cell);
      yield;
    }
    yield* this.closeOwners();
    this.onChange?.();
  }

  private candidates(data: TileData): readonly RegionCoord[] {
    if (!this.streamed) return districtCellsFor(data.rect);
    return [...data.cells].map(key => { const [i, j] = key.split(',').map(Number); return { i: i!, j: j! }; });
  }

  tilesNeededBy(x: number, z: number): string[] {
    return cityTilesNear(districtCellBounds(districtCellAt({ x, z })), OVERHANG_M).map(({ i, j }) => tileKeyOf(i, j));
  }

  private ready(cell: RegionCoord): boolean {
    if (!this.streamed) return true;
    const bounds = districtCellBounds(cell);
    if (cityTilesNear(bounds, -0.01).length === 0) return false;
    return cityTilesNear(bounds, OVERHANG_M).every(({ i, j }) => this.tiles.has(tileKeyOf(i, j)));
  }

  private tilesAt(key: string): TileData[] {
    return [...this.byCell.get(key) ?? []].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }

  private *list(cell: RegionCoord): Generator<void, void, void> {
    const key = cellKey(cell);
    const tiles = this.tilesAt(key);
    const bounds = districtCellBounds(cell);
    const sole = this.streamed ? null : tiles[0]!.physical;
    const ground = sole
      ? { extent: sole.extent, coverage: sole.coverage, surfaces: sole.cellSurfaces[key] ?? [] }
      : { extent: bounds, coverage: tiles.map(tile => tile.rect), surfaces: tiles.flatMap(tile => tile.physical.cellSurfaces[key] ?? []) };
    const surfaces = yield* sliceInBatches(ground, bounds);
    const parts = tiles.flatMap(tile => tile.parts.get(key) ?? []);
    this.cells.set(key, Object.freeze({ i: cell.i, j: cell.j }));
    this.direct.set(key, [...new Set([...parts.flatMap(part => part.owners), ...tiles.flatMap(tile => tile.claims.get(key) ?? [])])]);
    this.slices.set(key, freezeDistrict({ cell, bounds, surfaces,
      ownedAssetIds: parts.flatMap(part => part.owned), referencedAssetIds: parts.flatMap(part => part.referenced) }));
  }

  private unlist(keys: ReadonlySet<string>): void {
    for (const key of keys) {
      this.cells.delete(key);
      this.slices.delete(key);
      this.direct.delete(key);
      this.owners.delete(key);
    }
    for (const [cell, owners] of this.owners) if (owners.some(owner => keys.has(owner))) this.owners.set(cell, owners.filter(owner => !keys.has(owner)));
  }

  private *closeOwners(): Generator<void, void, void> {
    const closed = new Map(this.direct);
    const due = pacer();
    for (const [key, direct] of this.direct) {
      const owners = new Set(direct);
      for (const owner of owners) for (const parent of closed.get(owner) ?? []) owners.add(parent);
      owners.delete(key);
      closed.set(key, [...owners].filter(owner => this.cells.has(owner)));
      if (due()) yield;
    }
    for (const [key, owners] of closed) this.owners.set(key, owners);
  }

  private withPilotStyle(bk: Buckets, at: StreetPointCm, draw: (style: BuildingStyle) => void): void {
    const style = CITY_STYLES[styleSlotAt(this.seed, at) % CITY_STYLES.length]!;
    const { flora, remap } = bk;
    bk.flora = style.flora;
    bk.remap = PILOT_REMAP;
    draw(style);
    bk.flora = flora;
    bk.remap = remap;
  }

  private buildSite(bk: Buckets, site: OpenSite, origin: { readonly x: number; readonly z: number }): Lot {
    const size = site.sizeCm / 100;
    const lot = new Lot(site.xCm / 100 - origin.x, site.zCm / 100 - origin.z, size, size, [0, 0], 0, false, true);
    this.withPilotStyle(bk, { x: site.xCm, z: site.zCm }, style => {
      buildOpenLot(bk, lot, this.graphics, { b: lot.bounds, onZ: false, dir: 1, axis: 'x', cx: site.cx, cy: site.cy, qi: site.qi }, site.kind, style);
    });
    return lot;
  }

  inspect(i: number, j: number): OrganicChunkInspection | undefined {
    return this.slices.get(cellKey({ i, j }));
  }

  ownerKeys(key: string): readonly string[] {
    return this.owners.get(key) ?? [];
  }

  directOwnerKeys(key: string): readonly string[] {
    const owners = this.direct.get(key);
    if (!owners) return [];
    return owners.every(owner => this.cells.has(owner)) ? owners : owners.filter(owner => this.cells.has(owner));
  }

  private certifyBuildingSolids(bk: Buckets, start: number, tile: TileData, origin: DistrictPoint): void {
    for (let i = start; i < bk.solids.length; i++) {
      const solid = bk.solids[i]!;
      if (solid.tag === undefined && lotBoundaryContainsSolid(tile.lotBoundaries, solid, origin)) solid.lotProtection = tile.lotProtection;
    }
  }

  *prepare(cx: number, cy: number, key: string): Generator<void, PreparoDeChunk, void> {
    const inspection = this.slices.get(key);
    if (!inspection) throw new Error(`Street city cell is outside its descriptor: ${key}`);
    const origin = { x: cx * CONFIG.CHUNK, z: cy * CONFIG.CHUNK };
    const tiles = this.tilesAt(key);
    const bk = new Buckets(this.graphics, true, origin);
    const identity = new THREE.Matrix4();
    const ownedGeos: THREE.BufferGeometry[] = [];
    let delivered = false;
    try {
      const cellBox = districtCellBounds(inspection.cell);
      const spans = tiles.flatMap(tile => tile.riverSpans);
      const lift = deckLift(spans, cellBox);
      const flyovers = tiles.flatMap(tile => tile.flyovers);
      const offDeck = (x: number, z: number): boolean => !deckAt(spans, x, z, DECK_PROBE) && !flyovers.some(flyover => underFlyover(flyover, x, z));
      for (const [material, geometry] of yield* organicSurfaceGeometrySteps(inspection.surfaces, tiles.flatMap(tile => tile.physical.cellBoundaries[key] ?? []),
        tiles.flatMap(tile => tile.paint.get(key) ?? []), cellBox, origin, lift)) {
        ownedGeos.push(geometry);
        geometry.userData['organicSupport'] = material === 'pilotPave' || material === 'pilotGrass' || material === 'pilotAsphaltTile';
        bk.add(material, geometry, identity);
      }
      yield;
      const pieces = tiles.flatMap(tile => tile.overpass.get(key) ?? []);
      for (const [material, geometry] of overpassGeometry(pieces, origin)) {
        ownedGeos.push(geometry);
        bk.add(material, geometry, identity);
      }
      yield;
      const beds = tiles.flatMap(tile => tile.riverBeds.get(key) ?? []);
      for (const [material, geometry] of riverGeometry(beds, origin)) {
        ownedGeos.push(geometry);
        bk.add(material, geometry, identity);
      }
      yield;
      const toLocal = new THREE.Matrix4().makeTranslation(-origin.x, 0, -origin.z);
      for (const id of inspection.ownedAssetIds) {
        const tile = tiles.find(candidate => candidate.props.has(id))!;
        const placement = tile.props.get(id)!;
        const start = bk.solids.length;
        if (id === this.centralOffice?.placementId) {
          drawStreetCentralOffice(bk, placement, origin);
          this.certifyBuildingSolids(bk, start, tile, origin);
          yield;
          continue;
        }
        const rework = this.commercialReworks.get(id);
        if (rework) {
          drawStreetCommercialRework(bk, placement, origin, rework);
          this.certifyBuildingSolids(bk, start, tile, origin);
          yield;
          continue;
        }
        const pose = { x: placement.xCm / 100, y: SIDEWALK_H, z: placement.zCm / 100, yaw: placement.yaw };
        const placed = yield* materializeOrganicDistrictNativeSteps(placement.use, placement.seed, pose);
        if (!placed || placed.recipeId !== placement.recipeId) throw new Error('Street city native recipe mismatch');
        const yardRing = tiles.find(tile => tile.yardRings.has(id))?.yardRings.get(id);
        for (const part of placed.parts) {
          if (yardRing && part.key === 'pilotPave' && part.uvScale) {
            part.uvScale = [part.uvScale[0], part.uvScale[1] * extendYardAccess(part.matrix, yardRing)];
          }
          part.matrix.premultiply(toLocal);
          bk.addOwnedPart(part);
        }
        for (const solid of placed.oriented) bk.solids.push({ ...solid, x: solid.x - origin.x, z: solid.z - origin.z });
        if (placed.firstBuildingCollider !== undefined) this.certifyBuildingSolids(bk, start + placed.firstBuildingCollider, tile, origin);
        for (const seat of placed.seats) {
          bk.seats.push({ x: seat.x - origin.x, z: seat.z - origin.z, yaw: seat.yaw, h: seat.y,
            ax: seat.approach.x - origin.x, az: seat.approach.z - origin.z, brk: null });
        }
        yield;
      }
      const lots: Lot[] = [];
      for (const site of tiles.flatMap(tile => tile.sites.get(key) ?? [])) {
        lots.push(this.buildSite(bk, site, origin));
        yield;
      }
      for (const tile of tiles) for (const square of tile.squares.get(key) ?? []) {
        this.withPilotStyle(bk, square.hub, () => buildStreetSquare(bk, this.graphics, square, origin,
          start => this.certifyBuildingSolids(bk, start, tile, origin)));
        yield;
      }
      const due = pacer();
      for (const planting of tiles.flatMap(tile => tile.plantings.get(key) ?? [])) {
        if (offDeck(planting.at.x / 100, planting.at.z / 100)) drawStreetPlanting(bk, planting, origin);
        if (due()) yield;
      }
      yield;
      let median: MedianFaces | undefined;
      for (const wall of tiles.flatMap(tile => tile.medianWalls.get(key) ?? [])) {
        if (!offDeck(wall.x, wall.z)) continue;
        const x = wall.x - origin.x, z = wall.z - origin.z;
        median ??= new MedianFaces(origin);
        median.add(wall.start, wall.end, !offDeck(wall.before.x, wall.before.z), !offDeck(wall.after.x, wall.after.z));
        bk.solids.push({ x, z, hw: wall.length / 2, hd: MEDIAN_WALL_WIDTH / 2, yaw: wall.yaw });
      }
      for (const [material, geometry] of median?.build() ?? []) {
        ownedGeos.push(geometry);
        bk.add(material, geometry, identity);
      }
      yield;
      for (const bed of beds) {
        drawRiverBed(bk, bed, origin);
        yield;
      }
      for (const deck of tiles.flatMap(tile => tile.riverDecks.get(key) ?? [])) {
        drawRiverDeck(bk, deck, origin);
        yield;
      }
      for (const piece of pieces) {
        drawOverpass(bk, piece, origin);
        yield;
      }
      const services = this.services.get(key) ?? [];
      for (const { spot } of services) drawServiceMarker(bk, this.graphics, spot.type, spot.x - origin.x, spot.z - origin.z, false, spot.yaw);
      delivered = true;
      return { key, cx, cy, arms: 0, bk, kinds: [], lots, chunkServices: services.map(s => s.zone), organic: { inspection, ownedGeos } };
    } finally {
      if (!delivered) for (const geo of ownedGeos) geo.dispose();
    }
  }
}
