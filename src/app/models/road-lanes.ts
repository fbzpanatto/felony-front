import {
  lateralRoadOffset,
  ROAD_PROFILES,
  roadCrossSection,
  roadLaneId,
  type LaneDirection,
  type ProfileLane,
  type RoadProfileId,
  type RoadTangent,
} from './road-profile';

export interface RoadLaneSection {
  readonly id: string;
  readonly profileId: RoadProfileId;
  readonly startNodeId: string;
  readonly endNodeId: string;
  readonly startTangent: RoadTangent;
  readonly endTangent: RoadTangent;
  readonly oneWayDirection?: LaneDirection;
}

export interface DirectedRoadLane extends ProfileLane {
  readonly id: string;
  readonly roadId: string;
  readonly profileId: RoadProfileId;
  readonly fromNodeId: string;
  readonly toNodeId: string;
  readonly fromTangent: RoadTangent;
  readonly toTangent: RoadTangent;
}

export type RoadMovement = 'through' | 'left' | 'right' | 'merge' | 'split';
export type RoadConnectorKind = 'junction' | 'profile-change' | 'ramp';

export interface RoadLaneConnector {
  readonly fromLaneId: string;
  readonly toLaneId: string;
  readonly movement: RoadMovement;
  readonly crossesMedian: boolean;
}

export interface RoadJunction {
  readonly nodeId: string;
  readonly kind: RoadConnectorKind;
  readonly medianOpening?: boolean;
  readonly taperLength?: number;
  readonly connectors: readonly RoadLaneConnector[];
}

interface BuiltRoadConnector extends RoadLaneConnector {
  readonly id: string;
}

interface RoadLaneLinks {
  readonly laneId: string;
  readonly predecessors: readonly string[];
  readonly successors: readonly string[];
}

export interface RoadLaneJunction extends Omit<RoadJunction, 'connectors'> {
  readonly connectors: readonly BuiltRoadConnector[];
  readonly links: readonly RoadLaneLinks[];
}

function unitTangent({ x, z }: RoadTangent): RoadTangent {
  const length = Math.hypot(x, z);
  if (!Number.isFinite(length) || length === 0) throw new Error('Road tangent must be finite and nonzero');
  return { x: x / length, z: z / length };
}

function reverseTangent({ x, z }: RoadTangent): RoadTangent {
  return { x: -x || 0, z: -z || 0 };
}

export function directedRoadLanes(section: RoadLaneSection): readonly DirectedRoadLane[] {
  if (section.startNodeId === section.endNodeId) throw new Error('Road endpoints must be distinct');
  const start = unitTangent(section.startTangent);
  const end = unitTangent(section.endTangent);
  return roadCrossSection(section.profileId, section.oneWayDirection).lanes.map(lane => {
    const forward = lane.direction === 1;
    return {
      ...lane,
      id: roadLaneId(section.id, lane), roadId: section.id, profileId: section.profileId,
      fromNodeId: forward ? section.startNodeId : section.endNodeId,
      toNodeId: forward ? section.endNodeId : section.startNodeId,
      fromTangent: forward ? start : reverseTangent(end),
      toTangent: forward ? end : reverseTangent(start),
    };
  });
}

export function roadLaneEndOffset(lane: DirectedRoadLane, end: 'from' | 'to'): RoadTangent {
  const travelTangent = end === 'from' ? lane.fromTangent : lane.toTangent;
  return lateralRoadOffset(travelTangent, lane.offset * lane.direction);
}

