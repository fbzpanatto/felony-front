import { CONFIG } from './constants';
import { cross, DISTRICT_ELBOW_RADIUS, dot, framePoint, type DistrictPoint } from './organic-district-geometry';
import { planOrganicDistrictParcels } from './organic-district-parcels';
import { DISTRICT_VEHICLE_ENVELOPES } from './organic-district-roads';
import { buildOrganicDistrictPhysicalSurface, sampleOrganicDistrictSurface } from './organic-district-surfaces';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from './organic-district';
import { districtPolygonArea, organicJunctionLayout, organicPolygonContains } from './organic-junction-layout';
import { measureOrganicDistrictNative } from '../services/city/organic-district-native';
import { organicDistrictPaint } from '../services/city/organic-district-surfaces';

const AXES = [{ x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 }];
const CONTROLS = { minX: -26, maxX: 26, minZ: -26, maxZ: 26 };
const enclosure = (indices: readonly number[]) => organicJunctionLayout({ x: 0, z: 0 }, CONTROLS,
  indices.map(i => ({ outward: AXES[i], halfWidth: i === 1 ? 2 : 3.8, sidewalkWidth: 2.2 })), []);
const SIGNED = { ...DEFAULT_ORGANIC_DISTRICT_RECIPE, seed: '0123456789abcdef0123456789abcdef', region: { i: -2, j: 1 } };
const REVERSED = { ...DEFAULT_ORGANIC_DISTRICT_RECIPE, seed: '00000000000000000000000000000001' };
const fixture = (recipe = DEFAULT_ORGANIC_DISTRICT_RECIPE) => {
  const district = planOrganicDistrict(recipe);
  if (district.status !== 'planned') throw new Error('Road fixture did not fit');
  const parcels = planOrganicDistrictParcels(district, measureOrganicDistrictNative);
  if (parcels.status !== 'planned') throw new Error('Parcel fixture did not fit');
  return { district, parcels, physical: buildOrganicDistrictPhysicalSurface(district, parcels) };
};

