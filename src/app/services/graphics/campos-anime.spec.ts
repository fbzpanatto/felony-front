import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { CAMPOS_TOP, TILE_DEPTH_M, TILE_WIDTH_M } from '../../models/world-descriptor';
import { PostProcessingService } from '../post-processing.service';
import { camposAnime, camposWeight, registerCampos } from './campos-anime';

describe('Campos Anime', () => {
  it('follows the rebased town pack and excludes the highway outside it', () => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    camera.position.set(CAMPOS_TOP.x, 0, CAMPOS_TOP.z);
    expect(camposWeight(scene, camera)).toBe(0);
    registerCampos(scene, (i,j) => i === 0 && j === 0);
    expect(camposWeight(scene, camera)).toBe(1);
    scene.position.z = -CAMPOS_TOP.z;
    camera.position.z = 0;
    expect(camposWeight(scene, camera)).toBe(1);
    camera.position.z = TILE_DEPTH_M / 2 - 48;
    expect(camposWeight(scene, camera)).toBeCloseTo(.5);
    camera.position.z = TILE_DEPTH_M / 2 + 1;
    expect(camposWeight(scene, camera)).toBe(0);
  });

  it('keeps internal seams solid and fades around missing diagonal neighbors', () => {
    const scene = new Scene(), camera = new PerspectiveCamera();
    registerCampos(scene, (i,j) => i === 0 || j === 0);
    camera.position.set(CAMPOS_TOP.x + TILE_WIDTH_M / 2, 0, CAMPOS_TOP.z);
    expect(camposWeight(scene, camera)).toBe(1);
    camera.position.x -= 28.8;
    camera.position.z += TILE_DEPTH_M / 2 - 38.4;
    expect(camposWeight(scene, camera)).toBeCloseTo(.5);
  });

  it('limits the shared uniform to the Anime draw and restores it after an interrupted render', () => {
    const renderer = new WebGLRenderer();
    renderer.setSize(16, 16);
    const scene = new Scene(), camera = new PerspectiveCamera();
    camera.position.set(CAMPOS_TOP.x, 0, CAMPOS_TOP.z);
    registerCampos(scene, () => true);
    const post = new PostProcessingService();
    post.init(renderer, scene, camera);
    const seen: number[] = [];
    scene.onBeforeRender = () => { seen.push(camposAnime.value); };
    try {
      for (const style of ['anime', 'natural', 'pixel', 'anime'] as const) {
        post.visualStyle.set(style);
        post.render(.016);
        expect(seen.pop()).toBe(style === 'anime' ? 1 : 0);
        expect(camposAnime.value).toBe(0);
      }
      spyOn(post['composer'], 'render').and.throwError('interrupted');
      expect(() => post.render(.016)).toThrowError('interrupted');
      expect(camposAnime.value).toBe(0);
    } finally {
      post.dispose();
      renderer.dispose();
    }
  });
});
