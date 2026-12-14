import * as THREE from 'three';
import { districtCellAt, districtCellBounds, intersects, type DistrictBounds } from '../../models/organic-district-geometry';
import { DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE, planOrganicDistrictParcels, type NativeParcelUse } from '../../models/organic-district-parcels';
import { buildOrganicDistrictPhysicalSurface, organicSurfaceContains, sampleOrganicDistrictSurface, sliceOrganicSurfaces } from '../../models/organic-district-surfaces';
import { DEFAULT_ORGANIC_DISTRICT_RECIPE, planOrganicDistrict } from '../../models/organic-district';
import { inspectOrganicArchitecture, materializeOrganicDistrictNative, measureOrganicDistrictNative, orientNativeColliders } from './organic-district-native';

const USES: readonly NativeParcelUse[] = ['home', 'workshop', 'bank', 'police', 'shop', 'court', 'bench', 'tree', 'lamp', 'residential', 'retail'];

function contains(bounds: DistrictBounds, x: number, z: number): boolean {
  const epsilon = 1e-8;
  return x >= bounds.minX - epsilon && x <= bounds.maxX + epsilon
    && z >= bounds.minZ - epsilon && z <= bounds.maxZ + epsilon;
}

describe('Organic district native recipes', () => {
  it('regenerates measured local assets and emits distinct seeded native geometry variants', () => {
    for (const use of USES) {
      const asset = measureOrganicDistrictNative(use, 123)!;
      const first = materializeOrganicDistrictNative(use, 123)!;
      const second = materializeOrganicDistrictNative(use, 123)!;
      expect(measureOrganicDistrictNative(use, 123)).toEqual(asset);
      expect(Object.isFrozen(asset.colliders)).toBeTrue();
      expect(first.parts.length).toBeGreaterThan(0);
      expect(first.recipeId).toBe(asset.recipeId);
      expect(first.bounds).toEqual(asset.bounds);
      expect(first.minY).toBeGreaterThan(-0.021);
      expect(first.maxY).toBeGreaterThan(0);
      expect(first.parts.map(part => [part.key, part.layer, part.matrix.elements]))
        .toEqual(second.parts.map(part => [part.key, part.layer, part.matrix.elements]));
    }
    expect(measureOrganicDistrictNative('tree', 1)).not.toEqual(measureOrganicDistrictNative('tree', 2));
  });

  it('covers transformed native vertices, colliders and seats in the same cardinal pose', () => {
    const vertex = new THREE.Vector3();
    for (const use of USES) for (let quarter = 0; quarter < 4; quarter++) {
      const pose = { x: -44.5, y: 0.2, z: 39.75, yaw: quarter * Math.PI / 2 };
      const replay = materializeOrganicDistrictNative(use, 321, pose)!;
      const actual = new THREE.Box3();
      for (const part of replay.parts) {
        const positions = part.geo.getAttribute('position');
        for (let index = 0; index < positions.count; index++) {
          actual.expandByPoint(vertex.fromBufferAttribute(positions, index).applyMatrix4(part.matrix));
        }
      }
      expect(contains(replay.bounds, actual.min.x, actual.min.z)).toBeTrue();
      expect(contains(replay.bounds, actual.max.x, actual.max.z)).toBeTrue();
      expect(actual.min.y).toBeCloseTo(replay.minY, 10);
      if (use === 'workshop') {
        // The reservation includes a pipe omitted from the finished roof.
        expect(actual.max.y).toBeCloseTo(pose.y + 6.415, 6);
        expect(actual.max.y).toBeLessThan(replay.maxY);
      } else {
        expect(actual.max.y).toBeCloseTo(replay.maxY, 10);
      }
      expect(replay.colliders.length).toBeGreaterThan(0);
      for (const collider of replay.colliders) {
        expect(contains(replay.bounds, collider.minX, collider.minZ)).toBeTrue();
        expect(contains(replay.bounds, collider.maxX, collider.maxZ)).toBeTrue();
      }
      for (const seat of replay.seats) {
        expect(contains(replay.bounds, seat.x, seat.z)).toBeTrue();
        expect(contains(replay.bounds, seat.approach.x, seat.approach.z)).toBeTrue();
        expect(replay.colliders.some(box => contains(box, seat.approach.x, seat.approach.z))).toBeFalse();
        expect(seat.approach.y).toBe(pose.y);
      }
    }
  });

  it('uses actual front-facing native features for exterior access and keeps native lighting and furniture', () => {
    const entries = { home: 'houseDoor', workshop: 'shopShutter', bank: 'houseDoor', police: 'houseDoor', shop: 'houseDoor', court: 'courtFence' } as const;
    for (const use of Object.keys(entries) as (keyof typeof entries)[]) {
      const replay = materializeOrganicDistrictNative(use, 14)!;
      const entry = replay.entry!;
      const feature = replay.frontage!;
      expect(feature.key).toBe(entries[use]);
      const { original } = inspectOrganicArchitecture(use, 14)!;
      const index = original.findIndex(part => part.key === feature.key);
      expect(index).withContext(use).toBeGreaterThanOrEqual(0);
      if (index < 0) continue;
      expect(replay.parts[index].key).withContext(use).toBe(use === 'workshop' ? 'centralBronze' : feature.key);
      expect(replay.parts[index].matrix.elements).withContext(use).toEqual(original[index].matrix.elements);
      expect(entry.x).toBe(feature.point.x);
      expect(entry.z).toBeGreaterThan(feature.point.z);
      expect(replay.colliders.some(box => contains(box, entry.x, entry.z))).toBeFalse();
    }
    const lamp = materializeOrganicDistrictNative('lamp', 14)!;
    expect(lamp.parts.map(part => part.key)).toContain('lampLens');
    expect(lamp.parts.filter(part => part.key === 'lightPool').length).toBe(2);
    const bench = materializeOrganicDistrictNative('bench', 14)!;
    expect(bench.seats.length).toBe(2);
    expect(bench.entry).toEqual(bench.seats[0].approach);
    expect(materializeOrganicDistrictNative('tree', 14)!.parts.some(part => part.key.startsWith('pilotLeaf'))).toBeTrue();
  });

  it('keeps every vertex, oriented solid corner and seat inside the bounds of a free yaw', () => {
    const vertex = new THREE.Vector3();
    for (const use of USES) for (const yaw of [0.3, Math.PI / 4, -2.1]) {
      const pose = { x: -44.5, y: 0.2, z: 39.75, yaw };
      const replay = materializeOrganicDistrictNative(use, 321, pose)!;
      for (const part of replay.parts) {
        const positions = part.geo.getAttribute('position');
        for (let index = 0; index < positions.count; index++) {
          vertex.fromBufferAttribute(positions, index).applyMatrix4(part.matrix);
          expect(contains(replay.bounds, vertex.x, vertex.z)).toBeTrue();
        }
      }
      expect(replay.oriented.length).toBe(replay.colliders.length);
      for (const solid of replay.oriented) {
        const cos = Math.cos(solid.yaw), sin = Math.sin(solid.yaw);
        for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const lx = sx * solid.hw, lz = sz * solid.hd;
          expect(contains(replay.bounds, solid.x + cos * lx + sin * lz, solid.z - sin * lx + cos * lz)).toBeTrue();
        }
      }
      for (const seat of replay.seats) {
        expect(contains(replay.bounds, seat.x, seat.z)).toBeTrue();
        expect(contains(replay.bounds, seat.approach.x, seat.approach.z)).toBeTrue();
      }
    }
  });

  it('keeps quarter-turn colliders equal to the box hull of the oriented solids', () => {
    for (const use of USES) for (let quarter = 0; quarter < 4; quarter++) {
      const pose = { x: 3, y: 0, z: -7, yaw: quarter * Math.PI / 2 };
      const replay = materializeOrganicDistrictNative(use, 55, pose)!;
      const hull = replay.oriented.map(({ x, z, hw, hd }) => {
        const swapped = quarter % 2 === 1;
        return { x, z, hw: swapped ? hd : hw, hd: swapped ? hw : hd };
      });
      replay.colliders.forEach((box, index) => {
        const { x, z, hw, hd } = hull[index];
        expect(box.minX).toBeCloseTo(x - hw, 9);
        expect(box.maxX).toBeCloseTo(x + hw, 9);
        expect(box.minZ).toBeCloseTo(z - hd, 9);
        expect(box.maxZ).toBeCloseTo(z + hd, 9);
      });
    }
    expect(orientNativeColliders([], { x: 0, y: 0, z: 0, yaw: 0 })).toEqual([]);
  });

  it('rejects invalid seeds and non-finite transforms', () => {
    expect(measureOrganicDistrictNative('home', NaN)).toBeNull();
    expect(materializeOrganicDistrictNative('home', 14, { x: 0, y: 0, z: 0, yaw: NaN })).toBeNull();
    expect(materializeOrganicDistrictNative('home', 14, { x: 0, y: 0, z: 0, yaw: 1e30 })).toBeNull();
  });

  it('selects native infill forms, dimensions and heights, with a measured front under glazing or shutters', () => {
    for (const use of ['residential', 'retail'] as const) {
      const identities = new Set<string>(), heights = new Set<number>(), widths = new Set<number>();
      for (let index = 0; index < 36; index++) {
        const seed = index * 154867711;
        const asset = measureOrganicDistrictNative(use, seed)!;
        const replay = materializeOrganicDistrictNative(use, seed)!;
        expect(replay.frontage?.point.x).toBe(asset.entry?.x);
        expect(replay.entry!.z).toBeGreaterThan(replay.frontage!.point.z);
        expect(replay.colliders.some(bounds => contains(bounds, replay.entry!.x, replay.entry!.z))).toBeFalse();
        expect(replay.parts.every(part => !!part.geo.index)).toBeTrue();
        identities.add(asset.recipeId);
        heights.add(asset.maxY);
        widths.add(asset.bounds.maxX - asset.bounds.minX);
      }
      expect(identities.size).toBe(use === 'retail' ? 3 : 1);
      expect(heights.size).toBeGreaterThan(1);
      expect(widths.size).toBeGreaterThan(1);
    }
  });

  it('keeps grass at grade while supporting measured native footprints and existing approaches', () => {
    const signed = { ...DEFAULT_ORGANIC_DISTRICT_RECIPE, seed: '0123456789abcdef0123456789abcdef', region: { i: -2, j: 1 } };
    for (const recipe of [DEFAULT_ORGANIC_DISTRICT_RECIPE, signed]) {
      const district = planOrganicDistrict(recipe);
      if (district.status !== 'planned') throw new Error('Road fixture did not fit');
      const plan = planOrganicDistrictParcels(district, measureOrganicDistrictNative, DENSE_ORGANIC_DISTRICT_PARCEL_RECIPE);
      if (plan.status !== 'planned') throw new Error('Parcel fixture did not fit');
      const physical = buildOrganicDistrictPhysicalSurface(district, plan);
      const area = ({ minX, maxX, minZ, maxZ }: DistrictBounds) => (maxX - minX) * (maxZ - minZ);
      expect(physical.surfaces.some(surface => surface.kind === 'parcel' && surface.finish === 'grass')).toBeFalse();
      for (const { use, support: { bounds, id, y }, placement, walk, roadId } of plan.parcels) {
        const patches = physical.surfaces.filter(surface => surface.id === id || surface.id === `${id}/entry`);
        const yard = use === 'home' || use === 'residential' || use === 'court' || use === 'tree';
        if (!yard) {
          expect(patches).toEqual([{ id, kind: 'parcel', bounds, finish: 'paving', y }]);
          continue;
        }
        const pose = placement.pose;
        const box = placement.visualBounds;
        const road = district.roads.find(candidate => candidate.id === roadId)!;
        const alongX = road.tangent.x !== 0;
        const axis = alongX ? 'z' : 'x';
        const outward = pose[axis] > road.start[axis] ? 1 : -1;
        const lotRear = alongX ? (outward > 0 ? bounds.maxZ : bounds.minZ) : (outward > 0 ? bounds.maxX : bounds.minX);
        const seam = alongX ? { x: (bounds.minX + bounds.maxX) / 2, z: lotRear } : { x: lotRear, z: (bounds.minZ + bounds.maxZ) / 2 };
        const inside = { ...seam, [axis]: seam[axis] - outward * 0.05 };
        const outside = { ...seam, [axis]: seam[axis] + outward * 0.05 };
        const cell = districtCellBounds(districtCellAt(inside));
        expect(sampleOrganicDistrictSurface(physical, inside.x, inside.z)).toEqual({ kind: 'base', y: 0, isRoad: false });
        const grass = sliceOrganicSurfaces(physical, cell).filter(surface => organicSurfaceContains(surface, inside.x, inside.z));
        expect(grass.map(surface => [surface.finish, surface.y])).toEqual([['grass', 0]]);
        if (sampleOrganicDistrictSurface(physical, outside.x, outside.z)?.y === 0) {
          expect(physical.boundaries.some(({ start, end }) => start[axis] === seam[axis] && end[axis] === seam[axis]
            && (alongX ? (seam.x - start.x) * (seam.x - end.x) < 0 : (seam.z - start.z) * (seam.z - end.z) < 0))).toBeFalse();
        }
        if (use === 'tree') {
          expect(patches).toEqual([]);
          expect(pose.y).toBe(0);
          expect(sampleOrganicDistrictSurface(physical, pose.x, pose.z)?.y).toBe(pose.y);
          continue;
        }
        expect(patches.reduce((sum, patch) => sum + area(patch.bounds), 0)).toBeLessThan(area(bounds));
        expect(patches.every((patch, index) => patch.finish === 'paving' && patch.y === pose.y
          && !patches.slice(index + 1).some(other => intersects(patch.bounds, other.bounds)))).toBeTrue();
        const pad = patches.find(patch => patch.id === id)!.bounds;
        expect(pad).toEqual({ minX: box.minX, minZ: box.minZ, maxX: box.maxX, maxZ: box.maxZ });
        expect(sampleOrganicDistrictSurface(physical, pose.x, pose.z)?.y).toBe(pose.y);
        const [street, entrance] = walk!.points;
        const edge = alongX ? (outward > 0 ? pad.minZ : pad.maxZ) : (outward > 0 ? pad.minX : pad.maxX);
        const apron = { ...entrance, [axis]: edge };
        for (const [a, b] of [[street, entrance], [entrance, apron]]) for (const t of [0, 0.25, 0.5, 0.75, 1]) {
          const sample = sampleOrganicDistrictSurface(physical, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
          expect(sample?.y).toBe(entrance.y);
        }
      }
    }
  });
});
