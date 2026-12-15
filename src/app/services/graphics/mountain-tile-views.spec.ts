import * as THREE from 'three';
import { ChunkViewCull, onChunkView, refreshTileViews } from './chunk-view-cull';
import { STATIC_SHADOW } from './shadow-cache';

describe('Moving mountain stage', () => {
  it('refreshes bounds and updates only mounted tiles, including on a return trip', () => {
    const view = new ChunkViewCull();
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, .1, 100);
    const stage = new THREE.Group();
    stage.userData[STATIC_SHADOW] = true;
    scene.add(stage);
    const visited: number[] = [];
    const tiles = [0, 2000].map(x => {
      const tile = new THREE.Group();
      const mesh = new THREE.Mesh(new THREE.BoxGeometry());
      mesh.position.x = x;
      tile.add(mesh);
      onChunkView(tile, () => visited.push(x));
      return tile;
    });
    for (const i of [0, 1, 0]) {
      stage.clear().add(tiles[i]);
      refreshTileViews(stage);
      scene.updateMatrixWorld(true);
      camera.position.set(2000 * i, 0, 10);
      view.hide(scene, camera);
      view.show();
    }
    expect(visited).toEqual([0, 2000, 0]);
  });
});
