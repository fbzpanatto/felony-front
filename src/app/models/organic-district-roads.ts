import { CONFIG } from './constants';
import { DISTRICT_ELBOW_RADIUS, DISTRICT_SIDES, boundsFrom, cross, dot, frameBounds, freezeDistrict, offsetPoint, type DistrictBounds,
  type DistrictPoint } from './organic-district-geometry';
import { connectRoadLanes, directedRoadLanes, roadLaneEndOffset, type DirectedRoadLane, type RoadLaneJunction } from './road-lanes';
import { roadCrossSection } from './road-profile';
import type { VehicleType } from './types';

export type DistrictTopology = 'internal-link' | 'two-way-ring' | 'one-way-perimeter';
export const DISTRICT_ROAD_PROFILES = { twoWay: 'local-two-way-v3', oneWay: 'local-one-way-v2' } as const;
type LocalProfile = typeof DISTRICT_ROAD_PROFILES[keyof typeof DISTRICT_ROAD_PROFILES];
type CrossSection = ReturnType<typeof roadCrossSection>;
export type DistrictSidewalk = NonNullable<CrossSection['sidewalk']>;
export interface DistrictRoadNode extends DistrictPoint { readonly id: string; readonly level: 0 }
export interface DistrictRoad {
  readonly id: string;
  readonly key: string;
  readonly start: DistrictRoadNode;
  readonly end: DistrictRoadNode;
  readonly tangent: DistrictPoint;
  readonly length: number;
  readonly profileId: LocalProfile;
  readonly oneWayDirection: -1 | 1;
  readonly level: 0;
  readonly halfWidth: number;
  readonly sidewalk: DistrictSidewalk;
}
export interface DistrictLane extends DirectedRoadLane {
  readonly from: DistrictPoint;
  readonly to: DistrictPoint;
  readonly length: number;
}
interface DistrictLine { readonly kind: 'line'; readonly from: DistrictPoint; readonly to: DistrictPoint }
interface DistrictArc {
  readonly kind: 'arc';
  readonly from: DistrictPoint;
  readonly to: DistrictPoint;
  readonly center: DistrictPoint;
  readonly radius: number;
  readonly sweepRadians: number;
}
type LaneMovement = RoadLaneJunction['connectors'][number];
export interface DistrictMovement extends LaneMovement {
  readonly path: readonly (DistrictLine | DistrictArc)[];
  readonly turnBounds: DistrictBounds | null;
  readonly sweptBounds: readonly DistrictBounds[];
}
export interface DistrictJunction extends RoadLaneJunction {
  readonly apron: DistrictBounds;
  readonly control: 'priority';
  readonly priorityLaneIds: readonly string[];
  readonly movements: readonly DistrictMovement[];
}

const SAFETY_MARGIN = 0.25;
export const DISTRICT_VEHICLE_ENVELOPES = freezeDistrict((Object.keys(CONFIG.VEHICLES) as VehicleType[]).map(type => {
  const { len, wid, steerMax } = CONFIG.VEHICLES[type];
  return { type, halfLength: len / 2, halfWidth: wid / 2 + 0.15,
    minimumRadius: len * CONFIG.WHEELBASE_RATIO / Math.tan(steerMax) };
}));
export const DISTRICT_ELBOW_VEHICLES = ['sedan'] as const;
const ELBOW_SEDAN = DISTRICT_VEHICLE_ENVELOPES.find(body => body.type === DISTRICT_ELBOW_VEHICLES[0])!;
export const DISTRICT_BODY_HALF_LENGTH = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => body.halfLength));
const BODY_HALF_WIDTH = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => body.halfWidth));
const BODY_CORNER_RADIUS = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => Math.hypot(body.halfLength, body.halfWidth)));
const MINIMUM_TURN_RADIUS = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => body.minimumRadius));
const TURN_RADIUS = Math.ceil(MINIMUM_TURN_RADIUS);
const CLOSED_T_CLEARANCE = 0.01;
const CLOSED_T_TURN_RADIUS = MINIMUM_TURN_RADIUS + 0.2;

const RING = ['ab', 'bc', 'cd', 'da'];
const LINKED_RING = ['ae', 'eb', 'bc', 'cf', 'fd', 'da', 'ef'];