describe('Organic physical junction surfaces', () => {
  it('keeps through, cross and curved terminal layouts proportional to their actual mouths', () => {
    const support = (indices: number[], x: number, z: number): boolean =>
      enclosure(indices).pavement.some(patch => organicPolygonContains(patch, { x, z }));
    const straight = enclosure([0, 2]);
    expect(straight.classify).toBe('straight');
    expect(straight.pavement.reduce((acc, patch) => acc + districtPolygonArea(patch), 0)).toBeCloseTo(52 * 7.6, 8);
    expect(support([0, 2], 0, 8)).toBeFalse();
    expect(enclosure([0, 1, 2, 3]).classify).toBe('four-way');
    expect(support([0, 1, 2, 3], 0.5, -24)).toBeTrue();
    expect(support([0, 1, 2, 3], 24, 24)).toBeFalse();
    const terminal = enclosure([0]);
    expect(terminal.classify).toBe('terminal');
    expect(support([0], -3, 0)).toBeTrue();
    expect(support([0], -3, 3)).toBeFalse();
    expect(support([0], -12, 0)).toBeFalse();
  });

  it('uses the same angular return rule on skew four-way centerlines', () => {
    const arms = [0.3, 1.5, 3.3, 5.0].map(angle => ({
      outward: { x: Math.cos(angle), z: Math.sin(angle) }, halfWidth: 2.8, sidewalkWidth: 1.8,
    }));
    const layout = organicJunctionLayout({ x: 0, z: 0 }, CONTROLS, arms, []);
    expect(layout.returnRadii.length).toBe(4);
    for (const { outward, halfWidth, sidewalkWidth } of arms) {
      const point = (lateral: number) => framePoint({ x: 0, z: 0 }, outward, 23, lateral);
      expect(layout.pavement.some(p => organicPolygonContains(p, point(halfWidth - 0.02)))).toBeTrue();
      expect(layout.pavement.some(p => organicPolygonContains(p, point(halfWidth + 0.02)))).toBeFalse();
      expect(layout.walk.some(p => organicPolygonContains(p, point(halfWidth + sidewalkWidth - 0.02)))).toBeTrue();
    }
  });

  it('keeps a parametric diagonal fillet invariant under rotations and reflections', () => {
    const origin = { x: 0, z: 0 }, apron = { minX: -52, maxX: 52, minZ: -52, maxZ: 52 };
    const angle = Math.PI / 3, radius = 17, halfWidth = 3.8, sidewalkWidth = 2.2;
    const a = { x: 1, z: 0 }, b = { x: Math.cos(angle), z: Math.sin(angle) };
    const arms = [a, b].map(outward => ({ outward, halfWidth, sidewalkWidth }));
    const fillet = organicJunctionLayout(origin, apron, arms, [], radius);
    const pivot = { x: radius / Math.tan(angle / 2), z: radius };
    for (const section of fillet.elbow!.slice(1, -1)) {
      expect(Math.hypot(section.point.x - pivot.x, section.point.z - pivot.z)).toBeCloseTo(radius, 10);
    }
    for (const mirror of [-1, 1]) {
      const angle = 0.43, c = Math.cos(angle), s = Math.sin(angle);
      const rotate = ({ x, z }: DistrictPoint) => ({ x: x * c - z * mirror * s, z: x * s + z * mirror * c });
      const offset = { x: -1187, z: 824 };
      const transform = (p: DistrictPoint) => {
        const q = rotate(p);
        return { x: q.x + offset.x, z: q.z + offset.z };
      };
      const rotated = organicJunctionLayout(offset,
        { minX: offset.x - 52, maxX: offset.x + 52, minZ: offset.z - 52, maxZ: offset.z + 52 },
        arms.map(arm => ({ ...arm, outward: rotate(arm.outward) })), [], radius);
      let mismatch = 0;
      for (let x = 2.1; x < 37; x += 0.5) for (let z = -6.2; z < 33; z += 0.5) {
        const p = { x, z }, q = transform(p);
        for (const layer of ['pavement', 'walk'] as const) {
          if (fillet[layer].some(patch => organicPolygonContains(patch, p))
            !== rotated[layer].some(patch => organicPolygonContains(patch, q))) mismatch++;
        }
      }
      expect(mismatch).toBe(0);
    }
  });

  it('partitions nominal tangent circles into concentric road and sidewalk patches', () => {
    const { district, physical } = fixture();
    for (const { nodeId, classify, pavement, walk, elbow } of physical.layouts) {
      if (classify !== 'elbow') continue;
      for (const patch of [...pavement, ...walk]) {
        for (const [i, a] of patch.entries()) {
          const b = patch[(i + 1) % patch.length], c = patch[(i + 2) % patch.length];
          expect(cross({ x: b.x - a.x, z: b.z - a.z }, { x: c.x - b.x, z: c.z - b.z }))
            .toBeGreaterThanOrEqual(-1e-8);
        }
      }
      const sections = elbow!;
      const first = sections[1], last = sections.at(-2)!;
      const subtract = (a: DistrictPoint, b: DistrictPoint) => ({ x: a.x - b.x, z: a.z - b.z });
      expect(dot(subtract(sections[0].point, first.point), first.outward)).toBeCloseTo(0, 10);
      expect(dot(subtract(sections.at(-1)!.point, last.point), last.outward)).toBeCloseTo(0, 10);
      const pivot = { x: first.point.x - DISTRICT_ELBOW_RADIUS * first.outward.x,
        z: first.point.z - DISTRICT_ELBOW_RADIUS * first.outward.z };
      const radii = (parts: typeof pavement, skip: number) =>
        parts.slice(skip, -1).flatMap(part => part.map(p => Math.hypot(p.x - pivot.x, p.z - pivot.z)));
      expect(radii(pavement, 1).every(r => [10.5, 19.5].some(n => Math.abs(n - r) < 1e-8))).toBeTrue();
      const strips = walk.length / 2;
      expect([...radii(walk.slice(0, strips), 1), ...radii(walk.slice(strips), 1)]
        .every(r => [8.3, 10.5, 19.5, 21.7].some(n => Math.abs(n - r) < 1e-8))).toBeTrue();
      const node = district.nodes.find(node => node.id === nodeId)!;
      for (const road of district.roads.filter(road => road.start.id === nodeId || road.end.id === nodeId)) {
        const sign = road.start.id === nodeId ? 1 : -1;
        const heading = { x: sign * road.tangent.x, z: sign * road.tangent.z };
        const partAt = (station: number, side: number) => {
          const { x, z } = framePoint(node, heading, station, side);
          return sampleOrganicDistrictSurface(physical, x, z)?.kind;
        };
        for (const station of [25, 25.95, 26.05]) for (const side of [-1, 1]) {
          expect(partAt(station, side * (road.halfWidth + 0.005))).toBe('sidewalk');
          expect(partAt(station, side * (road.halfWidth + road.sidewalk.width + 0.005))).toBe('base');
        }
      }
    }
  });

  it('renders elbows and T nodes on a small part of their apron and closes the absent T arm', () => {
    const { district, parcels, physical } = fixture();
    expect(Object.isFrozen(physical.descriptor)).toBeTrue();
    expect(physical.descriptor).toEqual({
      mode: 'organic', version: 'organic-district-physical-v5',
      id: JSON.stringify(['organic-district-physical-v5', district.descriptor.id, parcels.descriptor.id]),
      districtId: district.descriptor.id, parcelId: parcels.descriptor.id,
    });
    expect(physical.layouts.map(layout => layout.classify).sort()).toEqual(['elbow', 'elbow', 'elbow', 'elbow', 'tee', 'tee']);
    for (const layout of physical.layouts) {
      const area = layout.pavement.reduce((sum, patch) => sum + districtPolygonArea(patch), 0);
      expect(area).toBeLessThan(0.4 * (layout.apron.maxX - layout.apron.minX) * (layout.apron.maxZ - layout.apron.minZ));
      if (layout.classify !== 'tee') continue;
      const node = district.nodes.find(item => item.id === layout.nodeId)!;
      const arms = district.roads.flatMap(road => road.start.id === node.id ? [road.tangent]
        : road.end.id === node.id ? [{ x: -road.tangent.x, z: -road.tangent.z }] : []);
      const absent = AXES.find(axis => !arms.some(arm => arm.x === axis.x && arm.z === axis.z))!;
      const look = (along: number, side: number) => {
        const p = framePoint(node, absent, along, side);
        return sampleOrganicDistrictSurface(physical, p.x, p.z);
      };
      for (const side of [-10, -5, 0, 5, 10]) {
        expect(look(12, side)?.isRoad).toBeFalse();
        expect(look(4.8, side)).toEqual({ y: CONFIG.SIDEWALK_H, isRoad: false, kind: 'sidewalk' });
      }
    }
    const other = fixture(SIGNED).district;
    expect(() => buildOrganicDistrictPhysicalSurface(other, parcels)).toThrowError(/matching planned/);
  });

  it('supports sidewalk links, sedan elbow poses and full T witnesses for both link directions', () => {
    const fullLength = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => body.halfLength));
    const fullWidth = Math.max(...DISTRICT_VEHICLE_ENVELOPES.map(body => body.halfWidth));
    const sedan = DISTRICT_VEHICLE_ENVELOPES.find(body => body.type === 'sedan')!;
    const fixtures = [fixture(), fixture(SIGNED), fixture(REVERSED)];
    expect(new Set(fixtures.map(({ district }) => district.descriptor.linkDirection))).toEqual(new Set([-1, 1]));
    for (const { district, physical } of fixtures) {
      let badRoad = 0, badWalk = 0;
      const roadAt = (x: number, z: number): void => {
        const surface = sampleOrganicDistrictSurface(physical, x, z);
        if (!surface?.isRoad || surface.y !== 0) badRoad++;
      };
      const elbows = new Set(physical.layouts.flatMap(layout => layout.elbow ? [layout.nodeId] : []));
      for (const junction of district.junctions) for (const movement of junction.movements) for (const part of movement.path) {
        const isElbow = elbows.has(junction.nodeId);
        const length = isElbow ? sedan.halfLength + 0.25 : fullLength;
        const width = isElbow ? sedan.halfWidth + 0.25 : fullWidth;
        for (let index = 0; index <= 48; index++) {
          const t = index / 48;
          let p = { x: part.from.x + (part.to.x - part.from.x) * t, z: part.from.z + (part.to.z - part.from.z) * t };
          let heading = Math.atan2(part.to.z - part.from.z, part.to.x - part.from.x);
          if (part.kind === 'arc') {
            const angle = Math.atan2(part.from.z - part.center.z, part.from.x - part.center.x) + t * part.sweepRadians;
            p = { x: part.center.x + part.radius * Math.cos(angle), z: part.center.z + part.radius * Math.sin(angle) };
            heading = angle + Math.sign(part.sweepRadians) * Math.PI / 2;
          }
          for (const u of [-length, -length / 2, 0, length / 2, length]) for (const v of [-width, 0, width]) {
            const q = framePoint(p, { x: Math.cos(heading), z: Math.sin(heading) }, u, v);
            roadAt(q.x, q.z);
          }
        }
      }
      const exterior = district.walkLinks.filter(link => !link.from.includes('/corner/') && !link.to.includes('/corner/'));
      expect(physical.walkLinks.slice(0, exterior.length)).toEqual(exterior);
      const reached = new Set([physical.walkNodes[0].id]);
      for (const id of reached) for (const { from, to } of physical.walkLinks) {
        if (from === id) reached.add(to);
        if (to === id) reached.add(from);
      }
      expect(reached.size).toBe(physical.walkNodes.length);
      for (const { points } of physical.walkLinks) for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        for (let index = 0; index <= 12; index++) {
          const t = index / 12;
          const support = sampleOrganicDistrictSurface(physical, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
          if (!support || Math.abs(support.y - a.y - (b.y - a.y) * t) > 1e-7) badWalk++;
        }
      }
      expect(badRoad).toBe(0);
      expect(badWalk).toBe(0);
    }
  });

  it('keeps the T back edge straight and its curb returns tangent with a constant sidewalk offset', () => {
    for (const { district, physical } of [fixture(), fixture(SIGNED), fixture(REVERSED)]) {
      const isRoad = ({ x, z }: { x: number; z: number }) => sampleOrganicDistrictSurface(physical, x, z)?.isRoad === true;
      const aprons = physical.layouts.filter(layout => layout.classify === 'tee');
      for (const layout of aprons) {
        const node = district.nodes.find(item => item.id === layout.nodeId)!;
        const arms = district.roads.flatMap(road => road.start.id === node.id ? [{ road, heading: road.tangent }]
          : road.end.id === node.id ? [{ road, heading: { x: -road.tangent.x, z: -road.tangent.z } }] : []);
        const main = arms.find(a => arms.some(b => dot(a.heading, b.heading) === -1))!;
        const stem = arms.find(a => dot(a.heading, main.heading) === 0)!;
        const reach = district.descriptor.recipe.junctionHalfWidth;
        for (const { road, heading } of arms) for (const side of [-1, 1]) {
          for (const station of [reach - 0.2, reach + 0.2]) {
            expect(isRoad(framePoint(node, heading, station, side * (road.halfWidth - 0.02)))).toBeTrue();
            expect(isRoad(framePoint(node, heading, station, side * (road.halfWidth + 0.02)))).toBeFalse();
          }
        }
        const closed = { x: -stem.heading.x, z: -stem.heading.z };
        const at = (u: number, v: number) => ({
          x: node.x + u * main.heading.x + v * closed.x, z: node.z + u * main.heading.z + v * closed.z,
        });
        for (let station = -reach; station <= reach; station += 0.25) {
          const half = main.road.halfWidth;
          expect(isRoad(at(station, half - 0.005))).toBeTrue();
          expect(isRoad(at(station, half + 0.005))).toBeFalse();
        }
        const ordered = [...arms].sort((a, b) => Math.atan2(a.heading.z, a.heading.x) - Math.atan2(b.heading.z, b.heading.x));
        const returns = ordered.flatMap((a, i) => {
          const b = ordered[(i + 1) % ordered.length];
          return dot(a.heading, b.heading) === 0 ? [{ a, b }] : [];
        });
        expect(layout.returnRadii.length).toBe(2);
        for (const [i, { a, b }] of returns.entries()) {
          const radius = layout.returnRadii[i], width = a.road.sidewalk.width;
          const point = (u: number, v: number) => ({ x: node.x + u * a.heading.x + v * b.heading.x,
            z: node.z + u * a.heading.z + v * b.heading.z });
          for (const step of [-0.02, 0.02]) {
            const station = b.road.halfWidth + radius + step;
            expect(isRoad(point(station, a.road.halfWidth - 0.005))).toBeTrue();
            expect(isRoad(point(station, a.road.halfWidth + 0.005))).toBeFalse();
          }
          const diag = (r: number) => point(b.road.halfWidth + radius - r / Math.SQRT2, a.road.halfWidth + radius - r / Math.SQRT2);
          const sidewalk = (p: { x: number; z: number }) => sampleOrganicDistrictSurface(physical, p.x, p.z)?.kind === 'sidewalk';
          expect(isRoad(diag(radius + 0.005))).toBeTrue();
          expect(sidewalk(diag(radius - 0.005))).toBeTrue();
          expect(sidewalk(diag(radius - width + 0.005))).toBeTrue();
          expect(sidewalk(diag(radius - width - 0.005))).toBeFalse();
        }
      }
      for (const { points } of organicDistrictPaint(district, physical, true)) {
        const center = points.reduce((sum, p) => ({ x: sum.x + p.x / points.length, z: sum.z + p.z / points.length }), { x: 0, z: 0 });
        // The shared curb edge itself is classified at the higher sidewalk elevation.
        const inset = points.map(p => ({ x: p.x + (center.x - p.x) * 1e-4, z: p.z + (center.z - p.z) * 1e-4 }));
        expect([center, ...inset].every(isRoad)).toBeTrue();
      }
    }
  });
});
