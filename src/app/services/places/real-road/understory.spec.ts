import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { MountainCamera } from '../../graphics/mountain-camera';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { forestStats } from '../campos-town/forest-frame';
import { Understory } from './understory';

describe('SP-123 grass visibility', () => {
  it('reuses the forest batch and skips tiny grass without dropping garden ferns', () => {
    const scene = new T.Scene();
    const root = new T.Group();
    root.userData[STATIC_SHADOW] = true;
    root.position.set(3000,1000,-40000);
    scene.position.set(-3000,-1000,40000);
    scene.add(root);
    const assets = {
      levels: [], models: [], quad: new T.PlaneGeometry(), material: new T.MeshStandardMaterial(),
      depth: new T.MeshDepthMaterial(), guardPost: undefined, groundCover: true
    };
    const bank = new Understory(() => 0,'bank');
    const garden = new Understory(() => 0);
    bank.add(0,0,1,6);
    bank.add(1,0,1,6);
    garden.add(-1,0,1,4);
    bank.attach(root,assets);
    garden.attach(root,assets);
    const camera = new MountainCamera(60,1,.1,300);
    const view = new ChunkViewCull();
    function visible(distance: number) {
      camera.position.set(0,0,distance);
      scene.updateMatrixWorld(true);
      view.hide(scene,camera,root.position);
      view.show();
      return forestStats(scene)?.ground;
    }
    expect(visible(10)).toBe(3);
    expect(visible(50)).toBe(1);
    expect(visible(10)).toBe(3);
    const batches: T.InstancedMesh[] = [];
    scene.traverse(o => { if (o instanceof T.InstancedMesh) batches.push(o); });
    expect(batches.length).toBe(1);
    expect(batches[0].castShadow).toBeFalse();
  });
});
