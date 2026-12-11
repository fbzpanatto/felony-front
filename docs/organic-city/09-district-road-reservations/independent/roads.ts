import assert from 'node:assert/strict';
import { CONFIG } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/constants';
import {
  type DistrictRoad, type DistrictRoadNode, type DistrictLane, type DistrictJunction,
} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-roads';
import {
  type Box, type Point, samePoint, interpolate, subtract, unit, assertContainsUnion, vehicleBox,
  contains, clipArea, graphReachable, strictOverlap,
} from './geometry';

export function reviewRoadGeometry(
  nodes: readonly DistrictRoadNode[], roads: readonly DistrictRoad[], lanes: readonly DistrictLane[],
  junctions: readonly DistrictJunction[], asphalt: readonly Box[], sidewalks: readonly Box[],
  crossings: readonly Box[], dense: boolean,
) {
  const byNode = new Map(nodes.map(node => [node.id, node]));
  const byLane = new Map(lanes.map(lane => [lane.id, lane]));
  const byRoad = new Map(roads.map(road => [road.id, road]));
  const vehicles = Object.values(CONFIG.VEHICLES);
  const maximumLength = Math.max(...vehicles.map(body => body.len));
  const maximumWidth = Math.max(...vehicles.map(body => body.wid + 0.30));
  const minimumRadius = Math.max(...vehicles.map(body => body.len * CONFIG.WHEELBASE_RATIO / Math.tan(body.steerMax)));
  const links = new Map(lanes.map(lane => [lane.id, [] as string[]]));
  let movements = 0;
  let poses = 0;
  assert.equal(byNode.size, nodes.length);
  assert.equal(byLane.size, lanes.length);
  assert.equal(byRoad.size, roads.length);
  for (const lane of lanes) {
    const start = byNode.get(lane.fromNodeId)!;
    const end = byNode.get(lane.toNodeId)!;
    const road = byRoad.get(lane.roadId)!;
    const direction = unit(subtract(end, start));
    samePoint(lane.fromTangent, direction);
    samePoint(lane.toTangent, direction);
    samePoint(unit(subtract(lane.to, lane.from)), direction);
    const right = direction.z * (lane.from.x - start.x) - direction.x * (lane.from.z - start.z);
    const expected = road.profileId === 'local-two-way-v1' ? 1.9 : 0;
    assert(Math.abs(right - expected) <= 1e-8, JSON.stringify({lane:lane.id,right,expected}));
    assert(lane.width >= maximumWidth + 0.5 - 1e-9);
    for (const u of [0, 0.05, 0.5, 0.95, 1]) {
      const polygon = vehicleBox(interpolate(lane.from, lane.to, u), direction, maximumLength, maximumWidth);
      assertContainsUnion(polygon, asphalt, {lane:lane.id,u});
      assert(sidewalks.every(box => clipArea(polygon, box) <= 1e-7), 'Straight lane touches reserved sidewalk');
      poses++;
    }
  }
  for (const junction of junctions) {
    const node = byNode.get(junction.nodeId)!;
    assert(node && node.level === 0);
    assert.equal(junction.movements.length, junction.connectors.length);
    const available = new Set(junction.connectors.map(connector => connector.id));
    const incoming = lanes.filter(lane => lane.toNodeId === node.id);
    const outgoing = lanes.filter(lane => lane.fromNodeId === node.id);
    assert.equal(available.size, incoming.flatMap(
      from => outgoing.filter(to => from.roadId !== to.roadId),
    ).length);
    const isThrough = new Set<string>();
    for (const movement of junction.movements) {
      ++movements;
      assert(available.delete(movement.id));
      const from = byLane.get(movement.fromLaneId)!;
      const to = byLane.get(movement.toLaneId)!;
      assert.equal(from.toNodeId, to.fromNodeId);
      assert.equal(from.toNodeId, junction.nodeId);
      assert.notEqual(from.roadId, to.roadId);
      links.get(from.id)!.push(to.id);
      const inDirection = from.toTangent;
      const outDirection = to.fromTangent;
      const cross = inDirection.x * outDirection.z - inDirection.z * outDirection.x;
      assert.equal(movement.movement, cross > 0 ? 'left' : cross < 0 ? 'right' : 'through');
      assert.equal(movement.path.length, cross === 0 ? 1 : 3);
      assert.equal(movement.sweptBounds.length, movement.path.length);
      if (cross === 0) isThrough.add(from.id);
      samePoint(movement.path[0].from, from.to);
      samePoint(movement.path.at(-1)!.to, to.from);
      let previousEnd = from.to;
      let previousTangent = inDirection;
      for (const [pieceIndex, piece] of movement.path.entries()) {
        const swept = movement.sweptBounds[pieceIndex];
        samePoint(previousEnd, piece.from);
        const radial = piece.kind === 'arc' ? subtract(piece.from, piece.center) : null;
        if (piece.kind === 'arc') {
          assert(radial !== null);
          assert(movement.turnBounds);
          assert(Math.abs(Math.hypot(radial.x, radial.z) - piece.radius) < 1e-8);
          assert(piece.radius >= minimumRadius);
          assert.strictEqual(piece.sweepRadians, cross * Math.PI / 2);
        }
        const steps = dense ? 256 : 16;
        for (let k = 0; k <= steps; ++k) {
          const u = k / steps;
          let position;
          let tangent;
          if (piece.kind === 'arc') {
            assert(radial !== null);
            const spin = u * piece.sweepRadians;
            const rx = Math.cos(spin) * radial.x - Math.sin(spin) * radial.z;
            const rz = Math.sin(spin) * radial.x + Math.cos(spin) * radial.z;
            position = {x: piece.center.x + rx, z: piece.center.z + rz};
            tangent = unit({x:-cross * rz,z:cross * rx});
          } else {
            position = interpolate(piece.from, piece.to, u);
            tangent = unit(subtract(piece.to, piece.from));
          }
          if (k === 0) samePoint(tangent, previousTangent);
          if (k === steps) {
            samePoint(position, piece.to);
            previousTangent = tangent;
          }
          const polygon = vehicleBox(position, tangent, maximumLength, maximumWidth);
          assertContainsUnion(polygon, asphalt, {movement: movement.id, u});
          assert(sidewalks.every(box => clipArea(polygon, box) <= 1e-7), 'Movement overlaps a sidewalk');
          assert(crossings.every(box => clipArea(polygon, box) <= 1e-7), 'Movement overlaps a protected crossing');
          assert(polygon.every(point => contains({
            minX:swept.minX - 1e-8, minZ:swept.minZ - 1e-8,
            maxX:swept.maxX + 1e-8, maxZ:swept.maxZ + 1e-8,
          },point)), 'Vehicle pose exceeds advertised movement sweep');
          if (piece.kind === 'arc') assert(polygon.every(point => contains(movement.turnBounds!,point)));
          poses++;
        }
        previousEnd = piece.to;
      }
      samePoint(previousTangent, outDirection);
    }
    assert.deepEqual(new Set(junction.priorityLaneIds), isThrough);
  }
  assert(asphalt.every((a, i) => asphalt.slice(i + 1).every(b => !strictOverlap(a,b))), 'Duplicate paved support');
  const counts = lanes.map(({id}) => graphReachable(id, links).size);
  return { movements, poses, lanes: lanes.length, minimumReach: Math.min(...counts), maximumReach: Math.max(...counts) };
}
