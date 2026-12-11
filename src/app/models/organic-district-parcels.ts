import { boundsFrom, clipDistrictBounds, districtCellAt, districtCellBounds, districtCellsFor, dot, frameBounds, framePoint,
  freezeDistrict, intersects, type DistrictBounds, type DistrictPoint } from './organic-district-geometry';
import { districtWalkAnchorId } from './organic-district-reservations';
import { DISTRICT_ROAD_PROFILES, DISTRICT_VEHICLE_ENVELOPES, type DistrictLane, type DistrictRoad } from './organic-district-roads';
import type { OrganicDistrictPlan } from './organic-district';
import { regionAtPosition, type RegionCoord } from './regional-plan';
import { DRIVE_SIDE, lateralRoadOffset } from './road-profile';

const VERSION = 'organic-district-parcels-v1';
const OCCUPANCY_VERSION = 'organic-district-occupancy-v1';
const REQUIRED = ['workshop', 'police', 'bank', 'home', 'shop'] as const;
const OPTIONAL = ['court', 'bench', 'tree', 'lamp'] as const;
const SIDES = [-1, 1] as const;
const LOT_GAP = 0.8;
const WALK_HALF = 0.6;
const EPSILON = 1e-7;
const INFILL_CLEARANCE = 0.02;

export type NativeParcelUse = typeof REQUIRED[number] | typeof OPTIONAL[number] | 'residential' | 'retail' | `street/${number}/${string}/${string}`;
export interface NativeParcelAsset {
  // Bump the version in recipeId when native replay or its measured envelope changes.
  readonly recipeId: string;
  readonly bounds: DistrictBounds;
  readonly minY: number;
  readonly maxY: number;
  readonly colliders: readonly DistrictBounds[];
  readonly entry: DistrictPoint | null;
  readonly renderCost?: { readonly triangles: number; readonly pieces: number };
}
export type NativeParcelMeasure = (use: NativeParcelUse, seed: number) => NativeParcelAsset | null;
export interface OrganicDistrictParcelRecipe {
  readonly version: typeof VERSION;
  readonly parcelDepth: number;
  readonly frontSetback: number;
  readonly occupancy?: OrganicDistrictOccupancy;
}
interface OrganicDistrictOccupancy {
  readonly version: typeof OCCUPANCY_VERSION;
  readonly lotsPerFrontage: number;
  readonly retailInterval: number;
  readonly amenityInterval: number;
  readonly maxSetbackVariation: number;
}
export const DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE: OrganicDistrictParcelRecipe = Object.freeze({
  version: VERSION, parcelDepth: 30, frontSetback: 2,
});
export const DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE: OrganicDistrictParcelRecipe = freezeDistrict({
  ...DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE,
  occupancy: { version: OCCUPANCY_VERSION, lotsPerFrontage: 6, retailInterval: 3, amenityInterval: 2, maxSetbackVariation: 4 },
});

