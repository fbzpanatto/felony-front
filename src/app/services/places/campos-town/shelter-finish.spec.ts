import * as T from 'three';
import { weatherShelter } from './shelter-finish';

describe('Capivari shelter', () => {
  it('weathers the canopy and bench but preserves the light sign in one draw', () => {
    const renderer = new T.WebGLRenderer();
    const target = new T.WebGLRenderTarget(64,64);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-.5,.5,.7,0,.1,5);
    camera.position.z = 1;
    const texture = new T.DataTexture(new Uint8Array([120,45,17,255, 224,193,145,255]),2,1);
    texture.needsUpdate = true;
    const original = new T.MeshStandardMaterial({ map: texture });
    const aged = original.clone();
    weatherShelter(aged);
    const mesh = new T.Mesh(new T.PlaneGeometry(1,.7),original);
    mesh.geometry.translate(0,.35,0);
    scene.add(mesh, new T.AmbientLight(0xffffff,Math.PI));
    const draw = (material: T.MeshStandardMaterial) => {
      mesh.material = material;
      renderer.setRenderTarget(target);
      renderer.render(scene,camera);
      expect(renderer.info.render.calls).toBe(1);
      const pixels = new Uint8Array(64*64*4);
      renderer.readRenderTargetPixels(target,0,0,64,64,pixels);
      return (x: number, y: number) => pixels.slice((64*y+x)*4,(64*y+x+16)*4);
    };
    try {
      const before = draw(original), after = draw(aged);
      expect(after(8,60)).not.toEqual(before(8,60));
      expect(after(8,15)).not.toEqual(before(8,15));
      expect(after(40,15)).toEqual(before(40,15));
    } finally {
      for (const resource of [texture,original,aged,mesh.geometry,target,renderer]) resource.dispose();
    }
  });
});