export function districtRoads(id: string, center: DistrictPoint, width: number, depth: number, internalOffset: number,
  linkDirection: -1 | 1, topology: DistrictTopology, apron: number) {
  const linked = topology === 'internal-link';
  const points = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]];
  if (linked) points.push([internalOffset, -depth / 2], [internalOffset, depth / 2]);
  const nodes = points.map(([x, z], i): DistrictRoadNode =>
    ({ id: `${id}/node/${'abcdef'[i]}`, x: center.x + x, z: center.z + z, level: 0 }));
  const roads = (linked ? LINKED_RING : RING).map((key): DistrictRoad => {
    const start = nodes['abcdef'.indexOf(key[0])], end = nodes['abcdef'.indexOf(key[1])];
    const dx = end.x - start.x, dz = end.z - start.z;
    const length = Math.abs(dx) + Math.abs(dz);
    const tangent = { x: Math.sign(dx) || 0, z: Math.sign(dz) || 0 };
    const oneWay = key === 'ef' || (topology === 'one-way-perimeter' && key === 'ab');
    const profileId = oneWay ? DISTRICT_ROAD_PROFILES.oneWay : DISTRICT_ROAD_PROFILES.twoWay;
    const section = roadCrossSection(profileId);
    return { id: `${id}/road/${key}`, key, start, end, tangent, length, profileId, level: 0,
      oneWayDirection: key === 'ef' ? linkDirection : 1, halfWidth: section.carriagewayWidth / 2, sidewalk: section.sidewalk! };
  });
  const lanes = roads.flatMap(road => directedRoadLanes({
    id: road.id, profileId: road.profileId, oneWayDirection: road.oneWayDirection,
    startNodeId: road.start.id, endNodeId: road.end.id, startTangent: road.tangent, endTangent: road.tangent,
  }).map((lane): DistrictLane => {
    const [start, end] = lane.direction === 1 ? [road.start, road.end] : [road.end, road.start];
    return { ...lane, length: road.length - 2 * apron,
      from: offsetPoint(offsetPoint(start, lane.fromTangent, apron), roadLaneEndOffset(lane, 'from'), 1),
      to: offsetPoint(offsetPoint(end, lane.toTangent, -apron), roadLaneEndOffset(lane, 'to'), 1) };
  }));
  const laneJunctions = nodes.map(({ id: nodeId }) => connectRoadLanes({ nodeId, kind: 'junction',
    connectors: lanes.filter(from => from.toNodeId === nodeId).flatMap(from =>
      lanes.filter(to => to.fromNodeId === nodeId && to.roadId !== from.roadId).map(to => {
        const side = cross(from.toTangent, to.fromTangent);
        return { fromLaneId: from.id, toLaneId: to.id, crossesMedian: false,
          movement: side === 0 ? 'through' : side > 0 ? 'left' : 'right' };
      })),
  }, lanes));
  return { nodes, roads, lanes, laneJunctions };
}

function straightBounds(from: DistrictPoint, to: DistrictPoint, tangent: DistrictPoint): DistrictBounds {
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  return frameBounds(from, tangent, -DISTRICT_BODY_HALF_LENGTH, length + DISTRICT_BODY_HALF_LENGTH, -BODY_HALF_WIDTH, BODY_HALF_WIDTH);
}

const delta = (a: DistrictPoint, b: DistrictPoint): DistrictPoint => ({ x: a.x - b.x, z: a.z - b.z });
const reverse = (p: DistrictPoint): DistrictPoint => ({ x: -p.x || 0, z: -p.z || 0 });

function arcBodyBounds(arc: DistrictArc): DistrictBounds {
  const angles = Math.PI / 2;
  const begin = Math.atan2(arc.from.z - arc.center.z, arc.from.x - arc.center.x);
  const direction = Math.sign(arc.sweepRadians);
  const points: DistrictPoint[] = [];
  for (const side of [-BODY_HALF_WIDTH, BODY_HALF_WIDTH]) for (const along of [-DISTRICT_BODY_HALF_LENGTH, DISTRICT_BODY_HALF_LENGTH]) {
    const radius = Math.hypot(arc.radius + side, along);
    const start = begin + Math.atan2(direction * along, arc.radius + side);
    const end = start + arc.sweepRadians;
    const lo = Math.min(start, end), hi = Math.max(start, end);
    const extrema = [lo, hi];
    for (let i = Math.ceil(lo / angles); i * angles < hi; i++) extrema.push(i * angles);
    for (const angle of extrema) points.push(offsetPoint(arc.center, { x: Math.cos(angle), z: Math.sin(angle) }, radius));
  }
  return { minX: Math.min(...points.map(p => p.x)), maxX: Math.max(...points.map(p => p.x)),
    minZ: Math.min(...points.map(p => p.z)), maxZ: Math.max(...points.map(p => p.z)) };
}

