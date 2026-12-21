import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import type { RealRoad } from './real-road';
import { inSerraPilot, mountSerraPilot } from './serra-pilot';
import { SERRA_SPOT } from './serra-spot';

describe('SP-123 Anime grove', () => {
  const rect = { ix: -9, iz: 45, sizeX: 240, sizeZ: 180 };

  it('rejects distant tiles before sampling or creating resources', () => {
    const road = jasmine.createSpyObj<RealRoad>('road', ['sample']);
    const mesh = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial());
    const other = { ...rect, iz: 40 };
    const tile = new T.Group();
    expect(inSerraPilot(rect)).toBeTrue();
    expect([...mountSerraPilot(tile, tile, other, road, [], { mesh, floor: () => 0 }, 4)]).toEqual([]);
    expect(road.sample).not.toHaveBeenCalled();
    expect(tile.children.length).toBe(0);
    expect(mesh.geometry.hasAttribute('groveShade')).toBeFalse();
  });

  it('reuses one batch, keeps bank defines and restores the exact terrain material for both other styles', () => {
    const road = jasmine.createSpyObj<RealRoad>('road', ['sample']);
    road.sample.and.returnValue({
      cut: 0,
      along: 0,
      grade: 0,
      gate: 0,
      height: 0,
      offset: 100,
      radius: 8,
      structure: 'road',
    });
    const scene = new T.Scene(),
      tile = new T.Group();
    tile.userData[STATIC_SHADOW] = true;
    const original = new T.MeshStandardMaterial();
    original.defines = { ...original.defines, CAMPOS_BANKS: 1 };
    const mesh = new T.Mesh(new T.PlaneGeometry(240, 180, 60, 45), original);
    tile.add(mesh);
    scene.add(tile);
    Array.from(mountSerraPilot(tile, tile, rect, road, [], { mesh, floor: () => 0 }, 4));
    const grove = tile.children[1] as T.Mesh;
    expect(grove.castShadow).toBeFalse();
    expect(grove.visible).toBeFalse();
    const camera = new T.OrthographicCamera(-250, 250, 250, -250, 1, 1000);
    camera.position.set(SERRA_SPOT.x, 300, SERRA_SPOT.z);
    camera.lookAt(SERRA_SPOT.x, 0, SERRA_SPOT.z);
    scene.updateMatrixWorld(true);
    const cull = new ChunkViewCull();
    function draw(pixel: boolean, anime: boolean) {
      cull.hide(scene, camera, undefined, pixel, anime);
      cull.show();
    }
    draw(false, true);
    expect(grove.visible).toBeTrue();
    const styled = mesh.material;
    expect(styled).not.toBe(original);
    expect(styled.defines).toEqual(original.defines);
    for (const pixel of [false, true]) {
      draw(pixel, false);
      expect(mesh.material).toBe(original);
      expect(grove.visible).toBeFalse();
      draw(false, true);
      expect(mesh.material).toBe(styled);
      expect(tile.children.length).toBe(2);
    }
    mesh.geometry.dispose();
    grove.geometry.dispose();
    original.dispose();
    styled.dispose();
  });
});