interface BoundHeight extends DistrictBounds { readonly minY: number; readonly maxY: number }
interface WalkPoint extends DistrictPoint { readonly y: number }
interface GroundPatch { readonly id: string; readonly bounds: DistrictBounds; readonly y: number }
interface ParcelBlock { readonly id: string; readonly kind: 'interior' | 'peripheral'; readonly bounds: DistrictBounds }
type Span = readonly [number, number];
type Side = typeof SIDES[number];
type RoadAnchor = OrganicDistrictPlan['anchors'][number];
interface Frontage {
  readonly road: DistrictRoad;
  readonly side: Side;
  readonly blockId: string;
  readonly lane: DistrictLane;
  readonly sidewalkId: string;
  readonly span: Span;
  readonly maxDepth: number;
  readonly margin: number;
  readonly xSign: number;
  readonly yaw: number;
}
interface ParcelWalk {
  readonly id: string;
  readonly publicLinkId: string;
  readonly points: readonly [WalkPoint, WalkPoint];
  readonly bounds: DistrictBounds;
}
interface VehicleArrival {
  readonly laneId: string;
  readonly vehicle: 'sedan';
  readonly turn: { readonly start: WalkPoint; readonly end: WalkPoint; readonly center: DistrictPoint;
    readonly radius: number; readonly sweep: number };
  readonly center: WalkPoint;
  readonly arrivalBounds: DistrictBounds;
  readonly sweptBounds: readonly DistrictBounds[];
  readonly sidewalk: { readonly reservationId: string; readonly bounds: DistrictBounds; readonly priority: 'pedestrian';
    readonly curbY: 0; readonly walkY: number; readonly riseDepth: number };
}
interface ParcelPlacement {
  readonly id: string;
  readonly use: NativeParcelUse;
  readonly recipeId: string;
  readonly seed: number;
  readonly pose: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };
  readonly visualBounds: BoundHeight;
  readonly colliders: readonly DistrictBounds[];
  readonly owner: RegionCoord;
}
interface Parcel {
  readonly id: string;
  readonly blockId: string;
  readonly use: NativeParcelUse;
  readonly roadId: string;
  readonly side: Side;
  readonly station: Span;
  readonly support: GroundPatch;
  readonly walk: ParcelWalk | null;
  readonly vehicleArrival: VehicleArrival | null;
  readonly placement: ParcelPlacement;
}
interface Facility {
  readonly id: string;
  readonly role: Exclude<RoadAnchor['role'], 'recovery'>;
  readonly regionalIntentId: string;
  readonly requestedAnchorId: string;
  readonly parcelId: string;
  readonly destinationId: string;
  readonly laneId: string;
  readonly laneAccess: DistrictPoint;
  readonly walk: ParcelWalk;
  readonly vehicleArrival: VehicleArrival | null;
}

function sequence(key: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index++) hash = Math.imul(hash ^ key.charCodeAt(index), 0x01000193);
  return hash >>> 0;
}

function validBounds(bounds: DistrictBounds): boolean {
  return [bounds.minX, bounds.maxX, bounds.minZ, bounds.maxZ].every(Number.isFinite)
    && bounds.minX < bounds.maxX && bounds.minZ < bounds.maxZ;
}

function validAsset(asset: NativeParcelAsset, use: NativeParcelUse): boolean {
  return !!asset.recipeId && validBounds(asset.bounds) && asset.colliders.every(validBounds)
    && Number.isFinite(asset.minY) && Number.isFinite(asset.maxY) && asset.maxY > 0 && asset.maxY >= asset.minY
    && (asset.entry ? Number.isFinite(asset.entry.x) && Number.isFinite(asset.entry.z)
      : use === 'tree' || use === 'lamp');
}

function project(road: DistrictRoad, point: DistrictPoint, axis = road.tangent): number {
  return dot({ x: point.x - road.start.x, z: point.z - road.start.z }, axis);
}

function interval(road: DistrictRoad, bounds: DistrictBounds, axis = road.tangent): Span {
  const a = project(road, { x: bounds.minX, z: bounds.minZ }, axis);
  const b = project(road, { x: bounds.maxX, z: bounds.maxZ }, axis);
  return [Math.min(a, b), Math.max(a, b)];
}

function sameCell(a: RegionCoord, b: RegionCoord): boolean { return a.i === b.i && a.j === b.j; }

function blocks(district: OrganicDistrictPlan, parcelDepth: number): readonly ParcelBlock[] {
  const xs = [...new Set(district.nodes.map(node => node.x))].sort((a, b) => a - b);
  const zs = [...new Set(district.nodes.map(node => node.z))].sort((a, b) => a - b);
  const minX = xs[0], maxX = xs[xs.length - 1], minZ = zs[0], maxZ = zs[zs.length - 1];
  const reach = parcelDepth + Math.max(...district.roads.map(road => road.halfWidth + road.sidewalk.width));
  const interiors = xs.slice(1).flatMap((right, col) => zs.slice(1).map((bottom, row): ParcelBlock => ({
    id: `block/${col}/${row}`, kind: 'interior', bounds: { minX: xs[col], maxX: right, minZ: zs[row], maxZ: bottom },
  })));
  const edges = [
    { minX: minX - reach, maxX: minX, minZ, maxZ }, { minX: maxX, maxX: maxX + reach, minZ, maxZ },
    { minX, maxX, minZ: minZ - reach, maxZ: minZ }, { minX, maxX, minZ: maxZ, maxZ: maxZ + reach },
  ];
  return [...interiors, ...edges.map((bounds, index): ParcelBlock => ({ id: `edge/${index}`, kind: 'peripheral', bounds }))];
}

