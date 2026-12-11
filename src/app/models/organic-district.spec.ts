import { CONFIG } from './constants';
import { DISTRICT_SIDES, districtCellAt, dot, intersects, type DistrictBounds, type DistrictPoint } from './organic-district-geometry';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE as BASE, planOrganicDistrict, sliceOrganicDistrict,
  type OrganicDistrictPlan, type OrganicDistrictRecipe } from './organic-district';
import type { DistrictMovement } from './organic-district-roads';
import { planRegion, regionAtPosition } from './regional-plan';

const SECOND_SEED = '12345678901234567890123456789012';

function generated(overrides: Partial<OrganicDistrictRecipe> = {}): OrganicDistrictPlan {
  const plan = planOrganicDistrict({ ...BASE, ...overrides });
  if (plan.status !== 'planned' && plan.status !== 'control') throw new Error(JSON.stringify(plan));
  return plan;
}

function frozen(value: unknown): boolean {
  if (value === null || typeof value !== 'object') return true;
  return Object.isFrozen(value) && Object.values(value).every(frozen);
}

function contains(bounds: DistrictBounds, { x, z }: DistrictPoint): boolean {
  const tolerance = 1e-8;
  return x >= bounds.minX - tolerance && x <= bounds.maxX + tolerance
    && z >= bounds.minZ - tolerance && z <= bounds.maxZ + tolerance;
}

function area(bounds: DistrictBounds): number { return (bounds.maxX - bounds.minX) * (bounds.maxZ - bounds.minZ); }

function tangentAt(part: DistrictMovement['path'][number], end: boolean): DistrictPoint {
  const point = end ? part.to : part.from;
  const sign = part.kind === 'arc' ? Math.sign(part.sweepRadians) : 0;
  const x = part.kind === 'arc' ? -sign * (point.z - part.center.z) : part.to.x - part.from.x;
  const z = part.kind === 'arc' ? sign * (point.x - part.center.x) : part.to.z - part.from.z;
  const length = Math.hypot(x, z);
  return { x: x / length, z: z / length };
}

