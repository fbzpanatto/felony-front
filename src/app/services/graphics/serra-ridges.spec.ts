import { Color, PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { animeCoat } from './anime-coat';
import { buildSky } from './base-resources';
import { DriveSky } from './drive-sky';
import { pixelCoat } from './pixel-coat';

describe('Anime Mantiqueira horizon', () => {
  it('draws the approach even without town relief and restores both other styles', () => {
    const renderer = new WebGLRenderer();
    const width = 96, height = 48;
    renderer.setSize(width, height);
    const gl = renderer.getContext();
    const camera = new PerspectiveCamera(55, width / height, .1, 500);
    const scene = new Scene();
    const sky = new DriveSky();
    const { skyDome, skyMat } = buildSky();
    const prevAnime = animeCoat.value, prevPixel = pixelCoat.value;
    scene.add(skyDome);
    camera.position.set(4287, 10, -27800);
    skyDome.position.copy(camera.position);
    sky.update(15, skyMat, new Color(0x92bad7));
    sky.prepare(camera, skyDome, skyMat, 10, 0);
    const weight = skyMat.uniforms['serraAnime'];
    function sample(anime: boolean, pixel: boolean) {
      animeCoat.value = anime;
      pixelCoat.value = pixel;
      renderer.render(scene, camera);
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      return pixels;
    }
    try {
      const natural = sample(false, false);
      const pixel = sample(false, true);
      const programs = renderer.info.programs?.length;
      const anime = sample(true, false);
      expect(weight.value).toBe(1);
      expect(renderer.info.render.calls).toBe(1);
      skyMat.uniforms['serraAnime'] = { value: 0 };
      expect(sample(true, false)).not.toEqual(anime);
      skyMat.uniforms['serraAnime'] = weight;
      expect(sample(false, true)).toEqual(pixel);
      expect(weight.value).toBe(0);
      expect(sample(false, false)).toEqual(natural);
      expect(sample(true, false)).toEqual(anime);
      expect(renderer.info.programs?.length).toBe(programs);
      expect(gl.getError()).toBe(gl.NO_ERROR);
    } finally {
      animeCoat.value = prevAnime;
      pixelCoat.value = prevPixel;
      skyMat.dispose();
      skyDome.geometry.dispose();
      renderer.dispose();
    }
  });
});
