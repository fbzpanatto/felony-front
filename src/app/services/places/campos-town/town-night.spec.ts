import * as T from 'three';
import { ChunkViewCull } from '../../graphics/chunk-view-cull';
import { pilotNightUniforms } from '../../graphics/pilot-night';
import { STATIC_SHADOW } from '../../graphics/shadow-cache';
import { facadeNight } from './facade-night';
import { townNight } from './town-night';

describe('Campos night lights', () => {
  it('pools shop light on level entrances only in Pixel Art and restores the original batch', () => {
    const scene = new T.Scene(), view = new ChunkViewCull();
    const camera = new T.PerspectiveCamera(60,1,.1,200);
    camera.position.set(0,3,20);
    const root = new T.Group();
    root.userData[STATIC_SHADOW] = true;
    const lot = { x:0, z:0, base:0, fx:0, fz:1, size:12, yaw:0, corners:[],interior:false, type:'loja-com-arcadas' as const };
    townNight(root,[lot,{ ...lot,x:18 },{ ...lot,x:-18,type:'casa-serrana' }],
      (x,z) => x > 12 ? .4 * (z-5) : 0, [[0,0,0,0]]);
    scene.add(root);
    const mesh = root.children[0] as T.InstancedMesh;
    const street = pilotNightUniforms.uStreet;
    const saved = street.value;
    const draw = (pixel: boolean) => {
      view.hide(scene,camera,undefined,pixel);
      const count = mesh.visible ? mesh.count : 0;
      view.show();
      return count;
    };
    try {
      street.value = 1;
      const natural = draw(false);
      expect(natural).toBeGreaterThanOrEqual(2);
      expect(draw(true)).toBe(natural+1);
      expect(root.children.length).toBe(1);
      expect(draw(false)).toBe(natural);
      street.value = 0;
      expect(draw(true)).toBe(0);
    } finally {
      street.value = saved;
      scene.remove(root);
      mesh.dispose();
    }
  });

  it('lights a shop window after dusk and switches it off again at daylight', () => {
    const scene = new T.Scene(), renderer = new T.WebGLRenderer();
    const camera = new T.OrthographicCamera(-1,1,1,-1,.1,20);
    camera.position.set(0,1.6,5);
    const target = new T.WebGLRenderTarget(2,1);
    const map = new T.DataTexture(new Uint8Array([14,16,19,255, 240,240,240,255]),2,1);
    map.needsUpdate = true;
    const material = new T.MeshStandardMaterial({ map });
    facadeNight(material,['loja-com-arcadas']);
    const mesh = new T.InstancedMesh(new T.PlaneGeometry(2,2).translate(0,1.6,2), material,1);
    mesh.setColorAt(0,new T.Color(1,1,1));
    scene.add(mesh);
    const { uStreet, uRooms } = pilotNightUniforms;
    const street = uStreet.value, rooms = uRooms.value;
    function sample(power: number) {
      uStreet.value = uRooms.value = power;
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      const pixels = new Uint8Array(8);
      renderer.readRenderTargetPixels(target,0,0,2,1,pixels);
      return pixels;
    }
    try {
      expect(sample(0)[0]).toBe(0);
      const night = sample(1);
      expect(night[0]).toBeGreaterThan(20);
      expect(night[0]).toBeGreaterThan(night[2]);
      expect(sample(0)[0]).toBe(0);
    } finally {
      uStreet.value = street;
      uRooms.value = rooms;
      mesh.dispose();
      mesh.geometry.dispose();
      material.dispose();
      map.dispose();
      target.dispose();
      renderer.dispose();
    }
  });

  it('batches lanterns across tiles, skips daylight and drops unloaded lights', () => {
    const scene = new T.Scene(), view = new ChunkViewCull();
    const camera = new T.PerspectiveCamera(55,1,.1,500);
    camera.position.set(0,2,10);
    const roots = [-1,1].map(x => {
      const root = new T.Group();
      root.userData[STATIC_SHADOW] = true;
      townNight(root,[],() => 0,[[x,0,0,0]]);
      scene.add(root);
      return root;
    });
    function draw(power: number) {
      pilotNightUniforms.uStreet.value = power;
      view.hide(scene,camera);
      const draws: number[] = [];
      scene.traverseVisible(part => {
        if (!(part instanceof T.InstancedMesh)) return;
        expect(part.castShadow).toBeFalse();
        draws.push(part.count);
      });
      view.show();
      return draws;
    }
    const initial = pilotNightUniforms.uStreet.value;
    try {
      expect(draw(0)).toEqual([]);
      expect(draw(1)).toEqual([4]);
      expect(draw(0)).toEqual([]);
      scene.remove(roots[0]);
      expect(draw(1)).toEqual([2]);
      scene.remove(roots[1]);
      expect(draw(1)).toEqual([]);
    } finally {
      pilotNightUniforms.uStreet.value = initial;
    }
  });
});
