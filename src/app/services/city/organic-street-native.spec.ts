import * as THREE from 'three';
import { parseStreetUse, STREET_TIERS, STREET_ZONES, streetUse } from '../../models/organic-street-landuse';
import { houseLook } from './house-body';
import { inspectOrganicArchitecture, materializeOrganicDistrictNative, measureOrganicDistrictNative, organicNativeCacheSize } from './organic-district-native';
import { CITY_STYLES } from './styles/catalog';

const SEEDS = [0, 5, 11];

describe('street native recipes', () => {
  it('builds supported tiers with stable recipe ids and rejects murals outside commercial zones', () => {
    for (let slot = 0; slot < CITY_STYLES.length; slot++) {
      for (const zone of STREET_ZONES) {
        for (const tier of STREET_TIERS) {
          for (const seed of SEEDS) {
            const use = streetUse(slot, zone, tier);
            const asset = measureOrganicDistrictNative(use, seed);
            const context = `${use}#${seed}`;
            if ((tier === 'muralLeft' || tier === 'muralRight') && zone !== 'commercial' && zone !== 'downtown') {
              expect(asset).withContext(context).toBeNull();
              continue;
            }
            expect(asset).withContext(context).not.toBeNull();
            if (!asset) continue;
            expect(asset.recipeId).withContext(context).toMatch(new RegExp(`^native-street-v1/${slot}/${zone}/`));
            expect(measureOrganicDistrictNative(use, seed)!.recipeId).withContext(context).toBe(asset.recipeId);
            expect(materializeOrganicDistrictNative(use, seed)!.recipeId).withContext(context).toBe(asset.recipeId);
            expect(Number.isFinite(asset.bounds.maxZ - asset.bounds.minZ)).withContext(context).toBeTrue();
          }
        }
      }
    }
  });

  it('builds narrow attached rows for house and shop zones', () => {
    for (let slot = 0; slot < CITY_STYLES.length; slot++) {
      for (const zone of ['residential', 'suburb', 'commercial'] as const) {
        for (const seed of SEEDS) {
          const use = streetUse(slot, zone, 'narrow');
          const asset = measureOrganicDistrictNative(use, seed)!;
          const context = `${use}#${seed}`;
          expect(asset.recipeId).withContext(context).toContain('/row-');
          expect(asset.recipeId).withContext(context).not.toMatch(/row-(hip|mansard|cross|gableV)\//);
          const width = asset.bounds.maxX - asset.bounds.minX, depth = asset.bounds.maxZ - asset.bounds.minZ;
          expect(width).withContext(context).toBeGreaterThanOrEqual(6.1);
          expect(width).withContext(context).toBeLessThanOrEqual(8.6);
          expect(depth).withContext(context).toBeGreaterThan(width);
          const { parts } = materializeOrganicDistrictNative(use, seed)!;
          const sideWindows = parts.some(({ key, matrix }) => (key === 'windowGlow' || key === 'shopCurtain')
            && Math.abs(new THREE.Vector3(0, 0, 1).transformDirection(matrix).x) > 0.99);
          expect(sideWindows).withContext(context).toBeFalse();
        }
      }
    }
  });

  it('builds detached houses with yards on house zones and falls through elsewhere', () => {
    for (let slot = 0; slot < CITY_STYLES.length; slot++) {
      for (const zone of STREET_ZONES) {
        for (const seed of SEEDS) {
          const use = streetUse(slot, zone, 'yard');
          const asset = measureOrganicDistrictNative(use, seed);
          const context = `${use}#${seed}`;
          expect(asset).withContext(context).not.toBeNull();
          if (!asset || (zone !== 'residential' && zone !== 'suburb')) continue;
          expect(asset.recipeId).withContext(context).toContain('/yard-');
          const width = asset.bounds.maxX - asset.bounds.minX, depth = asset.bounds.maxZ - asset.bounds.minZ;
          expect(width).withContext(context).toBeGreaterThanOrEqual(11.9);
          expect(width).withContext(context).toBeLessThanOrEqual(16.1);
          expect(depth).withContext(context).toBeGreaterThanOrEqual(27.9);
          expect(depth).withContext(context).toBeLessThanOrEqual(36.1);
          if (depth >= 32) {
            const replay = materializeOrganicDistrictNative(use, seed)!;
            expect(replay.frontage?.key).withContext(context).toBe('houseDoor');
            expect(asset.bounds.maxZ - replay.frontage!.point.z).withContext(context).toBeGreaterThan(12);
          }
          expect(asset.colliders.length).withContext(context).toBeGreaterThan(0);
        }
      }
    }
  });

  it('builds corner recipes for the four shop and house zones', () => {
    for (let slot = 0; slot < CITY_STYLES.length; slot++) {
      for (const zone of ['downtown', 'commercial', 'residential', 'suburb'] as const) {
        for (const seed of SEEDS) {
          const asset = measureOrganicDistrictNative(streetUse(slot, zone, 'corner'), seed)!;
          expect(asset.recipeId).withContext(`${zone}#${slot}#${seed}`).toContain('/corner-');
        }
      }
    }
  });

  it('keeps corner house bases off the paving plane', () => {
    for (const seed of [5, 9]) for (const turn of [60, 90, 120]) {
      const use = streetUse(0, 'residential', 'corner', turn);
      const house = materializeOrganicDistrictNative(use, seed)!;
      const flush = house.parts.filter(({ geo, matrix }) => {
        if (!geo.boundingBox) geo.computeBoundingBox();
        const top = geo.boundingBox!.clone().applyMatrix4(matrix).max.y;
        return Math.abs(top) < 1e-5;
      });
      expect(flush.map(part => part.key)).withContext(house.recipeId).toEqual([]);
    }
  });

  it('turns both types of corner house toward the second street and leaves their cut corners walkable', () => {
    for (const [seed, shape] of [[5, 'chamfer'], [9, 'round']] as const) for (const turn of [60, 90, 120]) {
      const wall = houseLook(seed, CITY_STYLES[0])[0];
      const use = streetUse(0, 'residential', 'corner', turn);
      const angle = turn * Math.PI / 180;
      const replay = materializeOrganicDistrictNative(use, seed)!;
      const streetNormal = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
      const { original } = inspectOrganicArchitecture(use, seed)!;
      expect(replay.parts.length).toBe(original.length);
      const walls = replay.parts.filter((_, i) => original[i].key === wall);
      expect(walls.some(part => new THREE.Vector3(0, 0, 1).transformDirection(part.matrix).distanceTo(streetNormal) < 1e-6)).toBeTrue();
      expect(replay.frontage?.key).toBe('houseDoor');
      expect(replay.recipeId).toContain(`/corner-house-${shape}-${turn}/`);
      if (shape === 'round') {
        const arcWall = walls.find(part => part.geo.getAttribute('normal').count === 16)!;
        const normals = arcWall.geo.getAttribute('normal');
        const arcAngles = [0, 4, 8, 12].map(i => Math.atan2(-normals.getX(i), normals.getZ(i)));
        expect(arcAngles.every((a, i) => a > (arcAngles[i - 1] ?? 0) && a < angle)).toBeTrue();
      }
      if (turn !== 90) continue;
      const left = Math.min(...replay.colliders.map(box => box.minX)) + 0.1;
      const front = Math.max(...replay.colliders.map(box => box.maxZ)) - 0.1;
      expect(replay.colliders.some(box => box.minX <= left && box.maxX >= left && box.minZ <= front && box.maxZ >= front)).toBeFalse();
    }
  });

  it('puts the corner restaurant door on the corner side of the lot', () => {
    for (const zone of ['downtown', 'commercial'] as const) {
      for (const seed of SEEDS) {
        const use = streetUse(1, zone, 'corner');
        const doorOf = (yaw: number): THREE.Vector3 => {
          const door = materializeOrganicDistrictNative(use, seed, { x: 0, y: 0, z: 0, yaw })!.parts.find(part => part.key === 'houseDoor')!;
          return new THREE.Vector3().setFromMatrixPosition(door.matrix);
        };
        const local = doorOf(0);
        expect(local.x).withContext(`${zone}#${seed}`).toBeLessThan(0);
        expect(local.z).withContext(`${zone}#${seed}`).toBeGreaterThan(0);
        // Lot frame of a run along +x with the block on +z: yaw atan2(-n.x, -n.z) = PI, so local -x is +t.
        const world = doorOf(Math.PI);
        expect(world.x).withContext(`${zone}#${seed}`).toBeGreaterThan(0);
        expect(world.z).withContext(`${zone}#${seed}`).toBeLessThan(0);
      }
    }
  });

  it('shares one cache entry between slots that wrap to the same style', () => {
    measureOrganicDistrictNative(streetUse(3, 'downtown', 'full'), 4);
    const size = organicNativeCacheSize();
    expect(measureOrganicDistrictNative(streetUse(3 + CITY_STYLES.length * 5, 'downtown', 'full'), 4)!.recipeId).toBe(measureOrganicDistrictNative(streetUse(3, 'downtown', 'full'), 4)!.recipeId);
    expect(organicNativeCacheSize()).toBe(size);
  });

  it('wraps style slots and rejects unknown street uses', () => {
    const wrapped = measureOrganicDistrictNative(streetUse(CITY_STYLES.length + 3, 'downtown', 'full'), 2)!;
    expect(wrapped.recipeId.startsWith('native-street-v1/3/downtown/')).toBeTrue();
    expect(measureOrganicDistrictNative('street/1/moon/full' as never, 2)).toBeNull();
    expect(parseStreetUse('street/1/moon/full')).toBeNull();
    expect(parseStreetUse(streetUse(7, 'suburb', 'smallLow'))?.tier).toBe('smallLow');
    expect(parseStreetUse(streetUse(7, 'suburb', 'low'))).toEqual({ slot: 7, zone: 'suburb', tier: 'low' });
  });
});
