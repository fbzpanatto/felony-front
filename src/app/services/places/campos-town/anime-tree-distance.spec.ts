import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { townTreeAtlas } from './anime-tree-atlas';
import { forestAssets } from './forest-assets';
import { ForestPlanting } from './forest-planting';
import { forestSector } from './forest-sector';
import { farForest } from './town-relief';

describe('Campos illustrated tree distance', () => {
  it('uses one cached illustrated atlas from the last detail level to the horizon, only in town Anime', async () => {
    const assets = await forestAssets();
    const scene = new T.Scene(), root = new T.Group();
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    const plants = new ForestPlanting();
    for (const model of [0,1,2] as const) plants.treeAt(model, model * 4, 0, -145, 0, 7);
    forestSector(root, root, plants, assets, 0, false, true);
    const slope = new T.Mesh(new T.PlaneGeometry(), new T.ShaderMaterial({ uniforms: { streetFar: {value: 220} } }));
    scene.add(slope);
    farForest(slope, assets, [{x: 0,y: 0,z: -350,height: 7,yaw: 0,girth: 1,model: 0,r: 1,g: 1,b: 1}]);
    const horizon = slope.children[0] as T.InstancedMesh;
    const original = horizon.material;
    const camera = new T.PerspectiveCamera(60, 1, .1, 220);
    const cull = new ChunkViewCull();
    for (const style of ['anime','natural','pixel','anime']) {
      scene.updateMatrixWorld(true);
      cull.hide(scene, camera, undefined, style === 'pixel', style === 'anime');
      const cards = scene.getObjectByName('Campos · Mata intermediária') as T.InstancedMesh;
      expect(cards.visible).toBe(style === 'anime');
      if (style === 'anime') {
        expect(cards.count).toBe(3);
        for (const mesh of [cards, horizon]) {
          expect((mesh.material as T.ShaderMaterial).uniforms['atlas'].value).toBe(townTreeAtlas());
          expect(mesh.castShadow).toBeFalse();
        }
      } else expect(horizon.material).toBe(original);
      cull.show();
    }
  });

  it('hands the video card only the stretches of valley inside the picture', async () => {
    const assets = await forestAssets();
    const scene = new T.Scene();
    const valley = new T.Mesh(new T.PlaneGeometry(), new T.ShaderMaterial({ uniforms: { streetFar: { value: 220 } } }));
    scene.add(valley);
    const tree = (x: number, z: number) => ({ x, y: 0, z, height: 9, yaw: 0, girth: 1, model: 0 as const, r: 1, g: 1, b: 1 });
    farForest(valley, assets, [tree(100, -900), tree(120, -910), tree(100, 900), tree(2200, -300), tree(100, -4200)]);
    const camera = new T.PerspectiveCamera(60, 1, .1, 220);
    scene.updateMatrixWorld(true);
    const cull = new ChunkViewCull();
    cull.hide(scene, camera, undefined, false, true);
    const stands = valley.children as T.InstancedMesh[];
    expect(stands.map(s => s.count)).toEqual([2, 1, 1, 1]);
    expect(stands.map(s => s.visible)).toEqual([true, false, false, false]);
    cull.show();
  });
});
