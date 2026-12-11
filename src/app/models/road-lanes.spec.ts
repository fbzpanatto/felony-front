import {
  connectRoadLanes,
  directedRoadLanes,
  roadLaneEndOffset,
  type DirectedRoadLane,
  type RoadJunction,
  type RoadLaneConnector,
  type RoadLaneSection,
} from './road-lanes';
import type { RoadProfileId } from './road-profile';

function road(id: string, profileId: RoadProfileId, startNodeId: string, endNodeId: string): RoadLaneSection {
  return {
    id, profileId, startNodeId, endNodeId,
    startTangent: { x: 1, z: 0 }, endTangent: { x: 1, z: 0 },
  };
}

function connection(
  from: DirectedRoadLane,
  to: DirectedRoadLane,
  movement: RoadLaneConnector['movement'] = 'through',
  crossesMedian = false,
): RoadLaneConnector {
  return { fromLaneId: from.id, toLaneId: to.id, movement, crossesMedian };
}

describe('directedRoadLanes', () => {
  it('keeps the existing lane IDs and uses travel tangents at both ends of a curve', () => {
    const curve = {
      ...road('road', 'legacy-arterial-v1', 'west', 'east'),
      endTangent: { x: 3, z: 4 },
    };
    const lanes = directedRoadLanes(curve);
    expect(lanes.map(lane => lane.id)).toEqual(['road:1:0', 'road:1:1', 'road:-1:0', 'road:-1:1']);
    expect(lanes[0]).toEqual(jasmine.objectContaining({
      fromNodeId: 'west', toNodeId: 'east', fromTangent: { x: 1, z: 0 }, toTangent: { x: 0.6, z: 0.8 },
    }));
    expect(lanes[2]).toEqual(jasmine.objectContaining({
      fromNodeId: 'east', toNodeId: 'west', fromTangent: { x: -0.6, z: -0.8 }, toTangent: { x: -1, z: 0 },
    }));
    expect(roadLaneEndOffset(lanes[0], 'to')).toEqual({ x: -0.8 * 3.45, z: 0.6 * 3.45 });
    expect(roadLaneEndOffset(lanes[2], 'from')).toEqual({ x: 0.8 * 3.45, z: -0.6 * 3.45 });
  });

  it('binds a one-way profile in either canonical orientation without adding an opposing lane', () => {
    const local = road('local', 'local-one-way-v1', 'a', 'b');
    const forward = directedRoadLanes(local);
    const reverse = directedRoadLanes({ ...local, oneWayDirection: -1 });
    expect(forward.length).toBe(1);
    expect(reverse.length).toBe(1);
    expect(forward[0]).toEqual(jasmine.objectContaining({ id: 'local:1:0', fromNodeId: 'a', toNodeId: 'b', offset: 0 }));
    expect(reverse[0]).toEqual(jasmine.objectContaining({ id: 'local:-1:0', fromNodeId: 'b', toNodeId: 'a', offset: 0 }));
    expect(directedRoadLanes({ ...local, profileId: 'local-two-way-v1', oneWayDirection: -1 }).map(lane => lane.offset))
      .toEqual([-1.9, 1.9]);
  });

  it('rejects coincident endpoints and invalid tangents', () => {
    const local = road('local', 'local-one-way-v1', 'a', 'b');
    expect(() => directedRoadLanes({ ...local, endNodeId: 'a' })).toThrowError(/distinct/);
    expect(() => directedRoadLanes({ ...local, endTangent: { x: 0, z: 0 } })).toThrowError(/tangent/);
    expect(() => directedRoadLanes({ ...local, endTangent: { x: Infinity, z: 0 } })).toThrowError(/tangent/);
  });
});