describe('Organic district road and infrastructure model', () => {
  it('pins a dry regional intent and reproduces immutable results from two seeds and a changed structure', () => {
    const input = { ...BASE, region: { i: -0, j: 0 } };
    const first = generated(input);
    const second = generated({ seed: SECOND_SEED });
    const structural = generated({ width: 246, depth: 160 });
    expect(frozen(first)).toBeTrue();
    expect(Object.isFrozen(input.region)).toBeFalse();
    input.region.i = 10;
    expect(Object.is(first.descriptor.recipe.region.i, 0)).toBeTrue();
    expect(first).toEqual(generated());
    expect(second).toEqual(generated({ seed: SECOND_SEED }));
    expect(structural).toEqual(generated({ width: 246, depth: 160 }));
    expect(first.descriptor.id).not.toEqual(second.descriptor.id);
    expect(first.descriptor.center).not.toEqual(second.descriptor.center);
    expect(first.descriptor.id).not.toEqual(structural.descriptor.id);
    expect(first.roads[0].length).not.toEqual(structural.roads[0].length);
    for (const plan of [first, second, structural]) {
      const { seed } = plan.descriptor.recipe;
      const { coord } = plan.descriptor.region;
      const region = planRegion(seed, coord);
      expect(region.water).toBeNull();
      expect(region.districts.some(district => district.id === plan.descriptor.siteIntent.id)).toBeTrue();
      expect(plan.nodes.every(node => !region.nodes.some(regional => regional.id === node.id))).toBeTrue();
      for (const { bounds } of plan.reservations) {
        expect(regionAtPosition(bounds.minX, bounds.minZ)).toEqual(coord);
        expect(regionAtPosition(bounds.maxX, bounds.maxZ)).toEqual(coord);
      }
    }
  });

  it('confirms positive and negative directed-lane controls', () => {
    const ring = generated({ topology: 'two-way-ring' });
    expect(ring.status).toBe('control');
    expect(ring.laneReach).toEqual({ smallest: 4, largest: 4, total: 8 });
    const perimeter = planOrganicDistrict({ ...BASE, topology: 'one-way-perimeter' });
    expect(perimeter.status).toBe('no-fit');
    if (perimeter.status !== 'no-fit' || perimeter.reason !== 'lane-connectivity' || !('laneReach' in perimeter)) {
      throw new Error('Expected a lane topology rejection');
    }
    expect(perimeter.laneReach).toEqual({ smallest: 1, largest: 4, total: 7 });
    expect(perimeter.brokenLaneEnds.length).toBe(2);
    for (const plan of [generated(), generated({ seed: SECOND_SEED })]) {
      expect(plan.laneReach).toEqual({ smallest: 13, largest: 13, total: 13 });
      const oneWay = plan.roads.filter(road => road.profileId === 'local-one-way-v2');
      expect(oneWay.map(road => road.key)).toEqual(['ef']);
      expect(oneWay[0].halfWidth * 2).toBe(4.4);
      expect(plan.roads.filter(road => road.profileId === 'local-two-way-v3').map(road => road.halfWidth * 2))
        .toEqual(Array(6).fill(9));
      expect(plan.lanes.filter(lane => lane.roadId === oneWay[0].id).map(lane => lane.direction)).toEqual([oneWay[0].oneWayDirection]);
      expect(plan.junctions.filter(junction => junction.priorityLaneIds.length === 2).length).toBe(2);
    }
  });

  it('rejects unsupported recipes, bounded wet searches and inadequate rigid-body clearance', () => {
    const wetJ = [-2, -1, 0, 1, 2, 3, 4].find(j => planRegion(BASE.seed, { i: 0, j }).water !== null)!;
    const wet = { ...BASE, region: { i: 0, j: wetJ }, searchRadius: 0 };
    expect(planOrganicDistrict(wet)).toEqual({ status: 'no-fit', reason: 'dry-space' });
    expect(generated({ region: wet.region, searchRadius: 1 }).descriptor.region.coord).not.toEqual(wet.region);
    expect(planOrganicDistrict({ ...BASE, junctionHalfWidth: 20 })).toEqual({ status: 'no-fit', reason: 'turn-clearance' });
    expect(planOrganicDistrict({ ...BASE, width: 140 })).toEqual({ status: 'no-fit', reason: 'reservations' });
    expect(planOrganicDistrict({ ...BASE, depth: Infinity })).toEqual({ status: 'malformed' });
    expect(planOrganicDistrict({ ...BASE, region: { i: -129, j: 0 } })).toEqual({ status: 'malformed' });
    expect(planOrganicDistrict({ ...BASE, topology: 'unreviewed' })).toEqual({ status: 'unsupported' });
  });

  it('uses continuous lane approaches and bounds source vehicle overhang throughout each turn', () => {
    const plan = generated();
    expect(plan.vehicleFit.envelopes.map<string>(envelope => envelope.type)).toEqual(Object.keys(CONFIG.VEHICLES));
    expect(plan.vehicleFit.excluded).toContain('attached-trailer');
    expect(plan.vehicleFit.elbowVehicles).toEqual(['sedan']);
    const protections = plan.reservations.filter(part => part.kind === 'crossing' || part.kind === 'ramp'
      || part.kind === 'sidewalk' || part.kind === 'stop-line');
    const byId = new Map(plan.lanes.map(lane => [lane.id, lane]));
    for (const junction of plan.junctions) for (const movement of junction.movements) {
      const from = byId.get(movement.fromLaneId)!;
      const to = byId.get(movement.toLaneId)!;
      expect(from.toNodeId).toBe(junction.nodeId);
      expect(to.fromNodeId).toBe(junction.nodeId);
      expect(from.roadId).not.toBe(to.roadId);
      expect(movement.path[0].from).toEqual(from.to);
      expect(movement.path[movement.path.length - 1].to).toEqual(to.from);
      expect(movement.sweptBounds.length).toBe(movement.path.length);
      expect(movement.sweptBounds.some(bounds => protections.some(part => intersects(part.bounds, bounds)))).toBeFalse();
      if (movement.movement === 'through') {
        expect(movement.path.length).toBe(1);
        continue;
      }
      if (!movement.turnBounds) throw new Error('Turn lacks swept geometry');
      expect(dot(tangentAt(movement.path[0], false), from.toTangent)).toBeCloseTo(1, 10);
      expect(dot(tangentAt(movement.path.at(-1)!, true), to.fromTangent)).toBeCloseTo(1, 10);
      let allCornersSupported = true;
      for (const [index, part] of movement.path.entries()) {
        const previous = movement.path[index - 1];
        if (previous) {
          expect(previous.to).toEqual(part.from);
          expect(dot(tangentAt(previous, true), tangentAt(part, false))).toBeCloseTo(1, 10);
        }
        if (part.kind !== 'arc') continue;
        const startAngle = Math.atan2(part.from.z - part.center.z, part.from.x - part.center.x);
        const endAngle = startAngle + part.sweepRadians;
        expect(part.center.x + part.radius * Math.cos(endAngle)).toBeCloseTo(part.to.x, 8);
        expect(part.center.z + part.radius * Math.sin(endAngle)).toBeCloseTo(part.to.z, 8);
        const degree = plan.roads.filter(road => road.start.id === junction.nodeId || road.end.id === junction.nodeId).length;
        for (const body of plan.vehicleFit.envelopes) {
          if (degree !== 2 || plan.vehicleFit.elbowVehicles.some(type => type === body.type)) {
            expect(part.radius).toBeGreaterThanOrEqual(body.minimumRadius);
          }
          for (let step = 0; step <= 48; step++) {
            const theta = startAngle + part.sweepRadians * step / 48;
            const u = Math.cos(theta), v = Math.sin(theta);
            const sign = Math.sign(part.sweepRadians);
            for (const along of [-body.halfLength, body.halfLength]) for (const side of [-body.halfWidth, body.halfWidth]) {
              const point = { x: part.center.x + (part.radius + side) * u - along * sign * v,
                z: part.center.z + (part.radius + side) * v + along * sign * u };
              allCornersSupported &&= contains(movement.sweptBounds[index], point) && contains(movement.turnBounds, point)
                && (movement.path.length === 4 || contains(junction.apron, point));
            }
          }
        }
      }
      expect(allCornersSupported).toBeTrue();
    }
  });

  it('keeps the outside T turns inside the nominal edge for both directions of the link', () => {
    for (const plan of [generated(), generated({ seed: '0123456789abcdef0123456789abcdef', region: { i: -2, j: 1 } })]) {
      const outer = plan.junctions.flatMap(junction => junction.movements.filter(movement => movement.path.length === 4)
        .map(movement => ({ junction, movement })));
      expect(outer.length).toBe(2);
      for (const { junction, movement } of outer) {
        const node = plan.nodes.find(candidate => candidate.id === junction.nodeId)!;
        const arms = plan.roads.filter(road => road.start.id === node.id || road.end.id === node.id);
        expect(arms.length).toBe(3);
        const closed = DISTRICT_SIDES.find(side => !arms.some(road =>
          (road.start.id === node.id ? 1 : -1) * dot(side, road.tangent) === 1))!;
        const through = arms.find(road => dot(road.tangent, closed) === 0)!;
        const [, first, second] = movement.path;
        if (first.kind !== 'arc' || second.kind !== 'arc' || !movement.turnBounds) throw new Error('T needs a tangent biarc');
        expect(Math.sign(first.sweepRadians)).toBe(Math.sign(second.sweepRadians));
        expect(Math.abs(first.sweepRadians + second.sweepRadians)).toBeCloseTo(Math.PI / 2, 10);
        const sweep = movement.turnBounds;
        const outside = { x: (closed.x < 0 ? sweep.minX : sweep.maxX) - node.x,
          z: (closed.z < 0 ? sweep.minZ : sweep.maxZ) - node.z };
        expect(through.halfWidth - dot(closed, outside)).toBeCloseTo(0.01, 8);
      }
    }
  });

  it('keeps connected sidewalk support, ramps, stop bands and distinct role/access anchors', () => {
    const plan = generated();
    const { reservations, crossings } = plan;
    const sidewalks = reservations.filter(part => part.kind === 'sidewalk');
    const byId = new Map(reservations.map(part => [part.id, part]));
    expect(plan.walkReach).toEqual({ smallest: plan.walkNodes.length, largest: plan.walkNodes.length, total: plan.walkNodes.length });
    expect(crossings.length).toBe(plan.roads.length * 2);
    for (const path of plan.walkLinks) {
      if (path.crossingId === null) {
        expect(path.points.every(point => point.y === CONFIG.SIDEWALK_H)).toBeTrue();
        const [from, to] = path.points;
        for (let i = 0; i <= 20; i++) {
          const point = { x: from.x + (to.x - from.x) * i / 20, z: from.z + (to.z - from.z) * i / 20 };
          expect(sidewalks.some(sidewalk => contains(sidewalk.bounds, point))).toBeTrue();
        }
      } else {
        const crossing = crossings.find(candidate => candidate.id === path.crossingId)!;
        expect(crossing.priority).toBe('pedestrian');
        expect(path.points.map(point => point.y)).toEqual([CONFIG.SIDEWALK_H, 0, 0, CONFIG.SIDEWALK_H]);
        expect(path.points.slice(1, 3).every(point => contains(byId.get(crossing.id)!.bounds, point))).toBeTrue();
        expect(crossing.rampIds.every(id => byId.get(id)?.kind === 'ramp')).toBeTrue();
        for (const stop of crossing.stopLines) {
          expect(contains(byId.get(stop.id)!.bounds, stop.center)).toBeTrue();
          expect(crossing.conflictLaneIds).toContain(stop.laneId);
          expect(plan.lanes.find(lane => lane.id === stop.laneId)?.toNodeId).toBe(crossing.junctionId);
        }
      }
    }
    expect(plan.anchors.map(anchor => anchor.role).sort()).toEqual(['bank', 'home', 'police', 'recovery', 'workshop']);
    expect(new Set(plan.anchors.map(anchor => anchor.laneId)).size).toBe(plan.anchors.length);
    for (const anchor of plan.anchors) {
      const lane = plan.lanes.find(candidate => candidate.id === anchor.laneId)!;
      expect(plan.walkNodes.some(node => node.id === anchor.walkNodeId)).toBeTrue();
      expect(contains(reservations.find(part => part.sourceId === lane.roadId && part.kind === 'road')!.bounds, anchor.point)).toBeTrue();
      expect(crossings.filter(crossing => crossing.roadId === lane.roadId)
        .every(crossing => !contains(byId.get(crossing.id)!.bounds, anchor.point))).toBeTrue();
      expect(anchor.owner).toEqual(districtCellAt(anchor.point));
    }
  });

  it('reserves static sight chords between approach body centers outside the junction apron', () => {
    const plan = generated();
    const sight = plan.reservations.filter(part => part.kind === 'sight');
    for (const junction of plan.junctions) {
      const approaches = plan.crossings.filter(crossing => crossing.junctionId === junction.nodeId);
      const sightBounds = sight.filter(part => part.sourceId === junction.nodeId);
      let coversOutsideApron = false;
      for (const [index, first] of approaches.entries()) for (const second of approaches.slice(index + 1)) {
        for (const a of first.sightAnchors) for (const b of second.sightAnchors) {
          for (let i = 0; i <= 20; i++) {
            const point = { x: a.bodyCenter.x + (b.bodyCenter.x - a.bodyCenter.x) * i / 20,
              z: a.bodyCenter.z + (b.bodyCenter.z - a.bodyCenter.z) * i / 20 };
            expect(sightBounds.some(part => contains(part.bounds, point))).toBeTrue();
            coversOutsideApron ||= !contains(junction.apron, point);
          }
        }
      }
      expect(coversOutsideApron).toBeTrue();
    }
  });

  it('preserves positive-area support, seams and owners under reversed cell order at signed bounds', () => {
    for (const plan of [generated(), generated({ seed: SECOND_SEED, region: { i: -128, j: 128 }, width: 245 })]) {
      const slices = plan.cells.map(cell => sliceOrganicDistrict(plan, cell));
      expect([...plan.cells].reverse().map(cell => sliceOrganicDistrict(plan, cell)).reverse()).toEqual(slices);
      const typedOwners = [
        [slices.flatMap(slice => slice.ownedJunctionIds), plan.nodes],
        [slices.flatMap(slice => slice.ownedRoadIds), plan.roads],
        [slices.flatMap(slice => slice.ownedLaneIds), plan.lanes],
        [slices.flatMap(slice => slice.ownedWalkNodeIds), plan.walkNodes],
        [slices.flatMap(slice => slice.ownedWalkLinkIds), plan.walkLinks],
        [slices.flatMap(slice => slice.ownedAnchorIds), plan.anchors],
      ] as const;
      for (const [owners, records] of typedOwners) {
        expect(owners.sort()).toEqual(records.map(record => record.id).sort());
      }
      for (const part of plan.reservations) {
        const fragments = slices.flatMap(slice => slice.fragments.filter(fragment => fragment.reservationId === part.id));
        expect(fragments.filter(fragment => fragment.owned).length).toBe(1);
        expect(fragments.every(fragment => area(fragment.bounds) > 0)).toBeTrue();
        expect(fragments.reduce((sum, fragment) => sum + area(fragment.bounds), 0)).toBeCloseTo(area(part.bounds), 7);
        for (const a of fragments) for (const b of fragments) {
          if (a.bounds.maxX === b.bounds.minX && Math.max(a.bounds.minZ, b.bounds.minZ) < Math.min(a.bounds.maxZ, b.bounds.maxZ)) {
            expect(a.bounds.minZ).toBe(b.bounds.minZ);
            expect(a.bounds.maxZ).toBe(b.bounds.maxZ);
          }
          if (a.bounds.maxZ === b.bounds.minZ && Math.max(a.bounds.minX, b.bounds.minX) < Math.min(a.bounds.maxX, b.bounds.maxX)) {
            expect(a.bounds.minX).toBe(b.bounds.minX);
            expect(a.bounds.maxX).toBe(b.bounds.maxX);
          }
        }
      }
      expect(sliceOrganicDistrict(plan, { i: -99999, j: 99999 }).fragments).toEqual([]);
      expect(() => sliceOrganicDistrict(plan, { i: Number.MAX_SAFE_INTEGER, j: 0 })).toThrowError(RangeError);
    }
  });
});
