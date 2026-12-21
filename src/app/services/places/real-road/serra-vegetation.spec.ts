import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { forestAssets } from '../campos-town/forest-assets';
import { mountSerraMeadow } from './serra-clearing';
import { serraGrass } from './serra-grass';
import { Understory } from './understory';

describe('SP-123 illustrated verges', () => {
  it('shares blade geometry, keeps the roots on the slope and restores both other styles', async () => {
    const scene = new T.Scene(), root = new T.Group(), view = new ChunkViewCull();
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    const camera = new T.PerspectiveCamera(60,1,.1,220);
    camera.position.set(0,3,10);
    const material = new T.MeshStandardMaterial();
    const ground = new T.Mesh(new T.PlaneGeometry(80,80),material);
    root.add(ground);
    mountSerraMeadow(root,ground);
    const verge = new Understory(() => 2, 'bank');
    verge.add(0,0,1,6);
    verge.attach(root,await forestAssets(),true);
    for (const style of ['anime','pixel','anime','natural']) {
      scene.updateMatrixWorld(true);
      view.hide(scene,camera,undefined,style === 'pixel',style === 'anime');
      const grass = scene.getObjectByName('SP-123 · Capim') as T.InstancedMesh;
      expect(grass.visible).toBe(style === 'anime');
      expect(ground.material === material).toBe(style !== 'anime');
      if (style === 'anime') {
        expect(grass.geometry).toBe(serraGrass());
        expect(grass.count).toBe(1);
        expect(grass.instanceMatrix.array[13]).toBeCloseTo(2);
        expect(grass.castShadow).toBeFalse();
      }
      view.show();
    }
  });
});
