import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { buildSky } from './base-resources';
import { DriveSky } from './drive-sky';
import { pixelCoat } from './pixel-coat';
import { atmosphereSettings, ORIGINAL_ATMOSPHERE, REFINED_ATMOSPHERE } from './atmosphere-settings';

describe('Pixel Art sky', () => {
  it('switches the sky, cloud cover and mountain layers independently of the classic view', () => {
    const renderer = new WebGLRenderer();
    const width = 96, height = 48;
    renderer.setSize(width, height);
    const gl = renderer.getContext();
    const scene = new Scene();
    const camera = new PerspectiveCamera(52, width / height, .1, 500);
    const sky = new DriveSky();
    const { skyDome, skyMat } = buildSky();
    scene.add(skyDome);
    const horizon = new Color(0x97c4e0);
    const previous = pixelCoat.value;
    const initial = atmosphereSettings();
    function sample(hour: number, pixel: boolean, clouds = .45, strength = 1) {
      pixelCoat.value = pixel;
      sky.update(hour, skyMat, horizon);
      sky.prepare(camera, skyDome, skyMat, 12, strength);
      skyMat.uniforms['cloudCover'].value = clouds;
      renderer.render(scene, camera);
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    }
    try {
      atmosphereSettings.set(ORIGINAL_ATMOSPHERE);
      const classic = sample(11, false);
      const day = sample(11, true);
      const dusk = sample(18, true);
      const night = sample(23, true);
      expect(day).not.toEqual(classic);
      expect(day).not.toEqual(dusk);
      expect(dusk).not.toEqual(night);
      expect(day).not.toEqual(sample(11, true, 0));
      expect(day).not.toEqual(sample(11, true, .45, 0));
      expect(sample(11, true)).toEqual(day);
      expect(sample(11, false)).toEqual(classic);
      const clear = sample(18, true, 0, 0);
      const morning = sample(6, true, 0, 0);
      const count = renderer.info.programs?.length;
      atmosphereSettings.set({ ...REFINED_ATMOSPHERE, ridges: 0 });
      expect(sample(11, true)).toEqual(day);
      expect(sample(6, true, 0, 0)).not.toEqual(morning);
      expect(sample(18, true, 0, 0)).not.toEqual(clear);
      atmosphereSettings.set({ ...REFINED_ATMOSPHERE, twilight: 0 });
      expect(sample(18, true, 0, 0)).toEqual(clear);
      expect(sample(11, true)).not.toEqual(day);
      atmosphereSettings.set(REFINED_ATMOSPHERE);
      expect(sample(23, true)).toEqual(night);
      expect(sample(11, false)).toEqual(classic);
      atmosphereSettings.set(ORIGINAL_ATMOSPHERE);
      expect(sample(18, true)).toEqual(dusk);
      expect(renderer.info.programs?.length).toBe(count);
      expect(gl.getError()).toBe(gl.NO_ERROR);
    } finally {
      atmosphereSettings.set(initial);
      pixelCoat.value = previous;
      skyMat.dispose();
      skyDome.geometry.dispose();
      renderer.dispose();
    }
  });
});
