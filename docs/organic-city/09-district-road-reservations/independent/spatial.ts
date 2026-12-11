import assert from 'node:assert/strict';
import { CONFIG } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/constants';
import type {
  districtReservations, DistrictReservation,
} from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-reservations';
import type { DistrictRoad, DistrictRoadNode, DistrictLane, DistrictJunction } from '/home/fbzpanatto/Documents/Repositorios/game3d_v2/src/app/models/organic-district-roads';
import {
  type Box, type Point, samePoint, interpolate, subtract, unit, contains, graphReachable, positiveFiniteBox,
  intersect, boxArea, cellBox, strictOverlap,
} from './geometry';

type Parts = NonNullable<ReturnType<typeof districtReservations>>;

export function reviewSpatial(
  parts: Parts, roads: readonly DistrictRoad[], lanes: readonly DistrictLane[],
  junctions: readonly DistrictJunction[], nodes: readonly DistrictRoadNode[],
) {
  const areas = new Map(parts.reservations.map(part => [part.id, part]));
  const walkers = new Map(parts.walkNodes.map(node => [node.id, node]));
  const crossings = new Map(parts.crossings.map(part => [part.id, part]));
  const links = new Map(parts.walkNodes.map(node => [node.id, [] as string[]]));
  const roadSupport = parts.reservations.filter(part => part.kind === 'junction' || part.kind === 'road');
  const sidewalkSupport = parts.reservations.filter(part => part.kind === 'sidewalk');
  const protectedParts = parts.reservations.filter(part => ['sidewalk','crossing','ramp','stop-line'].includes(part.kind));
  assert(junctions.every(junction => junction.movements.every(movement => movement.sweptBounds
    .every(sweep => protectedParts.every(part => !strictOverlap(sweep,part.bounds))))));
  assert.equal(areas.size, parts.reservations.length);
  assert.equal(walkers.size, parts.walkNodes.length);
  assert.equal(crossings.size, parts.crossings.length);
  assert.equal(new Set(parts.walkLinks.map(link => link.id)).size, parts.walkLinks.length);
  assert.equal(parts.crossings.length, 2 * roads.length);
  const physical = [...roadSupport, ...sidewalkSupport];
  for (const [i, part] of physical.entries()) {
    assert(physical.slice(i+1).every(other => !strictOverlap(part.bounds,other.bounds)));
  }
  let pedPoints = 0;
  let sightSamples = 0;
  let outsideApproachSightSamples = 0;
  for (const link of parts.walkLinks) {
    const start = walkers.get(link.from)!;
    const end = walkers.get(link.to)!;
    samePoint(link.points[0], start);
    samePoint(link.points.at(-1)!, end);
    assert.equal(link.points[0].y,start.y);
    assert.equal(link.points.at(-1)!.y,end.y);
    links.get(start.id)!.push(end.id);
    links.get(end.id)!.push(start.id);
    const crossing = link.crossingId ? crossings.get(link.crossingId)! : null;
    const crossingBounds = crossing ? areas.get(crossing.id)!.bounds : null;
    if (crossing && crossingBounds) {
      assert.equal(link.points.length, 4);
      assert.equal(link.points[1].y, 0);
      assert.equal(link.points[2].y, 0);
      assert(start.y > 0 && end.y > 0);
      assert.equal(crossing.rampIds.length, 2);
      for (let i=0; i<2; i++) {
        const ramp = areas.get(crossing.rampIds[i])!;
        assert.equal(ramp.kind, 'ramp');
        assert(contains(ramp.bounds, link.points[i===0 ? 0 : 3]));
        assert(contains(ramp.bounds, link.points[i===0 ? 1 : 2]));
      }
    }
    for (const [i, point] of link.points.slice(1).entries()) {
      const previous = link.points[i];
      assert(point.x === previous.x || point.z === previous.z, 'Walk segment must be axial');
      for (let t=0; t<=128; t++) {
        const at = interpolate(previous, point, t/128);
        pedPoints++;
        if (crossingBounds && i === 1) assert(contains(crossingBounds, at), 'Crossing line outside its reservation');
        else {
          assert(sidewalkSupport.some(part => contains(part.bounds, at)), JSON.stringify({ link, at }));
          assert(!roadSupport.some(({bounds}) => at.x > bounds.minX && at.x < bounds.maxX && at.z > bounds.minZ && at.z < bounds.maxZ), 'Walk path enters unmarked road support');
        }
      }
    }
  }
  assert([...walkers.keys()].every(id => graphReachable(id, links).size === walkers.size), 'Pedestrian graph disconnected');
  for (const crossing of parts.crossings) {
    const region = areas.get(crossing.id)!;
    const road = roads.find(road => road.id === crossing.roadId)!;
    const node = nodes.find(node => node.id === crossing.junctionId)!;
    const junction = junctions.find(junction => junction.nodeId === crossing.junctionId)!;
    assert.equal(region.kind, 'crossing');
    assert.equal(crossing.priority, 'pedestrian');
    const roadLanes = lanes.filter(lane => lane.roadId === road.id);
    assert.deepEqual(new Set(crossing.conflictLaneIds), new Set(roadLanes.map(lane => lane.id)));
    assert.strictEqual(parts.walkLinks.filter(link => link.crossingId === crossing.id).length, 1);
    assert(junction.movements.every(movement => movement.sweptBounds
      .every(swept => !strictOverlap(swept, region.bounds))));
    const incoming = roadLanes.filter(lane => lane.toNodeId === node.id);
    assert.deepEqual(new Set(crossing.stopLines.map(line => line.laneId)), new Set(incoming.map(lane => lane.id)));
    assert.deepEqual(new Set(crossing.sightAnchors.map(anchor => anchor.laneId)), new Set(roadLanes.map(lane => lane.id)));
    for (const anchor of crossing.sightAnchors) {
      const lane = roadLanes.find(candidate => candidate.id === anchor.laneId)!;
      const away = unit(subtract(node.id === road.start.id ? road.end : road.start,node));
      assert(roadSupport.some(part => part.sourceId===road.id && contains(part.bounds, anchor.bodyCenter)));
      const relative = subtract(anchor.bodyCenter, lane.from);
      assert(Math.abs(away.x * relative.z - away.z * relative.x) <= 1e-8, 'Sight anchor must be on incident lane');
      const far = (p: Point) => (anchor.bodyCenter.x-p.x)*away.x + (anchor.bodyCenter.z-p.z)*away.z;
      const halfBody = Math.max(...Object.values(CONFIG.VEHICLES).map(body => body.len))/2;
      assert(far({x:region.bounds.minX,z:region.bounds.minZ}) > halfBody);
      assert(far({x:region.bounds.maxX,z:region.bounds.maxZ}) > halfBody);
    }

    for (const line of crossing.stopLines) {
      const lane = incoming.find(lane => lane.id === line.laneId)!;
      const stop = areas.get(line.id)!;
      assert(stop.kind === 'stop-line' && contains(stop.bounds,line.center));
      assert(!strictOverlap(stop.bounds, region.bounds));
      const d = lane.toTangent;
      const relative = subtract(line.center, lane.to);
      assert(Math.abs(d.x*relative.z - d.z*relative.x) < 1e-8);
      const direction = unit(subtract(lane.to, lane.from));
      const before = (a: Point) => (a.x-line.center.x)*direction.x + (a.z-line.center.z)*direction.z > 0;
      assert(before({x:region.bounds.minX,z:region.bounds.minZ}));
      assert(before({x:region.bounds.maxX,z:region.bounds.maxZ}));
    }
  }

  for (const junction of junctions) {
    const approaches = parts.crossings.filter(crossing=>crossing.junctionId===junction.nodeId);
    const sight = parts.reservations.filter(part=>part.kind==='sight' && part.sourceId===junction.nodeId);
    assert.equal(sight.length, approaches.length * (approaches.length - 1) / 2);
    for (const [i, a] of approaches.entries()) for (const b of approaches.slice(i+1)) {
      for (const from of a.sightAnchors) for (const to of b.sightAnchors) {
        for (let t=0;t<=96;t++) {
          const at = interpolate(from.bodyCenter, to.bodyCenter, t/96);
          assert(sight.some(part=>contains(part.bounds,at)), 'Siting can obscure a chord between approaches');
          if (!physical.some(part=>contains(part.bounds,at))) outsideApproachSightSamples++;
          sightSamples++;
        }
      }
    }
  }
  assert(outsideApproachSightSamples > 0, 'Missing witness beyond already protected physical approaches');
  return {walkNodes: walkers.size, walkLinks: parts.walkLinks.length, pedestrianSamples: pedPoints, crossings:crossings.size,
    sightSamples, outsideApproachSightSamples};

}