describe('connectRoadLanes', () => {
  const west = directedRoadLanes(road('west', 'boulevard-v1', 'a', 'junction'));
  const east = directedRoadLanes(road('east', 'local-two-way-v1', 'junction', 'b'));
  const north = directedRoadLanes(road('north', 'express-arterial-v1', 'junction', 'c'));
  const transition: RoadJunction = {
    nodeId: 'junction', kind: 'profile-change', taperLength: 60,
    connectors: [
      connection(west[0], east[0], 'merge'),
      connection(west[1], east[0], 'merge'),
      connection(east[1], west[2], 'split'),
      connection(east[1], west[3], 'split'),
    ],
  };

  it('links an explicit two-to-one merge and the reciprocal split regardless of request order', () => {
    const lanes = [...west, ...east];
    const forward = connectRoadLanes(transition, lanes);
    expect(connectRoadLanes({ ...transition, connectors: [...transition.connectors].reverse() }, [...lanes].reverse()))
      .toEqual(forward);
    expect(forward.nodeId).toBe('junction');
    expect(forward.taperLength).toBe(60);
    expect(forward.connectors.length).toBe(4);
    expect(forward.links.find(link => link.laneId === east[0].id)?.predecessors).toEqual(['west:1:0', 'west:1:1']);
    expect(forward.links.find(link => link.laneId === east[1].id)?.successors).toEqual(['west:-1:0', 'west:-1:1']);
    expect(forward.connectors.map(connector => connector.id)).toContain(JSON.stringify(['junction', 'west:1:0', 'east:1:0']));
  });

  it('rejects dropped lanes, a missing taper and a false through declaration', () => {
    const lanes = [...west, ...east];
    expect(() => connectRoadLanes({ ...transition, connectors: transition.connectors.slice(1) }, lanes))
      .toThrowError(/unconnected lane/);
    expect(() => connectRoadLanes({ ...transition, taperLength: 0 }, lanes)).toThrowError(/explicit taper/);
    expect(() => connectRoadLanes({
      ...transition, connectors: [connection(west[0], east[0]), ...transition.connectors.slice(1)],
    }, lanes)).toThrowError(/declared movement/);
    expect(() => connectRoadLanes(transition, [...lanes, ...north])).toThrowError(/two road sections/);
  });

  it('rejects a reversal and lane mappings that cross inside a taper', () => {
    const reversedSection = {
      ...road('east', 'local-two-way-v1', 'junction', 'b'), startTangent: { x: -1, z: 0 },
    };
    expect(() => connectRoadLanes(transition, [...west, ...directedRoadLanes(reversedSection)]))
      .toThrowError(/reverses the direction/);
    const opposing = directedRoadLanes(road('east', 'boulevard-v1', 'junction', 'b'));
    expect(() => connectRoadLanes({
      ...transition,
      connectors: [
        connection(west[0], opposing[1]), connection(west[1], opposing[0]),
        connection(opposing[2], west[2]), connection(opposing[3], west[3]),
      ],
    }, [...west, ...opposing])).toThrowError(/crosses its lane mappings/);
  });

  it('rejects wrong-way, U-turn and duplicate links at an ordinary junction', () => {
    const junction = { nodeId: 'junction', kind: 'junction' } as const;
    const lanes = [...west, ...east];
    for (const invalid of [connection(west[2], east[0]), connection(west[0], east[1]), connection(west[0], west[2])]) {
      expect(() => connectRoadLanes({ ...junction, connectors: [invalid] }, lanes)).toThrowError(/incoming lane/);
    }
    const link = connection(west[0], east[0]);
    expect(() => connectRoadLanes({ ...junction, connectors: [link, link] }, lanes)).toThrowError(/Duplicate lane connector/);
    expect(() => connectRoadLanes({ ...junction, connectors: [link] }, [...lanes, east[0]])).toThrowError(/Duplicate lane ID/);
  });

  it('requires an explicit opening for the boulevard and a ramp for express access', () => {
    const southTangent = { x: 0, z: 1 };
    const south = directedRoadLanes({
      ...road('south', 'local-two-way-v1', 'junction', 'd'),
      startTangent: southTangent, endTangent: southTangent,
    });
    const lanes = [...west, ...east, ...north, ...south];
    const junction = { nodeId: 'junction', kind: 'junction' } as const;
    const boulevardTurn = connection(west[0], south[0], 'right', true);
    const expressEntry = connection(west[0], north[0]);
    expect(() => connectRoadLanes({ ...junction, connectors: [boulevardTurn] }, lanes)).toThrowError(/closed median/);
    expect(connectRoadLanes({ ...junction, medianOpening: true, connectors: [boulevardTurn] }, lanes)
      .connectors[0].crossesMedian).toBeTrue();
    expect(() => connectRoadLanes({ ...junction, connectors: [expressEntry] }, lanes)).toThrowError(/Controlled-access/);
    expect(connectRoadLanes({ ...junction, kind: 'ramp', connectors: [expressEntry] }, lanes).connectors.length).toBe(1);
    expect(() => connectRoadLanes({
      ...junction, kind: 'ramp', connectors: [connection(east[1], north[0])],
    }, lanes)).toThrowError(/reverses the direction/);
    expect(() => connectRoadLanes({
      ...junction, kind: 'ramp', medianOpening: true, connectors: [{ ...expressEntry, crossesMedian: true }],
    }, lanes)).toThrowError(/closed median/);
  });
});
