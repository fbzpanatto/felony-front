import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { guardBloomInput } from './post-processing.service';

describe('guardBloomInput', () => {
  it('still finds the texel read in the bloom high-pass shader', () => {
    const pass = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.15, 0.4, 1.9);
    guardBloomInput(pass);
    expect(pass.materialHighPassFilter.fragmentShader).toContain('isnan( texel )');
    pass.dispose();
  });
});