interface Fragment { readonly reservationId: string; readonly bounds: Box; readonly owner: {i:number;j:number} }
export function reviewCell(
  coords: readonly {i:number;j:number}[], reservations: readonly DistrictReservation[],
  slice: (coord: {i:number;j:number}) => readonly Fragment[],
) {
  const unique = new Set(coords.map(({i,j}) => `${i}:${j}`));
  assert.equal(unique.size, coords.length);
  const bins = new Map(reservations.map(part => [part.id, [] as Fragment[]]));
  const forward = coords.map(coord => ({ coord, result: slice(coord) }));
  const reverse = [...coords].reverse().map(coord => ({ coord, result: slice(coord) })).reverse();
  assert.deepEqual(forward, reverse);
  const recordOf = new Map(reservations.map(part => [part.id, part]));
  let fragments = 0;
  for (const {coord, result} of forward) {
    const cell = cellBox(coord.i, coord.j);
    const expected = new Set(reservations.filter(part => strictOverlap(part.bounds,cell)).map(part=>part.id));
    assert.equal(expected.size, result.length);
    for (const fragment of result) {
      assert(expected.delete(fragment.reservationId));
      const record = recordOf.get(fragment.reservationId)!;
      assert.deepEqual(fragment.bounds, intersect(record.bounds,cell));
      assert.deepEqual(fragment.owner, record.owner);
      bins.get(fragment.reservationId)!.push(fragment);
      fragments++;
    }
  }
  for (const part of reservations) {
    positiveFiniteBox(part.bounds);
    const midpoint = {
      x: (part.bounds.maxX + part.bounds.minX)/2,
      z: (part.bounds.maxZ + part.bounds.minZ)/2,
    };
    assert(contains(cellBox(part.owner.i, part.owner.j), midpoint));
    assert(midpoint.x < cellBox(part.owner.i, part.owner.j).maxX);
    assert(midpoint.z < cellBox(part.owner.i, part.owner.j).maxZ);
    const fragments = bins.get(part.id)!;
    assert(Math.abs(fragments.reduce((sum,x) => sum + boxArea(x.bounds),0)-boxArea(part.bounds)) < 1e-7);
  }
  return { cells: coords.length, reservations: reservations.length, fragments };
}