function frontages(district: OrganicDistrictPlan, areas: readonly ParcelBlock[], parcelDepth: number): readonly Frontage[] {
  return district.roads.flatMap(road => SIDES.flatMap((side): Frontage[] => {
    const inward = lateralRoadOffset(road.tangent, side);
    const area = areas.find(({ bounds }) => {
      const p = framePoint(road.start, road.tangent, road.length / 2, side);
      return p.x > bounds.minX && p.x < bounds.maxX && p.z > bounds.minZ && p.z < bounds.maxZ;
    });
    const sidewalkId = `${road.id}/sidewalk/${side}`;
    const sidewalk = district.reservations.find(part => part.id === sidewalkId);
    const lane = district.lanes.find(candidate => candidate.roadId === road.id
      && (candidate.direction === DRIVE_SIDE * side || road.profileId === DISTRICT_ROAD_PROFILES.oneWay));
    if (!area || !sidewalk || !lane) return [];
    const margin = road.halfWidth + road.sidewalk.width;
    const [areaMin, areaMax] = interval(road, area.bounds);
    const [walkMin, walkMax] = interval(road, sidewalk.bounds);
    const reach = interval(road, area.bounds, inward)[1];
    const maxDepth = Math.min(parcelDepth, (area.kind === 'interior' ? reach / 2 : reach) - margin);
    return [{ road, side, blockId: area.id, lane, sidewalkId, maxDepth, margin,
      span: [Math.max(areaMin, walkMin), Math.min(areaMax, walkMax)],
      xSign: dot(lateralRoadOffset({ x: -inward.x, z: -inward.z }, 1), road.tangent),
      yaw: Math.atan2(-inward.x || 0, -inward.z || 0) }];
  }));
}

function footprint(f: Frontage, from: number, to: number, near: number, far: number): DistrictBounds {
  return frameBounds(f.road.start, f.road.tangent, from, to, f.side * near, f.side * far);
}

function point(f: Frontage, u: number, depth: number, y: number): WalkPoint {
  return { ...framePoint(f.road.start, f.road.tangent, u, f.side * depth), y };
}

function freeSpans(f: Frontage, depth: number, masks: readonly DistrictBounds[]): readonly Span[] {
  const strip = footprint(f, f.span[0], f.span[1], f.margin, f.margin + depth);
  return masks.reduce<readonly Span[]>((spaces, bounds) => {
    if (!intersects(strip, bounds)) return spaces;
    const [lo, hi] = interval(f.road, bounds);
    return spaces.flatMap(([a, b]): Span[] => {
      if (lo >= b || hi <= a) return [[a, b]];
      const left: Span[] = a < lo ? [[a, lo]] : [];
      return hi < b ? [...left, [hi, b]] : left;
    });
  }, [f.span]);
}

function transform(f: Frontage, u: number, depth: number, bounds: DistrictBounds): DistrictBounds {
  return footprint(f, u + f.xSign * bounds.minX, u + f.xSign * bounds.maxX, depth - bounds.minZ, depth - bounds.maxZ);
}

const SEDAN = DISTRICT_VEHICLE_ENVELOPES.find(body => body.type === 'sedan')!;
const TURN_RADIUS = Math.ceil(SEDAN.minimumRadius);
const TURN_END = Math.PI / 2;
const TURN_FAR_U = Math.atan2(TURN_RADIUS + SEDAN.halfWidth, SEDAN.halfLength);
const TURN_NEAR_D = Math.atan2(SEDAN.halfLength, TURN_RADIUS + SEDAN.halfWidth);

