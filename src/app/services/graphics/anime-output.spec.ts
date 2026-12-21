import * as T from 'three';
import { PostProcessingService } from '../post-processing.service';
import { animeCoat } from './anime-coat';
import { REFINED } from './pixel-art-settings';
import { pixelCoat } from './pixel-coat';

describe('Anime output', () => {
  it('reuses scene depth, restores both outputs and keeps the regular resolution across quality changes', () => {
    const renderer = new T.WebGLRenderer();
    renderer.setDrawingBufferSize(128, 96, .75);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene();
    scene.background = new T.Color(.09, .34, .77);
    const box = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial({ color: 0x66bb22 }));
    scene.add(box);
    const camera = new T.PerspectiveCamera(55, 4 / 3, .1, 100);
    camera.position.z = 3;
    const post = new PostProcessingService();
    post.init(renderer, scene, camera);
    const gl = renderer.getContext();
    const errors = spyOn(console, 'error').and.callThrough();
    const snapshot = () => {
      post.render(.016);
      const row = new Uint8Array(gl.drawingBufferWidth * 4);
      gl.readPixels(0, gl.drawingBufferHeight / 2, gl.drawingBufferWidth, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      expect(animeCoat.value).toBeFalse();
      expect(pixelCoat.value).toBeFalse();
      return row;
    };
    try {
      expect(post.visualStyle()).toBe('anime');
      const initial = snapshot();
      post.visualStyle.set('natural');
      const natural = snapshot();
      post.pixelSettings.set(REFINED);
      post.visualStyle.set('pixel');
      const pixel = snapshot();
      expect(renderer.domElement.style.imageRendering).toBe('pixelated');
      post.visualStyle.set('anime');
      const source = post['composer'].readBuffer;
      const anime = snapshot();
      expect(anime).toEqual(initial);
      expect(post['animePass'].uniforms['depthMap'].value).toBe(source.depthTexture);
      expect(renderer.domElement.style.imageRendering).not.toBe('pixelated');
      expect(gl.drawingBufferWidth).toBe(96);
      expect(anime).not.toEqual(natural);
      expect(anime[48 * 4 + 1]).toBeGreaterThan(anime[48 * 4]);
      const programs = renderer.info.programs?.length;
      post.visualStyle.set('natural');
      expect(snapshot()).toEqual(natural);
      post.visualStyle.set('pixel');
      expect(snapshot()).toEqual(pixel);
      expect(post.pixelSettings()).toBe(REFINED);
      post.visualStyle.set('anime');
      expect(snapshot()).toEqual(anime);
      expect(renderer.info.programs?.length).toBe(programs);
      post.setNight(1);
      post.setSpeedBlur(1, 1, .5, .5);
      snapshot();
      post.setQuality('low');
      post.setCamera(new T.OrthographicCamera(-2, 2, 2, -2, .1, 10));
      renderer.setDrawingBufferSize(160, 90, .8);
      post.setSize(160, 90, .8);
      expect(snapshot().length).toBe(128 * 4);
      expect(post['animePass'].uniforms['ortho'].value).toBeTrue();
      expect(post['animePass'].uniforms['night'].value).toBe(1);
      expect(gl.getError()).toBe(0);
      expect(errors).not.toHaveBeenCalled();
    } finally {
      post.dispose();
      box.geometry.dispose();
      box.material.dispose();
      renderer.dispose();
    }
  });

  it('unsets the material flag and restores the output even on an interrupted frame', () => {
    const renderer = new T.WebGLRenderer();
    const post = new PostProcessingService();
    post.init(renderer, new T.Scene(), new T.PerspectiveCamera());
    post.visualStyle.set('anime');
    spyOn(post['composer'], 'render').and.callFake(() => {
      expect(animeCoat.value).toBeTrue();
      expect(post['outputPass']?.enabled).toBeFalse();
      throw new Error('interrupted');
    });
    try {
      expect(() => post.render(.016)).toThrowError('interrupted');
      expect(animeCoat.value).toBeFalse();
      expect(post['outputPass']?.enabled).toBeTrue();
      expect(post['animePass'].enabled).toBeFalse();
    } finally {
      post.dispose();
      renderer.dispose();
    }
  });
});
