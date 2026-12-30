import { signal } from '@angular/core';
import { Vector3 } from 'three';
import { BatchCuller } from '../city/batch-cull';
import { PostProcessingService } from '../post-processing.service';
import { CameraRig } from './camera-rig';
import { renderOrigin } from './render-origin';
import { ThirdPersonCamera } from './third-person-camera';
import { MountainCamera, minimumDriveElevation } from './mountain-camera';

describe('Drive camera ground coverage', () => {
  it('keeps distant corners within range throughout zoom and camera transitions', () => {
    for (const distance of [72, 220]) {
      for (const aspect of [0.6, 1, 16 / 9, 3.5]) {
        for (const zoom of [8, 18, 32]) {
          const height = Math.min(zoom, 54 / aspect);
          const top = height * 1.26;
          const right = height * aspect;
          const angle = minimumDriveElevation(distance, top, right, 135);
          const scale = 1 / (1 - top / (distance * Math.tan(angle)));
          const reach = Math.hypot(scale * right, scale * top / Math.sin(angle));
          expect(reach).toBeLessThanOrEqual(135);
          expect(reach).toBeGreaterThan(133);
        }
      }
    }
  });
});

class TestRig extends CameraRig {
  readonly post = jasmine.createSpyObj<PostProcessingService>('post', ['setCamera', 'setSpeedBlur', 'pixelArt']);
  readonly batchCull = jasmine.createSpyObj<BatchCuller>('batch', ['releaseView']);
  protected readonly gameState = { speedBlur: signal(true) };
  protected pixelRatio(): number { return 1; }

  start(): void {
    this.initCamera();
    this.toggleDriveCamera();
  }

  topRay(): number {
    this.followPlayer(6, 7908.1, -48815.2, 0, 0, false, 0, 967.7, 967.7);
    const camera = this.activeCamera;
    const car = new Vector3(7908.1 - renderOrigin.x, 968.7, -48815.2 - renderOrigin.z).project(camera);
    expect(Math.abs(car.x)).toBeLessThan(1);
    expect(Math.abs(car.y)).toBeLessThan(1);
    return new Vector3(0, 1, 0).unproject(camera).sub(camera.position).normalize().y;
  }
}

describe('Manual drive camera in Capivari', () => {
  it('limits how close the wheel gets in perspective, even after zooming in on the isometric view', () => {
    const rig = new TestRig(), canvas = document.createElement('canvas');
    rig['bindCameraControls'](canvas);
    rig.start();
    rig.toggleDriveCamera();
    rig.toggleDriveCamera();
    const wheelIn = () => canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -5000 }));
    wheelIn();
    rig.topRay();
    expect(rig.userZoomMult).toBeCloseTo(0.3);
    rig.toggleDriveCamera();
    rig.topRay();
    expect(rig.userZoomMult).toBeCloseTo(0.6);
    wheelIn();
    rig.topRay();
    expect(rig.userZoomMult).toBeCloseTo(0.6);
  });

  it('cycles through perspective and third person back to the original isometric view', () => {
    const rig = new TestRig();
    rig.isoYaw = .7;
    rig.start();
    const iso = rig.activeCamera;
    for (let cycle = 0; cycle < 2; cycle++) {
      rig.topRay();
      expect(rig.activeCamera).toBeInstanceOf(MountainCamera);
      expect(rig.mountainCameraExperiment()).toBeTrue();
      rig.toggleDriveCamera();
      rig.topRay();
      expect(rig.activeCamera).toBeInstanceOf(ThirdPersonCamera);
      expect(rig.mountainCameraExperiment()).toBeFalse();
      rig.toggleDriveCamera();
      rig.topRay();
      expect(rig.activeCamera).toBe(iso);
      expect(rig.isoYaw).toBeCloseTo(.7);
      if (!cycle) rig.toggleDriveCamera();
    }
  });

  it('keeps the last drawn view for spawning while every camera turns', () => {
    const rig = new TestRig();
    rig.start();
    for (const view of [0, 1, 2] as const) {
      rig.setDriveCamera(view);
      rig.topRay();
      rig['spawnViewReady'] = true;
      rig['rotateCamera'](0.02, 0.01);
      expect(rig.spawnCamera).toBe(rig.activeCamera);
    }
    rig.setDriveCamera(0);
    expect(rig.spawnCamera).toBeNull();
  });

  it('reveals the sky only past the original tilt range and restores follow mode', () => {
    const rig = new TestRig();
    rig.start();
    expect(rig.topRay()).toBeLessThan(0);
    rig['rotateCamera'](0, -0.54);
    expect(rig.topRay()).toBeLessThan(0);
    rig['rotateCamera'](0, -1);
    expect(rig.topRay()).toBeGreaterThan(0);
    rig.mountainCameraFollow.set(true);
    expect(rig.topRay()).toBeLessThan(0);
  });
});
