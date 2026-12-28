import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { guardBloomInput, PostProcessingService } from '../post-processing.service';

describe('PostProcessingService shader warmup', () => {
  it('compiles in the drive scene and restores the output before waiting on the GPU', async () => {
    const post = new PostProcessingService();
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const fleet = new THREE.Group();
    const previous = new THREE.WebGLRenderTarget(1, 1);
    let output: THREE.WebGLRenderTarget | null = previous;
    let finish!: (root: THREE.Object3D) => void;
    const pending = new Promise<THREE.Object3D>(resolve => { finish = resolve; });
    const shader = { program: {}, usedTimes: 1, getUniforms: jasmine.createSpy(), getAttributes: jasmine.createSpy() };
    const programs: typeof shader[] = [];
    const compileAsync = jasmine.createSpy('compileAsync').and.callFake(() => {
      expect(output).toBe(post['composer'].readBuffer);
      programs.push(shader);
      return pending;
    });
    const renderer = {
      info: { programs },
      getSize: (size: THREE.Vector2) => size.set(320, 180),
      getPixelRatio: () => 1,
      getRenderTarget: () => output,
      setRenderTarget: (target: THREE.WebGLRenderTarget | null) => { output = target; },
      compileAsync,
    } as unknown as THREE.WebGLRenderer;
    post.init(renderer, scene, camera);
    const ready = post.precompile(fleet, camera);
    expect(compileAsync).toHaveBeenCalledOnceWith(fleet, camera, scene);
    expect(output).toBe(previous);
    expect(shader.getUniforms).not.toHaveBeenCalled();
    finish(fleet);
    await ready;
    expect(shader.getUniforms).toHaveBeenCalledTimes(1);
    expect(shader.getAttributes).toHaveBeenCalledTimes(1);
    // One more user than its materials, so unloading them never frees it.
    expect(shader.usedTimes).toBe(2);
    post.dispose();
    previous.dispose();
  });
});

describe('PostProcessingService sizing', () => {
  it('keeps scene depth for anime and omits it from bloom intermediates after resizing', () => {
    const renderer = {
      getSize: (size: THREE.Vector2) => size.set(1920, 1080),
      getPixelRatio: () => 1,
    } as THREE.WebGLRenderer;
    const post = new PostProcessingService();
    post.init(renderer, new THREE.Scene(), new THREE.OrthographicCamera());
    const bloom = post['bloomPass'], composer = post['composer'];
    const check = () => {
      for (const target of [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) {
        expect(target.depthBuffer).toBeFalse();
        expect(target.texture.type).toBe(THREE.HalfFloatType);
      }
      for (const target of [composer.readBuffer, composer.writeBuffer]) {
        expect(target.depthBuffer).toBeTrue();
        expect(target.depthTexture).toBeTruthy();
      }
    };
    check();
    post.setSize(1920, 1080, .75);
    check();
    post.dispose();
  });

  it('keeps SMAA at buffer resolution and bloom at half the buffer size', () => {
    const renderer = {
      getSize: (size: THREE.Vector2) => size.set(1920, 1080),
      getPixelRatio: () => 0.75,
    } as THREE.WebGLRenderer;
    const post = new PostProcessingService();
    post.init(renderer, new THREE.Scene(), new THREE.OrthographicCamera());
    const smaa = spyOn(post['smaaPass'], 'setSize').and.callThrough();
    const bloom = spyOn(post['bloomPass'], 'setSize').and.callThrough();
    const target = post['composer'].renderTarget1;
    expect([target.width, target.height]).toEqual([1440, 810]);
    for (const [width, height, ratio] of [[1920, 1080, 0.75], [1366, 768, 0.85], [960, 540, 2]]) {
      post.setSize(width, height, ratio);
      const w = Math.floor(width * ratio), h = Math.floor(height * ratio);
      expect([target.width, target.height]).toEqual([w, h]);
      expect(smaa.calls.mostRecent().args).toEqual([w, h]);
      expect(bloom.calls.mostRecent().args).toEqual([w / 2, h / 2]);
    }
    post.dispose();
  });
});

describe('guardBloomInput', () => {
  it('still finds the texel read in the bloom high-pass shader', () => {
    const pass = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.15, 0.4, 1.9);
    guardBloomInput(pass);
    expect(pass.materialHighPassFilter.fragmentShader).toContain('isnan( texel )');
    pass.dispose();
  });
});