function turnBoxes(f: Frontage, startU: number, laneCenter: number): readonly DistrictBounds[] {
  const radius = TURN_RADIUS, width = SEDAN.halfWidth, length = SEDAN.halfLength;
  const trim = (angle: number, a: number, b: number) => Math.max(a, Math.min(angle, b));
  // Bound the rotated body between each pair of arc stations using the interior extrema too.
  return Array.from({ length: 8 }, (_, index) => {
    const a = index * TURN_END / 8, b = (index + 1) * TURN_END / 8;
    const max = trim(TURN_FAR_U, a, b), min = trim(TURN_NEAR_D, a, b);
    const nearU = (radius - width) * Math.sin(a) - length * Math.cos(a);
    const farU = (radius + width) * Math.sin(max) + length * Math.cos(max);
    const nearD = radius - (radius + width) * Math.cos(min) - length * Math.sin(min);
    const farD = radius - (radius - width) * Math.cos(b) + length * Math.sin(b);
    return footprint(f, startU + f.lane.direction * nearU, startU + f.lane.direction * farU, laneCenter + nearD, laneCenter + farD);
  });
}

function vehicleArrival(f: Frontage, accessU: number): VehicleArrival | null {
  const { road, lane } = f;
  if (road.profileId !== DISTRICT_ROAD_PROFILES.twoWay || Math.sign(lane.offset) !== f.side) return null;
  const centerD = Math.abs(lane.offset);
  const arcEndD = centerD + TURN_RADIUS;
  const parkD = Math.max(f.margin, arcEndD) + SEDAN.halfLength + 0.7;
  const arrivalU = accessU - lane.direction * 4;
  const turnStartU = arrivalU - lane.direction * TURN_RADIUS;
  const laneSpan = [project(road, lane.from), project(road, lane.to)].sort((a, b) => a - b);
  if (turnStartU < laneSpan[0] || turnStartU > laneSpan[1]) return null;
  const arc = turnBoxes(f, turnStartU, centerD);
  const entry = footprint(f, arrivalU - SEDAN.halfWidth, arrivalU + SEDAN.halfWidth,
    arcEndD - SEDAN.halfLength, parkD + SEDAN.halfLength);
  const sweep = [...arc, entry];
  const inward = lateralRoadOffset(road.tangent, f.side);
  if (sweep.some(box => interval(road, box, inward)[0] < -EPSILON)) return null;
  const sidewalkParts = sweep.filter(box => {
    const [near, far] = interval(road, box, inward);
    return near < f.margin && far > road.halfWidth;
  });
  const sidewalkSpans = sidewalkParts.map(box => interval(road, box));
  const walkY = road.sidewalk.elevation;
  return { laneId: lane.id, vehicle: 'sedan',
    turn: { start: point(f, turnStartU, centerD, 0), end: point(f, arrivalU, arcEndD, walkY),
      center: point(f, turnStartU, arcEndD, 0), radius: TURN_RADIUS, sweep: -DRIVE_SIDE * TURN_END },
    center: point(f, arrivalU, parkD, walkY),
    arrivalBounds: footprint(f, arrivalU - SEDAN.halfWidth, arrivalU + SEDAN.halfWidth,
      parkD - SEDAN.halfLength, parkD + SEDAN.halfLength),
    sweptBounds: sweep,
    sidewalk: { reservationId: f.sidewalkId, priority: 'pedestrian', curbY: 0, walkY, riseDepth: road.sidewalk.pathFromCurb,
      bounds: footprint(f, Math.min(...sidewalkSpans.map(span => span[0])), Math.max(...sidewalkSpans.map(span => span[1])), road.halfWidth, f.margin) } };
}

