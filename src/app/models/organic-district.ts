import { boundsFrom, clipDistrictBounds, districtCellAt, districtCellBounds, districtCellsFor, freezeDistrict,
  type DistrictPoint } from './organic-district-geometry';
import { districtMidpoint, districtReservations, districtWalkAnchorId, type DistrictReservation } from './organic-district-reservations';
import { districtJunctions, districtRoads, DISTRICT_ELBOW_VEHICLES, DISTRICT_ROAD_PROFILES, DISTRICT_VEHICLE_ENVELOPES, reachability, type DistrictTopology } from './organic-district-roads';
import { planRegion, regionAtPosition, type RegionCoord, type RegionPlan } from './regional-plan';

const VERSION = 'organic-district-v1';
const MAX_REGION = 128;
const MAX_SEARCH_RADIUS = 3;
const PROFILES = Object.values(DISTRICT_ROAD_PROFILES);
const TOPOLOGIES = ['internal-link', 'two-way-ring', 'one-way-perimeter'] as const;
const RECIPE_KEYS = ['version', 'seed', 'region', 'searchRadius', 'width', 'depth', 'junctionHalfWidth', 'topology'] as const;

export interface OrganicDistrictRecipe {
  readonly version: typeof VERSION;
  readonly seed: string;
  readonly region: RegionCoord;
  readonly searchRadius: number;
  readonly width: number;
  readonly depth: number;
  readonly junctionHalfWidth: number;
  readonly topology: DistrictTopology;
}

export const DEFAULT_ORGANIC_DISTRICT_RECIPE: OrganicDistrictRecipe = freezeDistrict({
  version: VERSION, seed: '00000000000000000000000000000000', region: { i: 0, j: 0 },
  searchRadius: 2, width: 224, depth: 152, junctionHalfWidth: 26, topology: 'internal-link',
});

type RegionalLandmark = RegionPlan['landmarks'][number];
type Role = RegionalLandmark['kind'] | 'recovery';

function plain(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object') return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function hasFields(value: Record<string, unknown>, fields: readonly string[]): boolean {
  return Reflect.ownKeys(value).length === fields.length
    && fields.every(field => Object.hasOwn(Object.getOwnPropertyDescriptor(value, field) ?? {}, 'value'));
}

