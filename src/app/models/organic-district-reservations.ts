import { DISTRICT_SIDES, boundsFrom, districtCellAt, dot, frameBounds, framePoint, intersects, offsetPoint,
  type DistrictBounds, type DistrictPoint } from './organic-district-geometry';
import { DISTRICT_BODY_HALF_LENGTH, type DistrictJunction, type DistrictLane, type DistrictRoad,
  type DistrictRoadNode } from './organic-district-roads';
import type { RegionCoord } from './regional-plan';

const CROSSING_WIDTH = 2.8;
const STOP_GAP = 1;
const STOP_WIDTH = 0.5;
const TURN_CROSSING_GAP = 1;
const SIGHT_MARGIN = 0.25;
const SIDES = [-1, 1] as const;
type Side = typeof SIDES[number];
type ReservationKind = 'road' | 'junction' | 'sidewalk' | 'crossing' | 'ramp' | 'stop-line' | 'sight';
interface WalkPoint extends DistrictPoint { readonly y: number }
interface WalkNode extends WalkPoint { readonly id: string }
export interface DistrictReservation {
  readonly id: string;
  readonly sourceId: string;
  readonly kind: ReservationKind;
  readonly bounds: DistrictBounds;
  readonly owner: RegionCoord;
  readonly level: 0;
}
interface WalkLink {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly crossingId: string | null;
  readonly points: readonly WalkPoint[];
}
interface DistrictCrossing {
  readonly id: string;
  readonly junctionId: string;
  readonly roadId: string;
  readonly priority: 'pedestrian';
  readonly conflictLaneIds: readonly string[];
  readonly rampIds: readonly string[];
  readonly stopLines: readonly { readonly id: string; readonly laneId: string; readonly center: DistrictPoint }[];
  readonly sightAnchors: readonly { readonly laneId: string; readonly bodyCenter: DistrictPoint }[];
}

export function districtMidpoint(a: DistrictPoint, b: DistrictPoint): DistrictPoint {
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
}

function reservation(sourceId: string, kind: ReservationKind, part: string | number, bounds: DistrictBounds): DistrictReservation {
  const anchor = districtMidpoint({ x: bounds.minX, z: bounds.minZ }, { x: bounds.maxX, z: bounds.maxZ });
  return { id: `${sourceId}/${kind}/${part}`, sourceId, kind, bounds, owner: districtCellAt(anchor), level: 0 };
}

function walkNode(id: string, point: DistrictPoint, y: number): WalkNode {
  return { id, ...point, y };
}

function walkPoint({ x, y, z }: WalkPoint): WalkPoint { return { x, y, z }; }

function walkLink(from: WalkNode, to: WalkNode, crossingId: string | null = null, via: readonly WalkPoint[] = []): WalkLink {
  return { id: JSON.stringify([from.id, to.id]), from: from.id, to: to.id, crossingId, points: [walkPoint(from), ...via, walkPoint(to)] };
}

function towardRoad(node: DistrictRoadNode, road: DistrictRoad): DistrictPoint {
  return node.id === road.start.id ? road.tangent : offsetPoint({ x: 0, z: 0 }, road.tangent, -1);
}

function mouthId(road: DistrictRoad, node: DistrictRoadNode, side: Side): string {
  return `${road.id}/mouth/${node.id}/${side}`;
}

export function districtWalkAnchorId(road: DistrictRoad, side: Side): string { return `${road.id}/walk/${side}`; }

