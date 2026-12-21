import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { MountainCamera } from '../../graphics/mountain-camera';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { forestStats } from '../campos-town/forest-frame';
import { Understory } from './understory';

describe('SP-123 grass visibility', () => {
  it('reuses the same verge placement for a Pixel Art fern and restores the grass atlas row', () => {
    const scene = new T.Scene(), root = new T.Group();
    const camera = new MountainCamera(60,1,.1,300);
    const view = new ChunkViewCull();
    root.userData[STATIC_SHADOW] = true;
    scene.add(root);
    const assets = {
      levels: [], models: [], quad: new T.PlaneGeometry(), material: new T.MeshStandardMaterial(),
      depth: new T.MeshDepthMaterial(), guardPost: undefined, groundCover: true
    };
    const bank = new Understory(() => 0,'bank');
    bank.add(16,0,1,6);
    bank.attach(root,assets);
    camera.position.set(16,0,10);
    const draw = (pixel: boolean) => {
      scene.updateMatrixWorld(true);
      view.hide(scene,camera,undefined,pixel);
      view.show();
      const batch = scene.getObjectByProperty('isInstancedMesh',true) as T.InstancedMesh;
      expect(batch.count).toBe(1);
      return batch.instanceMatrix.array.slice(0,16);
    };
    const initial = draw(false), styled = draw(true);
    expect(initial[4]).toBe(18);
    expect(styled[4]).toBe(12);
    expect(styled.slice(12)).toEqual(initial.slice(12));
    expect(draw(false)).toEqual(initial);
    assets.quad.dispose();
    assets.material.dispose();
    assets.depth.dispose();
  });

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
