import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { AnimeTreeBatch, TREE_BUDGET } from './anime-tree-batch';
import { townTreeModels } from './anime-trees';
import { forestAssets } from './forest-assets';
import { ForestPlanting } from './forest-planting';
import { forestSector } from './forest-sector';

function tufts(tree: T.BufferGeometry) {
  const pos = tree.getAttribute('position'), brush = tree.getAttribute('brush');
  const result: number[] = [];
  for (let i = 0; i < brush.count; i++) {
    if (brush.getZ(i) >= 0) result.push(pos.getX(i), pos.getY(i), pos.getZ(i), brush.getX(i), brush.getY(i));
  }
  return result;
}

describe('Campos illustrated trees', () => {
  it('keeps every tuft anchored across the two araucaria levels and shares the models', () => {
    const models = townTreeModels();
    expect(townTreeModels()).toBe(models);
    const [close, mid] = models;
    expect(tufts(close).length).toBeGreaterThan(0);
    expect(tufts(mid)).toEqual(tufts(close));
    expect(close.index!.count / 3).toBeLessThan(1700);
    expect(mid.index!.count / 3).toBeLessThan(640);
    for (const tree of models) {
      expect(Array.from(tree.getAttribute('position').array).every(Number.isFinite)).toBeTrue();
    }
  });

  it('keeps the original meshes for the other styles and outside town', async () => {
    const assets = await forestAssets();
    for (const town of [true, false]) {
      const scene = new T.Scene(), root = new T.Group();
      root.userData[STATIC_SHADOW] = true;
      scene.add(root);
      const plants = new ForestPlanting();
      plants.treeAt(0, 0, 0, 0, 0, 10);
      plants.triangles = 9000;
      forestSector(root, root, plants, assets, 0, false, town);
      const camera = new T.PerspectiveCamera(60, 1, .1, 300);
      camera.position.set(0, 5, 13);
      const cull = new ChunkViewCull();
      for (const style of ['natural','anime','pixel','anime','natural']) {
        scene.updateMatrixWorld(true);
        cull.hide(scene, camera, undefined, style === 'pixel', style === 'anime');
        const painted = ['Araucária', 'Araucária média'].some(name => scene.getObjectByName(name)?.visible);
        expect(painted).toBe(town && style === 'anime');
        const batch = scene.getObjectByName('SP-123 / Campos forest')!.children[0];
        expect(batch.visible).toBe(!town || style !== 'anime');
        cull.show();
      }
    }
  });

  it('covers the full triangle budget and hides all batches on an empty frame', () => {
    const group = new T.Group(), batch = new AnimeTreeBatch(group);
    const [cost] = batch.costs[0];
    const limit = Math.floor(TREE_BUDGET / (cost - 2));
    batch.begin();
    for (let i = 0; i < limit; i++) {
      batch.add({ key: String(i), origin: new T.Vector3(i,0,0), model: 0, size: 10, yaw: i, tone: new T.Color(), distance: i, level: 0 });
    }
    batch.finish();
    const mesh = group.children[0] as T.InstancedMesh;
    expect(mesh.count).toBe(limit);
    expect(mesh.instanceMatrix.count).toBeGreaterThanOrEqual(limit);
    expect(mesh.castShadow).toBeFalse();
    batch.begin();
    batch.finish();
    expect(group.children.every(c => !c.visible)).toBeTrue();
  });
});
