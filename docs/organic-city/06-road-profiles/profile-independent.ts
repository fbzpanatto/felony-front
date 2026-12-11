import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { ROAD_PROFILES, ROAD_PROFILE_IDS, roadCrossSection } from '../../../src/app/models/road-profile';
import { connectRoadLanes, directedRoadLanes, roadLaneEndOffset, type DirectedRoadLane, type RoadJunction, type RoadLaneConnector } from '../../../src/app/models/road-lanes';

type ProfileId = typeof ROAD_PROFILE_IDS[number];
const approximate = (a: number, b: number) => assert.ok(Math.abs(a-b) < 0.000000001, `${a} != ${b}`);
const expected = {
  'legacy-arterial-v1': {laneWidth: 6.9, lanes: 4, pavement: 27.6, full: 80, walk: 16.6, median: 0},
  'local-one-way-v1': {laneWidth: 4, lanes: 1, pavement: 4, full: 8.4, walk: 3.1, median: 0},
  'local-two-way-v1': {laneWidth: 3.8, lanes: 2, pavement: 7.6, full: 12, walk: 4.9, median: 0},
  'boulevard-v1': {laneWidth: 4.5, lanes: 4, pavement: 22, full: 28, walk: 12.5, median: 4},
  'express-arterial-v1': {laneWidth: 4, lanes: 6, pavement: 32, full: 32, walk: 0, median: 5},
};
assert.deepEqual([...ROAD_PROFILE_IDS].sort(), Object.keys(expected).sort());
let offsets = 0;
let invalid = 0;
const digest = createHash('sha256');
for (const id of ROAD_PROFILE_IDS) {
  const profile = ROAD_PROFILES[id];
  const expectedProfile = expected[id];
  for (const direction of [1, -1] as const) {
    const section = roadCrossSection(id, direction);
    assert.equal(section.lanes.length, expectedProfile.lanes);
    approximate(section.carriagewayWidth, expectedProfile.pavement);
    approximate(section.corridorWidth, expectedProfile.full);
    approximate(section.sidewalk?.offset ?? 0, expectedProfile.walk);
    approximate(profile.median?.width ?? 0, expectedProfile.median);
    const bands = section.lanes.map(lane => ({lower: lane.offset - lane.width / 2, upper: lane.offset + lane.width / 2})).sort((a,b) => a.lower - b.lower);
    for (const [index, lane] of section.lanes.entries()) {
      approximate(lane.width, expectedProfile.laneWidth);
      assert.ok(bands[index].lower >= -section.carriagewayWidth / 2 + profile.shoulderWidth - 1e-9);
      assert.ok(bands[index].upper <= section.carriagewayWidth / 2 - profile.shoulderWidth + 1e-9);
      if (index > 0) assert.ok(bands[index-1].upper <= bands[index].lower + 1e-9);
      if (profile.directions === 'one-way') {
        assert.equal(lane.direction, direction);
        assert.equal(lane.offset, 0);
      } else {
        assert.equal(Math.sign(lane.offset), lane.direction);
        assert.ok(Math.abs(lane.offset) - lane.width / 2 >= expectedProfile.median / 2 - 1e-9);
      }
    }
    const angles = Array.from({length: 32}, (_, index) => index * Math.PI / 16);
    for (const angle of angles) {
      const startTangent = {x: Math.cos(angle) * 23, z: Math.sin(angle) * 23};
      const endTangent = {x: Math.cos(angle + 0.37) * 5, z: Math.sin(angle + 0.37) * 5};
      const lanes = directedRoadLanes({id, profileId: id, startNodeId: 'start', endNodeId: 'end', startTangent, endTangent, oneWayDirection: direction});
      assert.equal(new Set(lanes.map(lane => lane.id)).size, lanes.length);
      for (const lane of lanes) {
        const forward = lane.direction === 1;
        assert.equal(lane.id, `${id}:${lane.direction}:${lane.index}`);
        assert.equal(lane.fromNodeId, forward ? 'start' : 'end');
        assert.equal(lane.toNodeId, forward ? 'end' : 'start');
        for (const end of ['from', 'to'] as const) {
          const heading = (end === 'from') === forward ? angle : angle + 0.37;
          const tangent = end === 'from' ? lane.fromTangent : lane.toTangent;
          approximate(tangent.x, lane.direction * Math.cos(heading));
          approximate(tangent.z, lane.direction * Math.sin(heading));
          const offset = roadLaneEndOffset(lane, end);
          approximate(offset.x, lane.offset * Math.sin(heading));
          approximate(offset.z, -lane.offset * Math.cos(heading));
          offsets++;
        }
        digest.update(JSON.stringify(lane)+'\n');
      }
    }
  }
}
const section = (id: string, profileId: ProfileId, startNodeId: string, endNodeId: string, x: number, z: number) => {
  const direction = {x,z};
  return directedRoadLanes({id, profileId, startNodeId, endNodeId, startTangent: direction, endTangent: direction});
};
const west = section('west', 'local-two-way-v1', 'W', 'J', 1, 0);
const east = section('east', 'boulevard-v1', 'E', 'J', -1, 0);
const north = section('north', 'local-two-way-v1', 'N', 'J', 0, 1);
const express = section('express', 'express-arterial-v1', 'E2', 'J', -1, 0);
const lane = (lanes: readonly DirectedRoadLane[], into: boolean, index = 0) => {
  const matched = lanes.find(lane => (into ? lane.toNodeId : lane.fromNodeId) === 'J' && lane.index === index);
  assert.ok(matched);
  return matched;
};
const connector = (from: DirectedRoadLane, to: DirectedRoadLane, movement: RoadLaneConnector['movement'], crossesMedian = false): RoadLaneConnector => ({fromLaneId: from.id, toLaneId: to.id, movement, crossesMedian});
const transitions = [
  connector(lane(west, true), lane(east, false, 0), 'split'),
  connector(lane(west, true), lane(east, false, 1), 'split'),
  connector(lane(east, true, 0), lane(west, false), 'merge'),
  connector(lane(east, true, 1), lane(west, false), 'merge'),
];
const graph = [...west, ...east];
const transition: RoadJunction = {nodeId: 'J', kind: 'profile-change', taperLength: 48, connectors: transitions};
const valid = connectRoadLanes(transition, graph);
assert.deepEqual(valid, connectRoadLanes({...transition, connectors:[...transitions].reverse()}, [...graph].reverse()));
assert.deepEqual(valid.links.find(link => link.laneId === lane(west, true).id)?.successors, [lane(east, false, 0).id,lane(east, false, 1).id]);
assert.deepEqual(valid.links.find(link => link.laneId === lane(west, false).id)?.predecessors, [lane(east, true, 0).id,lane(east, true, 1).id]);
const reject = (fn: () => unknown) => { assert.throws(fn); invalid++; };
for (const taperLength of [undefined, NaN, -20, Infinity, 0]) reject(() => connectRoadLanes({...transition,taperLength}, graph));
reject(() => connectRoadLanes({...transition,connectors:transitions.slice(1)}, graph));
reject(() => connectRoadLanes({...transition,connectors:[...transitions,transitions[0]]}, graph));
reject(() => connectRoadLanes(transition, [...graph,graph[0]]));
reject(() => connectRoadLanes({...transition,connectors:transitions.map(link => ({...link,movement:'through'}))}, graph));
const right = connector(lane(east, true),lane(north,false),'right',true);
const junction: RoadJunction = {nodeId: 'J', kind: 'junction', connectors: [right]};
reject(() => connectRoadLanes(junction, [...north, ...east]));
assert.equal(connectRoadLanes({...junction, medianOpening:true}, [...north,...east]).connectors.length,1);
reject(() => connectRoadLanes({...junction,medianOpening:true}, [...north,...express]));
reject(() => connectRoadLanes({...junction,medianOpening:true,connectors:[connector(lane(express,true),lane(north,false),'left',true)]}, [...north,...express]));
reject(() => connectRoadLanes({...junction,connectors:[connector(lane(express,true),lane(west,false),'through')]}, [...west,...express]));
reject(() => connectRoadLanes({...junction,connectors:[connector(lane(east,false),lane(north,false),'left',true)]}, [...north,...east]));
reject(() => connectRoadLanes({...junction,connectors:[connector(lane(east,true),lane(east,false),'through')]}, east));
reject(() => section('zero','legacy-arterial-v1','J','E',0,0));
reject(() => section('bad','legacy-arterial-v1','J','E',Infinity,2));
reject(() => section('loop','legacy-arterial-v1','J','J',1,0));
assert.equal(valid.taperLength, 48);
assert.equal(valid.kind, 'profile-change');
reject(() => connectRoadLanes(transition, [...graph, ...north]));
const overlapping = section('backtracking', 'local-two-way-v1', 'J', 'backwards', -1, 0);
const reversal: RoadJunction = {nodeId:'J', kind:'profile-change', connectors:[
  connector(lane(west,true),lane(overlapping,false),'through'),
  connector(lane(overlapping,true),lane(west,false),'through'),
]};
reject(() => connectRoadLanes(reversal, [...west, ...overlapping]));
const wideWest = section('wideWest','boulevard-v1','WW','J',1,0);
const inversions: RoadJunction = {nodeId:'J',kind:'profile-change',taperLength:51,connectors:[
  connector(lane(wideWest,true,0),lane(east,false,1),'through'),
  connector(lane(wideWest,true,1),lane(east,false,0),'through'),
  connector(lane(east,true,0),lane(wideWest,false,0),'through'),
  connector(lane(east,true,1),lane(wideWest,false,1),'through'),
]};
reject(() => connectRoadLanes(inversions,[...wideWest,...east]));
const slant = section('slant','local-two-way-v1','J','otherSide',1,5);
const sharp: RoadJunction = {nodeId:'J',kind:'profile-change',connectors:[
  connector(lane(west,true),lane(slant,false),'through'),
  connector(lane(slant,true),lane(west,false),'through'),
]};
reject(() => connectRoadLanes(sharp,[...west,...slant]));
const ramp: RoadJunction = {nodeId:'J',kind:'ramp',connectors:[connector(lane(west,true),lane(express,false),'through')]};
assert.equal(connectRoadLanes(ramp,[...west,...express]).connectors.length,1);
const expressWrongWay = section('expressWrongWay','express-arterial-v1','J','wrongWay',-1,0);
reject(() => connectRoadLanes({...ramp,connectors:[connector(lane(west,true),lane(expressWrongWay,false),'through')]},[...west,...expressWrongWay]));
console.log(JSON.stringify({profiles:ROAD_PROFILE_IDS.length, offsets, invalid, sha256:digest.digest('hex')}));