function parcelWalk(district: OrganicDistrictPlan, f: Frontage, id: string, u: number, entryDepth: number): ParcelWalk | null {
  const { road, side } = f;
  const mid = districtWalkAnchorId(road, side);
  const walk = district.walkLinks.find(link => {
    if (link.from !== mid && link.to !== mid) return false;
    const [a, b] = link.points.map(p => project(road, p)).sort((x, y) => x - y);
    return a <= u && u <= b;
  });
  if (!walk || entryDepth <= f.margin) return null;
  return { id: `${id}/walk`, publicLinkId: walk.id,
    points: [point(f, u, road.sidewalk.offset, road.sidewalk.elevation), point(f, u, entryDepth, road.sidewalk.elevation)],
    bounds: footprint(f, u - WALK_HALF, u + WALK_HALF, road.sidewalk.offset, entryDepth) };
}

function layoutAt(district: OrganicDistrictPlan, f: Frontage, id: string, use: NativeParcelUse, asset: NativeParcelAsset,
  seed: number, setback: number, u: number, back: number): Parcel | null {
  const { road } = f;
  const workshop = use === 'workshop';
  const entryU = u + f.xSign * (asset.entry?.x ?? 0);
  const vehicle = workshop ? vehicleArrival(f, entryU) : null;
  if (workshop && !vehicle) return null;
  const parkFar = vehicle ? interval(road, vehicle.arrivalBounds, lateralRoadOffset(road.tangent, f.side))[1] : f.margin;
  const poseDepth = Math.max(f.margin + setback, parkFar + LOT_GAP) + asset.bounds.maxZ;
  const visual = transform(f, u, poseDepth, asset.bounds);
  const colliders = asset.colliders.map(box => transform(f, u, poseDepth, box));
  const walk = asset.entry ? parcelWalk(district, f, id, entryU, poseDepth - asset.entry.z) : null;
  if (asset.entry && !walk) return null;
  const envelopes = [visual, ...colliders];
  const access = [...(vehicle ? [...vehicle.sweptBounds, vehicle.sidewalk.bounds] : []), ...(walk ? [walk.bounds] : [])];
  if (colliders.some(box => access.some(mask => intersects(box, mask)))
    || (walk && vehicle && [vehicle.sidewalk.bounds, ...vehicle.sweptBounds].some(box => intersects(walk.bounds, box)))) return null;
  const limits = [...envelopes, ...access].map(box => interval(road, box));
  const station: Span = [Math.min(...limits.map(span => span[0])) - LOT_GAP, Math.max(...limits.map(span => span[1])) + LOT_GAP];
  const lot = footprint(f, ...station, f.margin, back);
  const inward = lateralRoadOffset(road.tangent, f.side);
  if (envelopes.some(box => {
    const [near, far] = interval(road, box, inward);
    return near < f.margin || far + LOT_GAP > back;
  })) return null;
  if (poseDepth < f.margin || poseDepth >= back || (walk && interval(road, walk.bounds, inward)[1] >= back)) return null;
  const site = district.descriptor.region.coord;
  if (!sameCell(regionAtPosition(lot.minX, lot.minZ), site) || !sameCell(regionAtPosition(lot.maxX, lot.maxZ), site)) return null;
  const pose = { ...point(f, u, poseDepth, use === 'tree' ? 0 : road.sidewalk.elevation), yaw: f.yaw };
  return { id, blockId: f.blockId, use, roadId: road.id, side: f.side, station,
    support: { id: `${id}/paving`, bounds: lot, y: pose.y }, walk, vehicleArrival: vehicle,
    placement: { id: `${id}/asset`, use, recipeId: asset.recipeId, seed, pose, owner: districtCellAt(pose),
      visualBounds: { ...visual, minY: pose.y + asset.minY, maxY: pose.y + asset.maxY }, colliders } };
}