export function connectRoadLanes(
  junction: RoadJunction,
  lanes: readonly DirectedRoadLane[],
): RoadLaneJunction {
  const incident = lanes.filter(lane => lane.fromNodeId === junction.nodeId || lane.toNodeId === junction.nodeId);
  const laneById = new Map(incident.map(lane => [lane.id, lane]));
  if (laneById.size !== incident.length) throw new Error('Duplicate lane ID');
  const links = new Map(incident.map(lane => [
    lane.id, { laneId: lane.id, predecessors: [] as string[], successors: [] as string[] },
  ]));
  const connectorIds = new Set<string>();
  const connectors = junction.connectors.map(connector => {
    const from = laneById.get(connector.fromLaneId);
    const to = laneById.get(connector.toLaneId);
    if (from?.toNodeId !== junction.nodeId || to?.fromNodeId !== junction.nodeId || from.roadId === to.roadId) {
      throw new Error('Connector does not advance from an incoming lane to an outgoing lane');
    }
    validateMovement(junction, connector, from, to);
    const id = JSON.stringify([junction.nodeId, from.id, to.id]);
    if (connectorIds.has(id)) throw new Error('Duplicate lane connector');
    connectorIds.add(id);
    links.get(from.id)!.successors.push(to.id);
    links.get(to.id)!.predecessors.push(from.id);
    return { ...connector, id };
  });

  if (junction.kind === 'profile-change') {
    validateProfileChange(junction, laneById, connectors, links);
  }
  return {
    ...junction,
    connectors: connectors.sort((a, b) => compareIds(a.id, b.id)),
    links: [...links.values()].sort((a, b) => compareIds(a.laneId, b.laneId)).map(link => ({
      ...link, predecessors: link.predecessors.sort(), successors: link.successors.sort(),
    })),
  };
}

function validateMovement(
  junction: RoadJunction,
  connector: RoadLaneConnector,
  from: DirectedRoadLane,
  to: DirectedRoadLane,
): void {
  const fromProfile = ROAD_PROFILES[from.profileId];
  const toProfile = ROAD_PROFILES[to.profileId];
  const express = [fromProfile, toProfile].some(profile => profile.access === 'ramps-only');
  if (express && (junction.kind === 'junction' || connector.movement === 'left' || connector.movement === 'right')) {
    throw new Error('Controlled-access roads require a ramp or continuous profile transition');
  }
  if (connector.crossesMedian && (
    junction.kind !== 'junction' || !junction.medianOpening ||
    [fromProfile, toProfile].every(profile => !profile.median) ||
    [fromProfile, toProfile].some(profile => profile.median?.openings === 'none')
  )) {
    throw new Error('Connector crosses a closed median');
  }
  const mergeOrSplit = connector.movement === 'merge' || connector.movement === 'split';
  if (mergeOrSplit && (junction.kind === 'junction' || !positiveLength(junction.taperLength))) {
    throw new Error('Merges and splits require an explicit taper');
  }
  const alignment = from.toTangent.x * to.fromTangent.x + from.toTangent.z * to.fromTangent.z;
  if ((connector.movement === 'through' || mergeOrSplit) && alignment <= 0) {
    throw new Error('Connector reverses the direction of travel');
  }
}

function validateProfileChange(
  junction: RoadJunction,
  laneById: ReadonlyMap<string, DirectedRoadLane>,
  connectors: readonly RoadLaneConnector[],
  links: ReadonlyMap<string, RoadLaneLinks>,
): void {
  const lanes = [...laneById.values()];
  if (new Set(lanes.map(lane => lane.roadId)).size !== 2) {
    throw new Error('A profile transition must join two road sections');
  }
  if (!positiveLength(junction.taperLength)) throw new Error('Profile change requires an explicit taper');
  for (const lane of lanes) {
    const link = links.get(lane.id)!;
    const incoming = lane.toNodeId === junction.nodeId;
    const peers = incoming ? link.successors : link.predecessors;
    if (!peers.length) throw new Error('Profile transition leaves an unconnected lane');
  }
  for (const connector of connectors) {
    const from = laneById.get(connector.fromLaneId)!;
    const to = laneById.get(connector.toLaneId)!;
    const merge = links.get(to.id)!.predecessors.length > 1;
    const split = links.get(from.id)!.successors.length > 1;
    if (connector.movement !== (merge ? 'merge' : split ? 'split' : 'through') || (merge && split)) {
      throw new Error('Profile transition requires the declared movement to match the lane mapping');
    }
    for (const peer of connectors) {
      const peerFrom = laneById.get(peer.fromLaneId)!;
      if (peerFrom.roadId !== from.roadId) continue;
      const peerTo = laneById.get(peer.toLaneId)!;
      if ((from.index - peerFrom.index) * (to.index - peerTo.index) < 0) {
        throw new Error('Profile transition crosses its lane mappings');
      }
    }
  }
}

function positiveLength(length: number | undefined): boolean {
  return length !== undefined && Number.isFinite(length) && length > 0;
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
