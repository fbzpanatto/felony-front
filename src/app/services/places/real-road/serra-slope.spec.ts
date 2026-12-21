import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { RAIL_OFFSET, type RealRoad } from './real-road';
import { slopePatches, type SlopeSite } from './serra-clumps';
import { mountSlopeGrass } from './serra-slope';
import { inDryBank } from './serra-dry-grass';

describe('SP-123 slope grass', () => {
  function slope(): SlopeSite {
    const sample = (x: number, z: number): ReturnType<RealRoad['sample']> => ({
      offset: x, radius: 4, grade: 0, height: 0, cut: 0, along: z, gate: 0,
      structure: z >= 24 ? 'bridge' : 'road',
    });
    return {
      rect: { ix: 0, iz: 0, sizeX: 32, sizeZ: 32 },
      floor: (x,z) => .38*x + .04*z,
      allowed: (x,z) => x < 24 && z < 19,
      road: { sample },
    };
  }

  function plant(site: SlopeSite) {
    const steps = slopePatches(site);
    let result = steps.next();
    while (!result.done) result = steps.next();
    return result.value;
  }

  it('keeps roots deterministic, on the ground and outside protected surfaces', () => {
    const site = slope();
    const patches = plant(site);
    expect(patches.length).toBeGreaterThan(0);
    expect(patches).toEqual(plant(site));
    for (const { roots } of patches) for (let i = 0; i < roots.length; i += 8) {
      const x = roots[i], y = roots[i+1], z = roots[i+2];
      expect(x).toBeGreaterThan(4 + RAIL_OFFSET);
      expect(x).toBeLessThan(24);
      expect(z).toBeLessThan(19);
      expect(y).toBeCloseTo(site.floor(x,z), 4);
    }
    expect(plant({ ...site, floor: () => 0 })).toEqual([]);
    expect(plant({ ...site, allowed: () => false })).toEqual([]);
  });

  it('uses existing roots and aligns the wider groups with the hillside', () => {
    const site = slope();
    const patches = plant(site);
    expect(patches.some(p => p.crowns.length > 0)).toBeTrue();
    for (const { roots, crowns } of patches) {
      for (let i = 0; i < crowns.length; i += 10) {
        const x = crowns[i], z = crowns[i+2];
        expect(roots.some((rx,j) => j % 8 === 0 && rx === x && roots[j+2] === z)).toBeTrue();
        expect(crowns[i+1]).toBeCloseTo(site.floor(x,z),4);
        expect(crowns[i+8]).toBeCloseTo(.38);
        expect(crowns[i+9]).toBeCloseTo(.04);
        expect(Math.abs(.38 * crowns[i+4] + .04 * crowns[i+5])).toBeLessThan(.07);
      }
    }
  });

  it('retains the hillside beyond the close blades and clears both batches outside anime', () => {
    const scene = new T.Scene(), root = new T.Group(), camera = new T.PerspectiveCamera(65, 1, .1, 500);
    const view = new ChunkViewCull();
    scene.add(root);
    root.userData[STATIC_SHADOW] = true;
    root.position.set(120, 0, 90);
    camera.position.set(134, 8, 121);
    Array.from(mountSlopeGrass(root, slope()));
    const name = 'SP-123 · Capim de encosta';
    view.hide(scene, camera, undefined, false, false);
    expect(scene.getObjectByName(name)).toBeUndefined();
    view.show();
    view.hide(scene, camera, undefined, false, true);
    const clump = scene.getObjectByName(name) as T.Mesh<T.InstancedBufferGeometry>;
    const hill = scene.getObjectByName('SP-123 · Capim em camadas') as T.Mesh<T.InstancedBufferGeometry>;
    expect(hill.visible).toBeTrue();
    expect(hill.castShadow).toBeFalse();
    expect(clump.visible).toBeTrue();
    expect(clump.castShadow).toBeFalse();
    expect(clump.geometry.instanceCount).toBeGreaterThan(0);
    expect(clump.geometry.instanceCount).toBeLessThanOrEqual(clump.geometry.getAttribute('rootSize').count);
    expect(clump.geometry.getAttribute('rootSize').getX(0)).toBeGreaterThan(120);
    const roots = clump.geometry.getAttribute('rootSize');
    const soil = clump.geometry.getAttribute('soilPoint');
    for (let i = 0; i < clump.geometry.instanceCount; i++) {
      expect(soil.getX(i)).toBeCloseTo(roots.getX(i) - root.position.x, 4);
      expect(soil.getY(i)).toBeCloseTo(roots.getZ(i) - root.position.z, 4);
    }
    view.show();
    for (const pixel of [true,false]) {
      view.hide(scene, camera, undefined, pixel, false);
      expect(clump.visible).toBeFalse();
      expect(hill.visible).toBeFalse();
      view.show();
    }
    camera.position.z += 60;
    view.hide(scene, camera, undefined, false, true);
    expect(clump.visible).toBeFalse();
    expect(hill.visible).toBeTrue();
    expect(hill.geometry.instanceCount).toBeGreaterThan(0);
    expect(hill.geometry.instanceCount).toBeLessThanOrEqual(hill.geometry.getAttribute('tuft').count);
    view.show();
    camera.position.z += 120;
    view.hide(scene, camera, undefined, false, true);
    expect(hill.visible).toBeFalse();
    view.show();
  });

  it('replaces only close roots on the pilot bank, preserving local coordinates and the shared budget', () => {
    const site: SlopeSite = {
      rect: { ix: -62, iz: 238, sizeX: 32, sizeZ: 32 },
      road: { sample: () => slope().road.sample(21, 0) },
      floor: x => (x + 1984) * .36,
    };
    expect(inDryBank(-1965, 7644)).toBeTrue();
    expect(inDryBank(-2004, 7644)).toBeFalse();
    expect(inDryBank(-1954, 8220)).toBeFalse();
    const scene = new T.Scene(), root = new T.Group(), view = new ChunkViewCull();
    const camera = new T.PerspectiveCamera(70, 1.6, .1, 500);
    root.userData[STATIC_SHADOW] = true;
    root.position.set(1984, 0, -7616);
    scene.add(root);
    camera.position.set(17, 8, 36);
    Array.from(mountSlopeGrass(root, site));
    const name = 'SP-123 · Dry Thin Grass';
    view.hide(scene, camera, undefined, true, false);
    expect(scene.getObjectByName(name)).toBeUndefined();
    view.show();
    view.hide(scene, camera, undefined, false, true);
    const dry = scene.getObjectByName(name) as T.InstancedMesh;
    const old = scene.getObjectByName('SP-123 · Capim de encosta') as T.Mesh<T.InstancedBufferGeometry>;
    expect(dry.isInstancedMesh).toBeTrue();
    expect(dry.castShadow).toBeFalse();
    expect(dry.geometry.index!.count).toBe(16 * 5 * 3);
    expect(dry.count).toBeGreaterThan(0);
    expect(old.geometry.instanceCount + dry.count).toBeLessThanOrEqual(dry.instanceMatrix.count);
    const soil = dry.geometry.getAttribute('drySoil'), matrix = new T.Matrix4();
    for (let i = 0; i < dry.count; i++) {
      dry.getMatrixAt(i, matrix);
      const x = soil.getX(i), z = soil.getY(i);
      expect(inDryBank(x, z)).toBeTrue();
      expect(matrix.elements[12]).toBeCloseTo(x + root.position.x, 4);
      expect(matrix.elements[14]).toBeCloseTo(z + root.position.z, 4);
    }
    const other = old.geometry.getAttribute('soilPoint');
    for (let i = 0; i < old.geometry.instanceCount; i++) {
      expect(inDryBank(other.getX(i), other.getY(i))).toBeFalse();
    }
    view.show();
    for (const pixel of [false, true]) {
      view.hide(scene, camera, undefined, pixel, false);
      expect(dry.visible).toBeFalse();
      expect(dry.count).toBe(0);
      view.show();
    }
    view.hide(scene, camera, undefined, false, true);
    expect(scene.getObjectByName(name)).toBe(dry);
    expect(dry.visible).toBeTrue();
    view.show();
    camera.position.z += 65;
    view.hide(scene, camera, undefined, false, true);
    expect(dry.visible).toBeFalse();
    view.show();
  });
});
