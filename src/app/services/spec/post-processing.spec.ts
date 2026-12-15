import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { guardBloomInput, PostProcessingService } from '../post-processing.service';

describe('PostProcessingService sizing', () => {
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
