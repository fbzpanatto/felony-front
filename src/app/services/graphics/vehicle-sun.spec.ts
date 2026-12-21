import * as T from 'three';
import { IncomingHeadlights } from './incoming-headlights';
import { pixelCoat } from './pixel-coat';
import { PlayerReflections } from './player-reflections';

describe('Vehicle sunlight', () => {
  it('requires both solar alignment and an unblocked light for glass and both paint shaders', () => {
    const renderer = new T.WebGLRenderer();
    renderer.shadowMap.enabled = true;
    const target = new T.WebGLRenderTarget(1, 1, { type: T.FloatType });
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, .1, 10);
    camera.position.z = 5;
    const light = new T.DirectionalLight(0xffffff, .1);
    light.position.set(0, 4, 4);
    light.castShadow = true;
    light.shadow.bias = -.001;
    const blocker = new T.Mesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial());
    blocker.position.set(0, 2, 2);
    blocker.castShadow = true;
    const scene = new T.Scene().add(light, light.target, blocker, new T.DirectionalLight(0xffffff, 0));
    const geometry = new T.PlaneGeometry(3, 3);
    geometry.userData['paintIndex'] = null;
    const material = new T.MeshStandardMaterial({ color: 0, roughness: .45 });
    const direction = new T.Vector3();
    const sky = new T.ShaderMaterial({ uniforms: {
      topColor: { value: new T.Color(0) }, bottomColor: { value: new T.Color(0) },
      sunDir: { value: direction }, sunColor: { value: new T.Color() }, night: { value: 0 },
    } });
    const reflections = new PlayerReflections();
    const previous = pixelCoat.value;
    const sample = (shadow: boolean, aligned: boolean) => {
      blocker.visible = shadow;
      direction.set(0, 1, aligned ? 1 : -1).normalize();
      renderer.render(scene, camera);
      const rgba = new Float32Array(4);
      renderer.readRenderTargetPixels(target, 0, 0, 1, 1, rgba);
      return rgba[2];
    };
    try {
      pixelCoat.value = true;
      renderer.setRenderTarget(target);
      for (const kind of ['glass', 'player', 'traffic']) {
        const panel = new T.Mesh(geometry, material);
        panel.name = kind === 'glass' ? 'glb_glass' : 'body';
        panel.receiveShadow = true;
        panel.rotation.x = -Math.PI / 8;
        scene.add(panel);
        reflections.apply(panel, sky, kind === 'player' ? new IncomingHeadlights() : undefined);
        const lit = sample(false, true);
        const shaded = sample(true, true);
        expect(lit).withContext(kind).toBeGreaterThan(shaded + .06);
        expect(sample(false, false)).withContext(kind).toBeCloseTo(shaded, 4);
        expect(sample(true, false)).withContext(kind).toBeCloseTo(shaded, 4);
        expect(sample(false, true)).withContext(kind).toBeCloseTo(lit, 4);
        reflections.restore();
        scene.remove(panel);
      }
      expect(renderer.getContext().getError()).toBe(0);
    } finally {
      pixelCoat.value = previous;
      reflections.dispose();
      material.dispose();
      geometry.dispose();
      blocker.material.dispose();
      blocker.geometry.dispose();
      light.dispose();
      sky.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