function allocate(district: OrganicDistrictPlan, frontage: readonly Frontage[], occupied: readonly Parcel[], use: NativeParcelUse,
  id: string, seed: number, asset: NativeParcelAsset, recipe: OrganicDistrictParcelRecipe, compact = false): Parcel | null {
  const anchor = district.anchors.find(candidate => candidate.role === use);
  const preferred = district.lanes.find(lane => lane.id === anchor?.laneId);
  const order = frontage.map(f => ({ f,
    score: (f.lane.id === preferred?.id ? -2 : f.road.id === preferred?.roadId ? -1 : 0)
      + sequence(`${seed}/${f.road.key}/${f.side}`) / 0x100000000,
  })).sort((a, b) => a.score - b.score);
  const reservations = district.reservations.map(part => part.bounds);
  const otherLots = occupied.map(parcel => parcel.support.bounds);
  const otherAccess = occupied.flatMap(parcel => [
    ...(parcel.walk ? [parcel.walk.bounds] : []),
    ...(parcel.vehicleArrival ? [...parcel.vehicleArrival.sweptBounds, parcel.vehicleArrival.sidewalk.bounds] : []),
  ]);
  const parcelSetback = recipe.frontSetback + (seed % 11) / 10
    + (compact && (use === 'residential' || use === 'retail') ? ((seed >>> 12) % 11) / 10 * (recipe.occupancy?.maxSetbackVariation ?? 0) : 0);
  for (const { f } of order) {
    const fixture = use === 'bench' || use === 'tree' || use === 'lamp';
    const fixtureDepth = Math.max(5, asset.bounds.maxZ - asset.bounds.minZ + parcelSetback + LOT_GAP * 2);
    const depth = Math.min(f.maxDepth, fixture || compact ? fixtureDepth : recipe.parcelDepth);
    if (depth <= 0) continue;
    const back = f.margin + depth;
    const spans = freeSpans(f, depth, [...reservations, ...otherLots, ...otherAccess]);
    for (const [a, b] of spans) {
      const middle = (a + b) / 2;
      const shape = layoutAt(district, f, id, use, asset, seed, parcelSetback, middle, back);
      if (!shape) continue;
      const clearance = compact ? INFILL_CLEARANCE : EPSILON;
      const minU = a - shape.station[0] + middle + clearance;
      const maxU = b - shape.station[1] + middle - clearance;
      if (minU > maxU) continue;
      const u = minU + (compact ? Math.min(maxU - minU, (seed % 7) / 10) : (maxU - minU) * (0.25 + (seed % 41) / 80));
      const parcel = layoutAt(district, f, id, use, asset, seed, parcelSetback, u, back);
      if (!parcel) continue;
      const avoidPedestrian = district.reservations.filter(part => part.id !== f.sidewalkId).map(part => part.bounds);
      if (parcel.walk && [...avoidPedestrian, ...otherAccess, ...otherLots].some(box => intersects(parcel.walk!.bounds, box))) continue;
      if (parcel.vehicleArrival) {
        const { sweptBounds, sidewalk } = parcel.vehicleArrival;
        const avoid = district.reservations.filter(part => part.id !== sidewalk.reservationId
          && !(part.kind === 'road' && part.sourceId === f.road.id));
        if ([...sweptBounds, sidewalk.bounds].some(box => avoid.some(part => intersects(box, part.bounds))
          || [...otherLots, ...otherAccess].some(other => intersects(box, other)))) continue;
      }
      return parcel;
    }
  }
  return null;
}

function validOccupancy(occupancy: OrganicDistrictOccupancy): boolean {
  return occupancy.version === OCCUPANCY_VERSION
    && [occupancy.lotsPerFrontage, occupancy.retailInterval, occupancy.amenityInterval]
      .every(value => Number.isInteger(value) && value >= 1 && value <= 8)
    && Number.isFinite(occupancy.maxSetbackVariation)
    && occupancy.maxSetbackVariation >= 0 && occupancy.maxSetbackVariation <= 12;
}