function integer(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

function isTopology(value: unknown): value is DistrictTopology { return TOPOLOGIES.some(topology => value === topology); }

function readRecipe(input: unknown): OrganicDistrictRecipe | 'malformed' | 'unsupported' {
  if (!plain(input) || !hasFields(input, RECIPE_KEYS)) return 'malformed';
  const { version, seed, region, searchRadius, width, depth, junctionHalfWidth, topology } = input as Record<typeof RECIPE_KEYS[number], unknown>;
  if (typeof version !== 'string' || typeof topology !== 'string') return 'malformed';
  if (version !== VERSION || !isTopology(topology)) return 'unsupported';
  if (typeof seed !== 'string' || !/^[0-9a-f]{32}$/.test(seed) || !plain(region) || !hasFields(region, ['i', 'j'])
    || !integer(region['i'], -MAX_REGION, MAX_REGION) || !integer(region['j'], -MAX_REGION, MAX_REGION)
    || !integer(searchRadius, 0, MAX_SEARCH_RADIUS) || !integer(width, 96, 320) || !integer(depth, 64, 240)
    || !integer(junctionHalfWidth, 10, 32)) return 'malformed';
  return { version, seed, region: { i: region['i'] || 0, j: region['j'] || 0 },
    searchRadius: searchRadius || 0, width, depth, junctionHalfWidth, topology };
}

function keyedRoll(key: string): number {
  let hash = 0x811c9dc5;
  for (const character of key) hash = Math.imul(hash ^ character.charCodeAt(0), 0x01000193);
  return hash >>> 0;
}

function sameCell(a: RegionCoord, b: RegionCoord): boolean { return a.i === b.i && a.j === b.j; }

function candidateRegions(recipe: OrganicDistrictRecipe) {
  const candidates: RegionCoord[] = [];
  const { i: ci, j: cj } = recipe.region;
  const radius = recipe.searchRadius;
  for (let i = ci - radius; i <= ci + radius; i++) for (let j = cj - radius; j <= cj + radius; j++) {
    if (integer(i, -MAX_REGION, MAX_REGION) && integer(j, -MAX_REGION, MAX_REGION)) candidates.push({ i, j });
  }
  const distance = ({ i, j }: RegionCoord) => Math.abs(i - ci) + Math.abs(j - cj);
  return candidates.sort((a, b) => distance(a) - distance(b) || a.i - b.i || a.j - b.j);
}

function drySite(recipe: OrganicDistrictRecipe, coord: RegionCoord) {
  const region = planRegion(recipe.seed, coord);
  if (region.water) return null;
  const roll = keyedRoll(`${VERSION}/${recipe.seed}/${region.id}`);
  const intent = region.districts[roll % region.districts.length];
  const access = region.districts.map(district => region.nodes.find(node => node.id === district.accessNodeId)!);
  const anchor = region.nodes.find(node => node.id === intent.accessNodeId)!;
  const centralCoordinate = (axis: 'x' | 'z') =>
    Math.round(anchor[axis] / 4 + access.reduce((sum, node) => sum + node[axis], 0) * 3 / (4 * access.length));
  const center = { x: centralCoordinate('x'), z: centralCoordinate('z') };
  const clearance = recipe.junctionHalfWidth + 8;
  const outer = boundsFrom({ x: center.x - recipe.width / 2, z: center.z - recipe.depth / 2 },
    { x: center.x + recipe.width / 2, z: center.z + recipe.depth / 2 }, clearance);
  if (!sameCell(coord, regionAtPosition(outer.minX, outer.minZ)) || !sameCell(coord, regionAtPosition(outer.maxX, outer.maxZ))) return null;
  const internalOffset = (roll >>> 8) % 21 - 10;
  const linkDirection = roll >>> 31 ? 1 as const : -1 as const;
  return { region, intent, center, internalOffset, linkDirection };
}

type Site = NonNullable<ReturnType<typeof drySite>>;
type Network = ReturnType<typeof districtRoads>;
type Infrastructure = NonNullable<ReturnType<typeof districtReservations>>;

function districtAnchors(id: string, landmarks: readonly RegionalLandmark[], network: Network, infrastructure: Infrastructure) {
  const roadKeys = network.roads.length === 7 ? ['ae', 'bc', 'cf', 'da', 'eb'] : ['ab', 'bc', 'cd', 'da', 'ab'];
  const roles: Role[] = [...landmarks.map(landmark => landmark.kind), 'recovery'];
  return roles.map((role, index) => {
    const road = network.roads.find(candidate => candidate.key === roadKeys[index])!;
    const lane = network.lanes.find(candidate => candidate.roadId === road.id
      && candidate.direction === (role === 'recovery' ? -1 : 1))!;
    const walk = infrastructure.walkNodes.find(candidate => candidate.id === districtWalkAnchorId(road, lane.direction))!;
    const point = districtMidpoint(lane.from, lane.to);
    return { id: `${id}/access/${role}`, role, regionalIntentId: landmarks[index]?.id ?? null, laneId: lane.id,
      walkNodeId: walk.id, point, tangent: lane.fromTangent, owner: districtCellAt(point) };
  });
}

function attemptSite(recipe: OrganicDistrictRecipe, site: Site) {
  const { region, center, intent, internalOffset, linkDirection } = site;
  const id = JSON.stringify([recipe, region.id, center.x, center.z, internalOffset, linkDirection, PROFILES]);
  const apron = recipe.junctionHalfWidth;
  const network = districtRoads(id, center, recipe.width, recipe.depth, internalOffset, linkDirection, recipe.topology, apron);
  const { nodes, roads, lanes, laneJunctions } = network;
  const laneReach = reachability(lanes.map(lane => lane.id), laneJunctions.flatMap(junction =>
    junction.connectors.map(link => ({ from: link.fromLaneId, to: link.toLaneId }))));
  const brokenLaneEnds = laneJunctions.flatMap(junction => junction.links.flatMap(link => {
    const lane = lanes.find(candidate => candidate.id === link.laneId)!;
    const broken = (lane.toNodeId === junction.nodeId && !link.successors.length)
      || (lane.fromNodeId === junction.nodeId && !link.predecessors.length);
    return broken ? [{ laneId: lane.id, junctionId: junction.nodeId }] : [];
  }));
  if (recipe.topology !== 'two-way-ring' && (brokenLaneEnds.length || laneReach.smallest !== laneReach.total)) {
    return { status: 'no-fit', reason: 'lane-connectivity', laneReach, brokenLaneEnds } as const;
  }
  const junctions = districtJunctions(nodes, lanes, laneJunctions, apron);
  if (!junctions) return { status: 'no-fit', reason: 'turn-clearance' } as const;
  const infrastructure = districtReservations(roads, lanes, nodes, junctions, apron);
  if (!infrastructure) return { status: 'no-fit', reason: 'reservations' } as const;
  const { reservations, walkNodes, walkLinks } = infrastructure;
  const walkReach = reachability(walkNodes.map(node => node.id), walkLinks.flatMap(({ from, to }) => [{ from, to }, { from: to, to: from }]));
  if (walkReach.smallest !== walkReach.total) return { status: 'no-fit', reason: 'walk-connectivity' } as const;

  const descriptor = { id, recipe, region: { id: region.id, coord: { ...region.coord } },
    siteIntent: { ...intent, orientation: { ...intent.orientation } }, center, internalOffset, linkDirection,
    profiles: PROFILES, level: 0 } as const;
  const anchors = districtAnchors(id, region.landmarks, network, infrastructure);
  const sliceMap = new Map<string, RegionCoord>();
  for (const part of reservations) for (const cell of districtCellsFor(part.bounds)) sliceMap.set(`${cell.i},${cell.j}`, cell);
  const cells = [...sliceMap.values()].sort((a, b) => a.i - b.i || a.j - b.j);
  const vehicleFit = { scope: 'rigid-body-geometry', envelopes: DISTRICT_VEHICLE_ENVELOPES, elbowVehicles: DISTRICT_ELBOW_VEHICLES,
    excluded: ['attached-trailer', 'dynamic-driving'] } as const;
  return { status: recipe.topology === 'two-way-ring' ? 'control' as const : 'planned' as const,
    descriptor, nodes, roads, lanes, junctions, ...infrastructure, anchors, cells, laneReach, walkReach, vehicleFit };
}

export type OrganicDistrictPlan = Exclude<ReturnType<typeof attemptSite>, { status: 'no-fit' }>;

export function planOrganicDistrict(input: unknown) {
  const recipe = readRecipe(input);
  if (typeof recipe === 'string') return freezeDistrict({ status: recipe } as const);
  let failure: Extract<ReturnType<typeof attemptSite>, { status: 'no-fit' }> | null = null;
  for (const coord of candidateRegions(recipe)) {
    const candidate = drySite(recipe, coord);
    if (!candidate) continue;
    const result = attemptSite(recipe, candidate);
    if (result.status !== 'no-fit') return freezeDistrict(result);
    failure ??= result;
  }
  return freezeDistrict(failure ?? { status: 'no-fit', reason: 'dry-space' } as const);
}

export function sliceOrganicDistrict(plan: OrganicDistrictPlan, cell: RegionCoord) {
  if (!Number.isSafeInteger(cell.i) || !Number.isSafeInteger(cell.j)) throw new RangeError('Invalid Organic District cell');
  const coord = { i: cell.i || 0, j: cell.j || 0 };
  const bounds = districtCellBounds(coord);
  if (!Object.values(bounds).every(Number.isSafeInteger)) throw new RangeError('Unsupported Organic District cell');
  const fragments = plan.reservations.flatMap((part: DistrictReservation) => {
    const clipped = clipDistrictBounds(part.bounds, bounds);
    if (!clipped) return [];
    return [{ reservationId: part.id, sourceId: part.sourceId, kind: part.kind, level: part.level, bounds: clipped,
      owner: part.owner, owned: sameCell(part.owner, coord) }];
  });
  const ownsPoint = (point: DistrictPoint) => sameCell(districtCellAt(point), coord);
  return freezeDistrict({ descriptorId: plan.descriptor.id, cell: coord, bounds, fragments,
    ownedJunctionIds: plan.nodes.filter(ownsPoint).map(node => node.id),
    ownedRoadIds: plan.roads.filter(road => ownsPoint(districtMidpoint(road.start, road.end))).map(road => road.id),
    ownedLaneIds: plan.lanes.filter(lane => ownsPoint(districtMidpoint(lane.from, lane.to))).map(lane => lane.id),
    ownedWalkNodeIds: plan.walkNodes.filter(ownsPoint).map(node => node.id),
    ownedWalkLinkIds: plan.walkLinks.filter(link => ownsPoint(districtMidpoint(link.points[0], link.points[link.points.length - 1]))).map(link => link.id),
    ownedAnchorIds: plan.anchors.filter(anchor => sameCell(anchor.owner, coord)).map(anchor => anchor.id) });
}