export function districtReservations(roads: readonly DistrictRoad[], lanes: readonly DistrictLane[],
  nodes: readonly DistrictRoadNode[], junctions: readonly DistrictJunction[], apron: number) {
  const reservations: DistrictReservation[] = [];
  const walkNodes: WalkNode[] = [];
  const walkLinks: WalkLink[] = [];
  const crossings: DistrictCrossing[] = [];
  const walkById = new Map<string, WalkNode>();
  const walk = (id: string, point: DistrictPoint, y: number): WalkNode => {
    const node = walkNode(id, point, y);
    walkById.set(id, node);
    walkNodes.push(node);
    return node;
  };
  const depth = apron + DISTRICT_BODY_HALF_LENGTH + TURN_CROSSING_GAP;
  const crossingFar = depth + CROSSING_WIDTH;
  const stopNear = crossingFar + STOP_GAP;
  const stopFar = stopNear + STOP_WIDTH;
  if (roads.some(road => road.length / 2 <= stopFar + DISTRICT_BODY_HALF_LENGTH)) return null;

  for (const road of roads) {
    const { id, start, end, tangent, length, halfWidth, sidewalk } = road;
    const reverse = towardRoad(end, road);
    const walkStart = apron + sidewalk.width;
    reservations.push(reservation(id, 'road', 'surface',
      boundsFrom(framePoint(start, tangent, apron, -halfWidth), framePoint(end, reverse, apron, -halfWidth))));
    for (const side of SIDES) {
      reservations.push(reservation(id, 'sidewalk', side,
        boundsFrom(framePoint(start, tangent, walkStart, side * halfWidth),
          framePoint(end, reverse, walkStart, -side * (halfWidth + sidewalk.width)))));
    }
    const roadLanes = lanes.filter(lane => lane.roadId === id);
    for (const node of [start, end]) {
      const direction = towardRoad(node, road);
      const crossing = reservation(id, 'crossing', node.id, frameBounds(node, direction, depth, crossingFar, -halfWidth, halfWidth));
      const station = (depth + crossingFar) / 2;
      const crossingNodes = SIDES.map(side => walk(`${crossing.id}/${side}`,
        framePoint(node, direction, station, side * sidewalk.offset), sidewalk.elevation));
      const curbs = SIDES.map(side => ({ ...framePoint(node, direction, station, side * halfWidth), y: 0 }));
      const ramps = SIDES.map(side => reservation(id, 'ramp', `${node.id}/${side}`,
        frameBounds(node, direction, depth, crossingFar, side * halfWidth, side * sidewalk.offset)));
      const laneOffset = (lane: DistrictLane) => node.id === start.id ? lane.offset : -lane.offset;
      const stopLines = roadLanes.filter(lane => lane.toNodeId === node.id).map(lane => {
        const localOffset = laneOffset(lane);
        const stop = reservation(id, 'stop-line', lane.id,
          frameBounds(node, direction, stopNear, stopFar, localOffset - lane.width / 2, localOffset + lane.width / 2));
        reservations.push(stop);
        return { id: stop.id, laneId: lane.id, center: framePoint(node, direction, (stopNear + stopFar) / 2, localOffset) };
      });
      const sightAnchors = roadLanes.map(lane => ({ laneId: lane.id,
        bodyCenter: framePoint(node, direction, stopFar + DISTRICT_BODY_HALF_LENGTH, laneOffset(lane)) }));
      reservations.push(crossing, ...ramps);
      crossings.push({ id: crossing.id, junctionId: node.id, roadId: id, priority: 'pedestrian',
        conflictLaneIds: roadLanes.map(lane => lane.id), rampIds: ramps.map(part => part.id), stopLines, sightAnchors });
      walkLinks.push(walkLink(crossingNodes[0], crossingNodes[1], crossing.id, curbs));
      for (const [index, side] of SIDES.entries()) {
        const mouth = walk(mouthId(road, node, side),
          framePoint(node, direction, apron + sidewalk.pathFromCurb, side * sidewalk.offset), sidewalk.elevation);
        walkLinks.push(walkLink(mouth, crossingNodes[index]));
      }
    }
    for (const side of SIDES) {
      const middle = walk(districtWalkAnchorId(road, side), framePoint(start, tangent, length / 2, side * sidewalk.offset),
        sidewalk.elevation);
      walkLinks.push(walkLink(walkById.get(`${id}/crossing/${start.id}/${side}`)!, middle),
        walkLink(middle, walkById.get(`${id}/crossing/${end.id}/${-side}`)!));
    }
  }

  for (const node of nodes) {
    const junction = junctions.find(candidate => candidate.nodeId === node.id)!;
    const incident = roads.filter(road => road.start.id === node.id || road.end.id === node.id);
    const sidewalk = incident[0].sidewalk;
    const ringPath = apron + sidewalk.pathFromCurb;
    const outer = apron + sidewalk.width;
    reservations.push(reservation(node.id, 'junction', 'apron', junction.apron));
    const approaches = crossings.filter(crossing => crossing.junctionId === node.id);
    for (const [index, first] of approaches.entries()) {
      for (const [secondIndex, second] of approaches.slice(index + 1).entries()) {
        const points = [...first.sightAnchors, ...second.sightAnchors].map(anchor => anchor.bodyCenter);
        const min = { x: Math.min(...points.map(point => point.x)), z: Math.min(...points.map(point => point.z)) };
        const max = { x: Math.max(...points.map(point => point.x)), z: Math.max(...points.map(point => point.z)) };
        reservations.push(reservation(node.id, 'sight', `${index}/${index + 1 + secondIndex}`, boundsFrom(min, max, SIGHT_MARGIN)));
      }
    }
    const corners = DISTRICT_SIDES.map((direction, index) => walk(`${node.id}/corner/${index}`,
      framePoint(node, direction, ringPath, -ringPath), sidewalk.elevation));
    for (const [index, direction] of DISTRICT_SIDES.entries()) {
      const road = incident.find(candidate => dot(towardRoad(node, candidate), direction) === 1);
      const sideLimit = direction.x === 0 ? apron : outer;
      const previousCorner = corners[(index + 3) % 4];
      const nextCorner = corners[index];
      if (!road) {
        reservations.push(reservation(node.id, 'sidewalk', index, frameBounds(node, direction, apron, outer, -sideLimit, sideLimit)));
        walkLinks.push(walkLink(previousCorner, nextCorner));
        continue;
      }
      for (const side of SIDES) {
        reservations.push(reservation(node.id, 'sidewalk', `${index}/${side}`,
          frameBounds(node, direction, apron, outer, side * road.halfWidth, side * sideLimit)));
        walkLinks.push(walkLink(side === 1 ? previousCorner : nextCorner, walkById.get(mouthId(road, node, side))!));
      }
    }
  }

  const support = reservations.filter(part => part.kind === 'road' || part.kind === 'junction' || part.kind === 'sidewalk');
  if (support.some((part, index) => support.slice(index + 1).some(other => intersects(part.bounds, other.bounds)))) return null;
  const protectedSpace = reservations.filter(({ kind }) => kind === 'sidewalk' || kind === 'crossing' || kind === 'ramp' || kind === 'stop-line');
  if (junctions.some(junction => junction.movements.some(movement =>
    movement.sweptBounds.some(bounds => protectedSpace.some(part => intersects(bounds, part.bounds)))))) return null;
  return { reservations, walkNodes, walkLinks, crossings };
}