function closedTPath(a: DistrictPoint, b: DistrictPoint, inTangent: DistrictPoint, outTangent: DistrictPoint,
  allowance: number): DistrictMovement['path'] | null {
  const length = DISTRICT_BODY_HALF_LENGTH, width = BODY_HALF_WIDTH;
  const clear = allowance - CLOSED_T_CLEARANCE;
  if (clear <= width) return null;
  const r2 = CLOSED_T_TURN_RADIUS;
  const r1 = (width ** 2 + length ** 2 - clear ** 2) / (2 * (clear - width));
  const inset = Math.hypot(r2 + width, length) - r2 - clear;
  if (r1 <= r2 || inset <= 0 || inset >= r1 - r2) return null;

  // Two tangent arcs reach the original outbound axis while moving the tighter circle inward.
  const cos = 1 - inset / (r1 - r2);
  const theta = Math.acos(cos);
  const sin = Math.sin(theta);
  const intersection = offsetPoint(a, inTangent, dot(delta(b, a), inTangent));
  const enter = offsetPoint(intersection, inTangent, -(r2 + (r1 - r2) * sin));
  const pivot = offsetPoint(enter, outTangent, r1);
  const join = offsetPoint(offsetPoint(enter, inTangent, r1 * sin), outTangent, r1 * (1 - cos));
  const exit = offsetPoint(intersection, outTangent, r2 + inset);
  const innerPivot = offsetPoint(exit, inTangent, -r2);
  const sign = cross(inTangent, outTangent);
  if (dot(delta(enter, a), inTangent) <= 0 || dot(delta(b, exit), outTangent) <= 0) return null;
  return [
    { kind: 'line', from: a, to: enter },
    { kind: 'arc', from: enter, to: join, center: pivot, radius: r1, sweepRadians: sign * theta },
    { kind: 'arc', from: join, to: exit, center: innerPivot, radius: r2, sweepRadians: sign * (Math.PI / 2 - theta) },
    { kind: 'line', from: exit, to: b },
  ];
}

function movementPath(connector: LaneMovement, from: DistrictLane, to: DistrictLane, node: DistrictRoadNode,
  apron: number, closed: DistrictPoint | undefined, elbow: boolean): DistrictMovement | null {
  const a = from.to, b = to.from, inTangent = from.toTangent, outTangent = to.fromTangent;
  if (connector.movement === 'through') {
    const delta = { x: b.x - a.x, z: b.z - a.z };
    if (dot(delta, inTangent) <= 0 || cross(delta, inTangent) !== 0) return null;
    return { ...connector, path: [{ kind: 'line', from: a, to: b }], turnBounds: null, sweptBounds: [straightBounds(a, b, inTangent)] };
  }
  if (closed) {
    const entersOuter = dot(outTangent, closed) === -1 && dot(delta(a, node), closed) > 0;
    const leavesOuter = dot(inTangent, closed) === 1 && dot(delta(b, node), closed) > 0;
    if (entersOuter || leavesOuter) {
      const outer = entersOuter ? a : b;
      const lane = entersOuter ? from : to;
      const curb = roadCrossSection(lane.profileId).carriagewayWidth / 2;
      const allowance = curb - dot(delta(outer, node), closed);
      const forward = entersOuter ? closedTPath(a, b, inTangent, outTangent, allowance)
        : closedTPath(b, a, reverse(outTangent), reverse(inTangent), allowance);
      if (!forward) return null;
      const path = entersOuter ? forward : [...forward].reverse().map(part => part.kind === 'arc'
        ? { ...part, from: part.to, to: part.from, sweepRadians: -part.sweepRadians }
        : { ...part, from: part.to, to: part.from });
      const sweptBounds = path.map(part => {
        if (part.kind === 'arc') return arcBodyBounds(part);
        const direction = delta(part.to, part.from);
        const length = Math.hypot(direction.x, direction.z);
        return straightBounds(part.from, part.to, { x: direction.x / length, z: direction.z / length });
      });
      const [first, second] = sweptBounds.slice(1, 3);
      const turnBounds = { minX: Math.min(first.minX, second.minX), maxX: Math.max(first.maxX, second.maxX),
        minZ: Math.min(first.minZ, second.minZ), maxZ: Math.max(first.maxZ, second.maxZ) };
      const extreme = { x: closed.x < 0 ? turnBounds.minX : turnBounds.maxX, z: closed.z < 0 ? turnBounds.minZ : turnBounds.maxZ };
      if (dot(delta(extreme, node), closed) >= curb) return null;
      return { ...connector, path, turnBounds, sweptBounds };
    }
  }
  const intersection = offsetPoint(a, inTangent, dot({ x: b.x - a.x, z: b.z - a.z }, inTangent));
  const radius = elbow ? DISTRICT_ELBOW_RADIUS - dot(delta(a, node), outTangent)
    : closed ? CLOSED_T_TURN_RADIUS : TURN_RADIUS;
  if (elbow) {
    const halfWidth = roadCrossSection(from.profileId).carriagewayWidth / 2;
    const paddedWidth = ELBOW_SEDAN.halfWidth + SAFETY_MARGIN;
    if (radius < ELBOW_SEDAN.minimumRadius || radius - paddedWidth < DISTRICT_ELBOW_RADIUS - halfWidth
      || Math.hypot(radius + paddedWidth, ELBOW_SEDAN.halfLength) > DISTRICT_ELBOW_RADIUS + halfWidth) return null;
  }
  const enter = offsetPoint(intersection, inTangent, -radius);
  const exit = offsetPoint(intersection, outTangent, radius);
  const center = offsetPoint(enter, outTangent, radius);
  const sweepRadians = cross(inTangent, outTangent) * Math.PI / 2;
  const approach = dot({ x: enter.x - a.x, z: enter.z - a.z }, inTangent);
  const departure = dot({ x: b.x - exit.x, z: b.z - exit.z }, outTangent);
  if (approach <= 0 || departure <= 0 || sweepRadians === 0) return null;

  // A cardinal quarter arc is axis-monotone. The maximum corner radius bounds every body pose along it.
  const turnBounds = boundsFrom(enter, exit, BODY_CORNER_RADIUS);
  if (turnBounds.minX < node.x - apron + SAFETY_MARGIN || turnBounds.maxX > node.x + apron - SAFETY_MARGIN
    || turnBounds.minZ < node.z - apron + SAFETY_MARGIN || turnBounds.maxZ > node.z + apron - SAFETY_MARGIN) return null;
  return { ...connector, turnBounds,
    sweptBounds: [straightBounds(a, enter, inTangent), turnBounds, straightBounds(exit, b, outTangent)],
    path: [{ kind: 'line', from: a, to: enter },
      { kind: 'arc', from: enter, to: exit, center, radius, sweepRadians },
      { kind: 'line', from: exit, to: b }],
  };
}

