import * as T from 'three';
import { groundLightMask, maskWheels, sceneDepth } from './ground-light';
import { PlayerReflections } from './player-reflections';

describe('Ground lighting', () => {
  it('blocks additive projections only on the wheel and clears the mask next frame', () => {
    const renderer = new T.WebGLRenderer({ stencil: true });
    const target = new T.WebGLRenderTarget(3, 1, { stencilBuffer: true, depthTexture: sceneDepth(3, 1) });
    const camera = new T.OrthographicCamera(-1.5, 1.5, .5, -.5, .1, 10);
    camera.position.z = 5;
    const tire = new T.Mesh(new T.PlaneGeometry(), new T.MeshBasicMaterial({ color: 0 }));
    const pool = new T.Mesh(new T.PlaneGeometry(3, 1), new T.MeshBasicMaterial({
      ...groundLightMask, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    }));
    pool.position.z = .1;
    const scene = new T.Scene().add(tire, pool);
    const pixels = new Uint8Array(12);
    try {
      maskWheels([tire]);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 3, 1, pixels);
      expect([pixels[0], pixels[4], pixels[8]]).toEqual([255, 0, 255]);
      tire.visible = false;
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 3, 1, pixels);
      expect(pixels[4]).toBe(255);
    } finally {
      tire.geometry.dispose();
      tire.material.dispose();
      pool.geometry.dispose();
      pool.material.dispose();
      target.dispose();
      renderer.dispose();
    }
  });

  it('reflects service lights and the helicopter on paint and glass within each light pool', () => {
    const renderer = new T.WebGLRenderer();
    const target = new T.WebGLRenderTarget(1, 1);
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 10);
    camera.position.y = 5;
    camera.rotation.x = -Math.PI / 2;
    const panel = new T.Mesh(new T.PlaneGeometry(3, 3), new T.MeshStandardMaterial({ color: 0, roughness: .4 }));
    panel.rotation.x = -Math.PI / 2;
    panel.geometry.userData['paintIndex'] = null;
    const scene = new T.Scene().add(panel, new T.DirectionalLight(0, 0));
    const sky = new T.ShaderMaterial({ uniforms: {
      topColor: { value: new T.Color(0) }, bottomColor: { value: new T.Color(0) },
      sunDir: { value: new T.Vector3(0, -1, 0) }, sunColor: { value: new T.Color() }, night: { value: 1 },
    } });
    const pixels = new Uint8Array(4);
    const reflections = new PlayerReflections();
    const read = () => {
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 1, 1, pixels);
      return [...pixels];
    };
    const sample = (type: 'home' | 'repair' | 'safe', x = 0) => {
      reflections.service.update([{ type, x, z: 0 }], panel.position);
      return read();
    };
    try {
      renderer.setRenderTarget(target);
      for (const name of ['body', 'glb_glass']) {
        panel.name = name;
        reflections.apply(new T.Group().add(panel), sky);
        scene.add(panel);
        const home = sample('home'), safe = sample('safe'), repair = sample('repair');
        expect(home[0]).toBeGreaterThan(home[2] + 50);
        expect(safe[1]).toBeGreaterThan(safe[0] + 50);
        expect(repair[2]).toBeGreaterThan(repair[0] + 50);
        expect(sample('repair', 10)[2]).toBeLessThan(5);
        reflections.service.update([], panel.position);
        const lamp = new T.Vector3(0, 34, 0);
        reflections.searchlight.update(lamp, .35);
        const center = read();
        expect(center[0]).toBeGreaterThan(center[2] + 50);
        reflections.searchlight.update(lamp.setX(7), .35);
        const edge = read();
        expect(edge[0]).toBeLessThan(center[0]);
        expect(edge[0]).toBeGreaterThan(10);
        reflections.searchlight.update(lamp.setX(13), .35);
        expect(read()[0]).toBeLessThan(5);
        reflections.searchlight.clear();
        reflections.restore();
      }
    } finally {
      reflections.restore();
      reflections.dispose();
      panel.geometry.dispose();
      panel.material.dispose();
      sky.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