function infill(district: OrganicDistrictPlan, frontage: readonly Frontage[], parcels: Parcel[], measure: NativeParcelMeasure,
  id: string, recipe: OrganicDistrictParcelRecipe, occupancy: OrganicDistrictOccupancy) {
  const inputs: { use: NativeParcelUse; seed: number; recipeId: string }[] = [];
  const prefix = JSON.stringify([id, occupancy]);
  for (const [index, f] of frontage.entries()) {
    const place = (use: NativeParcelUse, label: string): boolean => {
      const key = `${f.road.key}/${f.side}/${label}/${use}`;
      const seed = sequence(`${district.descriptor.recipe.seed}/${occupancy.version}/${key}`);
      const asset = measure(use, seed);
      const parcel = asset && validAsset(asset, use)
        ? allocate(district, [f], parcels, use, `${prefix}/infill/${key}`, seed, asset, recipe, true) : null;
      if (!parcel || !asset) return false;
      parcels.push(parcel);
      inputs.push({ use, seed, recipeId: asset.recipeId });
      return true;
    };
    if (index % occupancy.amenityInterval === 0) place('lamp', 'frontage');
    for (let slot = 0; slot < occupancy.lotsPerFrontage; slot++) {
      const commercial = (f.road.profileId === DISTRICT_ROAD_PROFILES.twoWay) && (slot + index) % occupancy.retailInterval === 0;
      const label = `lot/${slot}`;
      if (!commercial || !place('retail', label)) place('residential', label);
    }
    if (index % occupancy.amenityInterval === 0) place('bench', 'amenity');
    place('tree', 'green');
  }
  return inputs;
}

export function planOrganicDistrictParcels(district: OrganicDistrictPlan, measure: NativeParcelMeasure,
  input: OrganicDistrictParcelRecipe = DEFAULT_ORGANIC_DISTRICT_PARCEL_RECIPE) {
  if (district.status !== 'planned') return freezeDistrict({ status: 'no-fit', reason: 'unsupported-district' } as const);
  const { version, parcelDepth, frontSetback, occupancy } = input;
  if (version !== VERSION || !Number.isFinite(parcelDepth) || parcelDepth < 12 || parcelDepth > 40
    || !Number.isFinite(frontSetback) || frontSetback < 1 || frontSetback > 9
    || (occupancy !== undefined && (!occupancy || !validOccupancy(occupancy))))
    return freezeDistrict({ status: 'no-fit', reason: 'unsupported-recipe' } as const);
  const recipe = { version, parcelDepth, frontSetback };
  const parcels: Parcel[] = [];
  const facilities: Facility[] = [];
  const omitted: NativeParcelUse[] = [];
  const areas = blocks(district, parcelDepth);
  const frontage = frontages(district, areas, parcelDepth);
  const recovery = district.anchors.find(anchor => anchor.role === 'recovery');
  if (!recovery) return freezeDistrict({ status: 'no-fit', reason: 'missing-recovery' } as const);
  const catalog = [...REQUIRED, ...OPTIONAL].map(use => {
    const seed = sequence(`${district.descriptor.recipe.seed}/${version}/${use}`);
    const measured = measure(use, seed);
    return { use, seed, asset: measured && validAsset(measured, use) ? measured : null };
  });
  const nativeInputs = catalog.map(({ use, seed, asset }) => ({ use, seed, recipeId: asset?.recipeId ?? null }));
  const id = JSON.stringify([district.descriptor.id, recipe, nativeInputs]);
  for (const { use, seed, asset } of catalog) {
    const parcel = asset ? allocate(district, frontage, parcels, use, `${id}/parcel/${use}`, seed, asset, recipe) : null;
    if (!parcel) {
      if (REQUIRED.some(required => required === use)) return freezeDistrict({ status: 'no-fit', reason: 'required-use', use } as const);
      omitted.push(use);
      continue;
    }
    const anchor = district.anchors.find(candidate => candidate.role === use);
    if (anchor && anchor.role !== 'recovery' && anchor.regionalIntentId && parcel.walk) {
      const { lane, road } = frontage.find(f => f.road.id === parcel.roadId && f.side === parcel.side)!;
      const laneAccess = parcel.vehicleArrival?.turn.start
        ?? framePoint(road.start, road.tangent, project(road, parcel.walk.points[0]), lane.offset);
      facilities.push({ id: `${id}/role/${anchor.role}`, role: anchor.role, regionalIntentId: anchor.regionalIntentId,
        requestedAnchorId: anchor.id, parcelId: parcel.id, destinationId: parcel.placement.id, laneId: lane.id,
        laneAccess: { x: laneAccess.x, z: laneAccess.z },
        walk: parcel.walk, vehicleArrival: parcel.vehicleArrival });
    }
    parcels.push(parcel);
  }
  if (facilities.length !== REQUIRED.length - 1) return freezeDistrict({ status: 'no-fit', reason: 'missing-facility-access' } as const);
  const density = occupancy ? { version: occupancy.version, lotsPerFrontage: occupancy.lotsPerFrontage,
    retailInterval: occupancy.retailInterval, amenityInterval: occupancy.amenityInterval,
    maxSetbackVariation: occupancy.maxSetbackVariation } : null;
  const extra = density ? infill(district, frontage, parcels, measure, id, input, density) : [];
  const descriptor = density
    ? { id: JSON.stringify([id, density, extra]), districtId: district.descriptor.id, recipe: { ...recipe, occupancy: density }, nativeInputs: [...nativeInputs, ...extra] }
    : { id, districtId: district.descriptor.id, recipe, nativeInputs };
  const cells = new Map(district.cells.map(cell => [`${cell.i}/${cell.j}`, cell]));
  for (const parcel of parcels) {
    for (const bounds of [parcel.support.bounds, parcel.walk?.bounds, parcel.vehicleArrival?.sidewalk.bounds,
      ...(parcel.vehicleArrival?.sweptBounds ?? [])]) {
      if (bounds) for (const cell of districtCellsFor(bounds)) cells.set(`${cell.i}/${cell.j}`, cell);
    }
  }
  return freezeDistrict({ status: 'planned', descriptor, blocks: areas, parcels,
    facilities, recovery, omitted, cells: [...cells.values()].sort((a, b) => a.i - b.i || a.j - b.j) } as const);
}

