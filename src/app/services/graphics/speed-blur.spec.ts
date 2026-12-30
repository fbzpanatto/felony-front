import { signal } from '@angular/core';
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { BatchCuller } from '../city/batch-cull';
import { PostProcessingService } from '../post-processing.service';
import { CameraRig } from './camera-rig';
import { SpeedBlurShader } from './post-shaders';
import { SpeedScreen } from './speed-screen';
import { SpeedSense } from './speed-sense';

class DriveCamera extends CameraRig {
  readonly post = new PostProcessingService();
  readonly batchCull = new BatchCuller();
  readonly gameState = { speedBlur: signal(true) };
  protected pixelRatio(): number { return 1; }

  constructor() {
    super();
    this.initCamera();
    this.post.init({
      domElement: { width: 1280, height: 720 },
      getSize: (size: THREE.Vector2) => size.set(1280, 720),
      getPixelRatio: () => 1,
    } as THREE.WebGLRenderer, new THREE.Scene(), this.activeCamera);
  }

  drive(kmh: number, onFoot = false): number {
    this.followPlayer(1, 0, 0, kmh / 3.6, 0, onFoot, 0, 0, 0);
    const pass = this.post['speedBlurPass'];
    return pass.enabled ? pass.uniforms['amount'].value : 0;
  }
}

describe('Speed blur', () => {
  it('spreads details across the car while retaining the full outer streak', () => {
    const renderer = new THREE.WebGLRenderer();
    const width = 1201;
    const row = new Uint8Array(width * 4);
    for (const x of [600, 660, 720]) row[x * 4] = 255;
    // Half of the 27 px outer streak lies on this bright strip.
    row.fill(255, 1187 * 4);
    const texture = new THREE.DataTexture(row, width, 1);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const target = new THREE.WebGLRenderTarget(width, 1);
    const material = new THREE.ShaderMaterial({
      ...SpeedBlurShader, uniforms: THREE.UniformsUtils.clone(SpeedBlurShader.uniforms),
    });
    const quad = new FullScreenQuad(material);
    try {
      material.uniforms['tDiffuse'].value = texture;
      // Four times the top level without nitro: the real streak is too short to measure.
      material.uniforms['amount'].value = 3;
      material.uniforms['aspect'].value = width / 1000;
      renderer.setRenderTarget(target);
      quad.render(renderer);
      const result = new Uint8Array(row.length);
      renderer.readRenderTargetPixels(target, 0, 0, width, 1, result);
      expect(result[600 * 4]).toBeGreaterThan(253);
      expect(result[660 * 4]).toBeGreaterThan(20);
      expect(result[660 * 4]).toBeLessThan(65);
      expect(result[662 * 4]).toBeGreaterThan(40);
      expect(result[664 * 4]).toBeGreaterThan(35);
      expect(result[720 * 4]).toBeLessThan(result[660 * 4]);
      expect(Math.abs(result[1200 * 4] - 128)).toBeLessThan(16);
    } finally {
      quad.dispose();
      material.dispose();
      texture.dispose();
      target.dispose();
      renderer.dispose();
    }
  });

  it('leaves the picture sharp in every view once the player turns the blur off', () => {
    const screen = new SpeedScreen(), camera = new THREE.PerspectiveCamera(), sense = new SpeedSense();
    sense.pace = 1;
    const blur = () => {
      screen.prepare(camera, null, false, true, sense, 0, 16 / 9, 1 / 60, false);
      return screen.uniforms['blur'].value;
    };
    expect(blur()).toBeGreaterThan(0);
    screen.blurs = false;
    expect(blur()).toBe(0);
    screen.dispose();
  });

  it('ramps above 70 km/h, reserves extra intensity for nitro and skips low quality or a disabled setting', () => {
    const camera = new DriveCamera();
    try {
      expect(camera.drive(70)).toBe(0);
      const mid = camera.drive(115);
      const full = camera.drive(160);
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeCloseTo(full / 2);
      expect(camera.drive(240)).toBe(full);
      camera.setNitro(true);
      expect(camera.drive(180)).toBeGreaterThan(full);
      expect(camera.drive(180, true)).toBe(0);
      camera.gameState.speedBlur.set(false);
      expect(camera.drive(180)).toBe(0);
      camera.gameState.speedBlur.set(true);
      expect(camera.drive(180)).toBeGreaterThan(full);
      camera.post.setQuality('low');
      expect(camera.drive(180)).toBe(0);
    } finally {
      camera.post.dispose();
    }
  });
});
