import * as THREE from 'three';
import { BatchCuller } from '../city/batch-cull';
import { PostProcessingService } from '../post-processing.service';
import { CameraRig } from './camera-rig';

class DriveCamera extends CameraRig {
  readonly post = new PostProcessingService();
  readonly batchCull = new BatchCuller();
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
  it('ramps above 100 km/h, reserves extra intensity for nitro and skips low quality', () => {
    const camera = new DriveCamera();
    try {
      expect(camera.drive(100)).toBe(0);
      const mid = camera.drive(140);
      const full = camera.drive(180);
      expect(mid).toBeGreaterThan(0);
      expect(mid).toBeCloseTo(full / 2);
      expect(camera.drive(240)).toBe(full);
      camera.setNitro(true);
      expect(camera.drive(180)).toBeGreaterThan(full);
      expect(camera.drive(180, true)).toBe(0);
      camera.post.setQuality('low');
      expect(camera.drive(180)).toBe(0);
    } finally {
      camera.post.dispose();
    }
  });
});
