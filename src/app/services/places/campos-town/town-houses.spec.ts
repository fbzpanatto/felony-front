import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { townHouses } from './town-houses';
import type { TownPack, TownTile } from './town-pack';
import { TownBarriers } from './town-walls';

describe('Campos building instance buffers', () => {
  it('reuses a stable view and refreshes swapped slots and LODs', () => {
    const tile: TownTile = {
      i: 0, j: 0, minX: -240, minZ: -180, h: [], roads: [],
      terraces: [[-5000, 0, -1000, 268134077, 0, 1], [5000, 0, -1000, 268134077, 0, 1]],
    };
    const pack = { tile: (i: number, j: number) => i || j ? undefined : tile, clearance: () => 100 } as unknown as TownPack;
    const models = [1, .9, .8].map(size => {
      const geometry = new T.BoxGeometry(size, size, size);
      geometry.computeBoundingSphere();
      return new T.Mesh(geometry, new T.MeshStandardMaterial());
    });
    const root = new T.Group(), scene = new T.Scene(), view = new ChunkViewCull();
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    townHouses(root, pack, tile, new Map([['galpao-industrial', models]]), new TownBarriers(), () => 0);
    const [near, mid] = root.children as T.InstancedMesh[];
    const camera = new T.OrthographicCamera(-15, 15, 15, -15, .1, 200);
    function update(x: number, distance = 0) {
      camera.position.set(x, 0, 50);
      view.hide(scene, camera, new T.Vector3(x, 0, -10 + distance));
      view.show();
    }
    const versions = () => [near.instanceMatrix.version, near.instanceColor!.version];
    const secondColor = new T.Color();
    near.getColorAt(1, secondColor);
    update(-50);
    expect(near.count).toBe(1);
    const first = versions();
    update(-50);
    expect(versions()).toEqual(first);
    update(50);
    expect(versions()).toEqual(first.map(v => v + 1));
    expect(near.instanceMatrix.array[12]).toBe(50);
    const color = new T.Color();
    near.getColorAt(0, color);
    expect(color).toEqual(secondColor);
    update(50, 55);
    expect(near.visible).toBeFalse();
    expect(mid.instanceMatrix.array[12]).toBe(50);
    update(-50);
    expect(near.instanceMatrix.array[12]).toBe(-50);
    expect(mid.visible).toBeFalse();
  });
});
