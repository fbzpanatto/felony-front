import * as THREE from 'three';
import { PostProcessingService } from '../post-processing.service';
import { PixelArtPass, pixelScale } from './pixel-art';

describe('Pixel Art 3D', () => {
  it('uses integer blocks and keeps the same detail at 720p and 1080p', () => {
    expect(pixelScale(1280, 720)).toBe(2);
    expect(pixelScale(1920, 1080)).toBe(3);
    expect(pixelScale(1080, 1920)).toBe(3);
  });

  it('holds the orthographic grid still and compensates the remaining motion in the blit', () => {
    const camera = new THREE.OrthographicCamera(-320, 320, 180, -180, .1, 100);
    const scene = new THREE.Scene();
    const pass = new PixelArtPass();
    const positions: number[] = [];
    const offsets: number[] = [];
    const renderer = {
      domElement: { width: 1280, height: 720 },
      getRenderTarget: () => null,
      setRenderTarget: () => {},
      render: (object: THREE.Object3D) => {
        if (object === scene) positions.push(new THREE.Vector3().project(camera).x);
        else offsets.push(pass['crop'].z * pass['target'].width);
      },
    } as unknown as THREE.WebGLRenderer;
    for (const x of [0, .25, .75]) {
      camera.position.set(x, 0, 10);
      pass.render(renderer, scene, camera);
    }
    expect(positions[1]).toBeCloseTo(positions[0], 7);
    expect(positions[2] - positions[0]).toBeCloseTo(-2 / 642, 7);
    expect(offsets[1] - offsets[0]).toBeCloseTo(.25, 7);
    expect(offsets[2] - offsets[0]).toBeCloseTo(-.25, 7);
    pass.dispose();
  });

  it('restores the Y lens and renderer target even if the scene throws', () => {
    const camera = new THREE.PerspectiveCamera(40, 16 / 9, .5, 2000);
    camera.setViewOffset(16, 9, 0, -.5, 16, 9);
    const original = camera.projectionMatrix.clone();
    const inverse = camera.projectionMatrixInverse.clone();
    const previous = new THREE.WebGLRenderTarget();
    const renderer = {
      domElement: { width: 1365, height: 767 },
      getRenderTarget: () => previous,
      setRenderTarget: jasmine.createSpy(),
      render: () => { throw new Error('interrupted'); },
    } as unknown as THREE.WebGLRenderer;
    const pass = new PixelArtPass();
    expect(() => pass.render(renderer, new THREE.Scene(), camera)).toThrowError('interrupted');
    expect(camera.projectionMatrix.equals(original)).toBeTrue();
    expect(camera.projectionMatrixInverse.equals(inverse)).toBeTrue();
    expect(renderer.setRenderTarget).toHaveBeenCalledWith(previous);
    pass.dispose();
    previous.dispose();
  });

  it('reuses the target, responds to resize and returns to the original pipeline', () => {
    const renderer = new THREE.WebGLRenderer();
    const post = new PostProcessingService();
    renderer.setSize(96, 54);
    post.init(renderer, new THREE.Scene(), new THREE.OrthographicCamera());
    const regular = spyOn(post['composer'], 'render');
    try {
      expect(post.pixelArt()).toBeFalse();
      expect(post['pixels']).toBeUndefined();
      post.pixelArt.set(true);
      post.render(.016);
      const target = post['pixels']!['target'];
      expect(target.width).toBe(50);
      expect(target.texture.magFilter).toBe(THREE.NearestFilter);
      post.pixelArt.set(false);
      post.render(.016);
      expect(regular).toHaveBeenCalledTimes(1);
      renderer.setSize(128, 72);
      post.setCamera(new THREE.PerspectiveCamera());
      post.pixelArt.set(true);
      post.render(.016);
      expect(post['pixels']!['target']).toBe(target);
      expect(target.width).toBe(66);
      expect(renderer.getContext().getError()).toBe(0);
    } finally {
      post.dispose();
      renderer.dispose();
    }
  });
});