export function districtJunctions(nodes: readonly DistrictRoadNode[], lanes: readonly DistrictLane[],
  junctions: readonly RoadLaneJunction[], apron: number): readonly DistrictJunction[] | null {
  if (!Number.isFinite(TURN_RADIUS) || TURN_RADIUS <= 0) return null;
  if (lanes.some(lane => lane.width / 2 < BODY_HALF_WIDTH + SAFETY_MARGIN || lane.length <= 0)) return null;
  const byLane = new Map(lanes.map(lane => [lane.id, lane]));
  const result: DistrictJunction[] = [];
  for (const junction of junctions) {
    const node = nodes.find(point => point.id === junction.nodeId)!;
    const arms = lanes.flatMap(lane => lane.fromNodeId === node.id ? [lane.fromTangent]
      : lane.toNodeId === node.id ? [reverse(lane.toTangent)] : []);
    const absent = DISTRICT_SIDES.filter(side => !arms.some(arm => dot(side, arm) === 1));
    const closed = absent.length === 1 ? absent[0] : undefined;
    const movements: DistrictMovement[] = [];
    for (const connector of junction.connectors) {
      const from = byLane.get(connector.fromLaneId)!, to = byLane.get(connector.toLaneId)!;
      const movement = movementPath(connector, from, to, node, apron, closed, absent.length === 2);
      if (!movement) return null;
      movements.push(movement);
    }
    result.push({ ...junction, apron: boundsFrom(node, node, apron), control: 'priority', movements,
      priorityLaneIds: junction.connectors.filter(link => link.movement === 'through').map(link => link.fromLaneId) });
  }
  return result;
}

export function reachability(ids: readonly string[], links: readonly { readonly from: string; readonly to: string }[]) {
  const successors = new Map(ids.map(id => [id, [] as string[]]));
  for (const { from, to } of links) successors.get(from)!.push(to);
  const counts = ids.map(origin => {
    const seen = new Set([origin]);
    for (const id of seen) for (const to of successors.get(id)!) seen.add(to);
    return seen.size;
  });
  return { smallest: Math.min(...counts), largest: Math.max(...counts), total: ids.length };
}