export type OrganicDistrictParcelPlan = Extract<ReturnType<typeof planOrganicDistrictParcels>, { status: 'planned' }>;

export function sliceOrganicDistrictParcels(plan: OrganicDistrictParcelPlan, cell: RegionCoord) {
  if (!Number.isSafeInteger(cell.i) || !Number.isSafeInteger(cell.j)) throw new RangeError('Invalid Organic District cell');
  const coord = { i: cell.i || 0, j: cell.j || 0 };
  const bounds = districtCellBounds(coord);
  if (!Object.values(bounds).every(Number.isSafeInteger)) throw new RangeError('Unsupported Organic District cell');
  const supports = plan.parcels.flatMap(({ support }) => {
    const fragment = clipDistrictBounds(support.bounds, bounds);
    return fragment ? [{ id: support.id, bounds: fragment, y: support.y }] : [];
  });
  const curbCuts = plan.parcels.flatMap(parcel => {
    if (!parcel.vehicleArrival) return [];
    const { sidewalk } = parcel.vehicleArrival;
    const fragment = clipDistrictBounds(sidewalk.bounds, bounds);
    return fragment ? [{ ...sidewalk, id: `${parcel.id}/curb-cut`, bounds: fragment }] : [];
  });
  const references = plan.parcels.flatMap(parcel => {
    const { placement } = parcel;
    return [parcel.support.bounds, parcel.walk?.bounds, parcel.vehicleArrival?.sidewalk.bounds,
      ...(parcel.vehicleArrival?.sweptBounds ?? [])].some(part => part && intersects(part, bounds))
      ? [{ id: placement.id, parcelId: parcel.id, owner: placement.owner, owned: sameCell(placement.owner, coord) }] : [];
  });
  return freezeDistrict({ descriptorId: plan.descriptor.id, cell: coord, bounds, supports, curbCuts, references });
}
