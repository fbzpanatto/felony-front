import * as T from 'three';
import { streetSirens } from './asphalt-siren';
import { pilotNightUniforms } from './pilot-night';
import { pixelAsphaltSurface } from './pixel-surface';

describe('Siren reflections on asphalt', () => {
  it('follows the flash and night level without spilling onto other surfaces or decks', () => {
    const renderer = new T.WebGLRenderer();
    const target = new T.WebGLRenderTarget(3, 1);
    const camera = new T.OrthographicCamera(-1.5, 1.5, .5, -.5, .1, 10);
    camera.position.y = 5;
    camera.rotation.x = -Math.PI / 2;
    const road = new T.Mesh(new T.PlaneGeometry(3, 1), new T.MeshStandardMaterial({ color: 0x404040 }));
    road.rotation.x = -Math.PI / 2;
    road.material.onBeforeCompile = shader => pixelAsphaltSurface(shader, 'vViewPosition.x < -.5 ? 0. : 1.');
    const scene = new T.Scene().add(road);
    const { sirenCount, sirenLamps, sirenTints } = streetSirens.uniforms;
    const night = pilotNightUniforms.uStreet;
    const previous = night.value;
    const pixels = new Uint8Array(12);
    const sample = (hourPower: number) => {
      night.value = hourPower;
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, 3, 1, pixels);
      return [...pixels];
    };
    try {
      renderer.setRenderTarget(target);
      sirenCount.value = 1;
      sirenLamps.value[0].set(0, 2, 0, .78);
      sirenTints.value[0].setHex(0xff2b2b);
      const day = sample(0), red = sample(1);
      expect(red[4]).toBeGreaterThan(day[4]);
      expect(red[4]).toBeGreaterThan(red[6]);
      expect(red[4]).toBeLessThan(15);
      expect(red[8]).toBe(0);
      sirenTints.value[0].setHex(0x2f6bff);
      const blue = sample(1);
      expect(blue[6]).toBeGreaterThan(blue[4]);
      sirenLamps.value[0].y = 6;
      expect(sample(1)[6]).toBe(0);
      sirenLamps.value[0].set(12, 2, 0, .78);
      expect(sample(1)[6]).toBe(0);
      sirenLamps.value[0].x = 0;
      sirenCount.value = 0;
      expect(sample(1)[6]).toBe(0);
    } finally {
      night.value = previous;
      sirenCount.value = 0;
      road.geometry.dispose();
      road.material.dispose();
      target.dispose();
      renderer.dispose();
    }
  });
});
