import { signal } from '@angular/core';
import * as T from 'three';
import { VEHICLE_SPECS } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { BatchCuller } from '../city/batch-cull';
import { PostProcessingService } from '../post-processing.service';
import { CameraRig } from './camera-rig';
import { HoodCamera, HoodCar } from './hood-camera';
import { ThirdPersonCamera } from './third-person-camera';
import { HOOD_SHINE, playerShine } from './anime-coat';

const FRAME = 1 / 60;

/** A hood in front of a cabin whose flat windscreen stands at `glassZ`. */
function boxCar(type: VehicleType, glassZ: number): HoodCar {
  const spec = VEHICLE_SPECS[type];
  const mesh = new T.Group(), chassisPivot = new T.Group(), body = new T.Group();
  const box = (height: number, back: number, front: number) => {
    const part = new T.Mesh(new T.BoxGeometry(spec.wid, height, front - back));
    part.position.set(0, height / 2 - 0.3, (front + back) / 2);
    body.add(part);
  };
  box(spec.hgt * 0.65, -spec.len / 2, spec.len / 2);
  box(spec.hgt, -spec.len / 2, glassZ);
  chassisPivot.position.y = 0.3;
  chassisPivot.add(body);
  mesh.add(chassisPivot);
  return { mesh, body, chassisPivot, spec };
}

function drive(camera: HoodCamera, car: HoodCar, frames: number, vx: number, vz: number): void {
  for (let i = 0; i < frames; i++) camera.follow(car, vx, vz, FRAME, false);
  camera.updateMatrixWorld();
}

describe('Hood camera', () => {
  it('sits outside the windscreen, over the hood, and looks where the car points', () => {
    for (const heading of [0, 1.2, -2.6]) {
      const car = boxCar('sedan', 0.6), camera = new HoodCamera(16 / 9);
      car.mesh.position.set(40, 7, -90);
      car.mesh.rotation.y = heading;
      drive(camera, car, 2, 0, 0);
      const local = car.mesh.worldToLocal(camera.position.clone());
      expect(local.z).toBeGreaterThan(0.7);
      expect(local.z).toBeLessThan(car.spec.len / 2);
      expect(local.y).toBeGreaterThan(car.spec.hgt * 0.65);
      const view = camera.getWorldDirection(new T.Vector3());
      expect(view.x).toBeCloseTo(Math.sin(heading) * Math.cos(0.03), 2);
      expect(view.z).toBeCloseTo(Math.cos(heading) * Math.cos(0.03), 2);
    }
  });

  it('moves ahead of the flat face of a bus and stays at driver height', () => {
    const car = boxCar('bus', VEHICLE_SPECS.bus.len / 2), camera = new HoodCamera(16 / 9);
    drive(camera, car, 2, 0, 0);
    expect(camera.position.z).toBeGreaterThan(car.spec.len / 2);
    expect(camera.position.y).toBeCloseTo(2.2, 1);
  });

  it('follows the road slope, keeps the horizon free of body sway and turns gently toward a slide', () => {
    const car = boxCar('sedan', 0.6), camera = new HoodCamera(16 / 9);
    car.mesh.rotation.set(0.1, 0, 0.05, 'YXZ');
    car.chassisPivot!.rotation.set(0.05, 0, 0.04);
    drive(camera, car, 180, 0, 0);
    expect(camera.rotation.x).toBeCloseTo(-0.03 - 0.1, 3);
    expect(camera.rotation.z).toBeCloseTo(-0.05, 3);
    car.mesh.rotation.set(0, 0, 0);
    drive(camera, car, 240, 10, 20);
    const side = camera.getWorldDirection(new T.Vector3()).x;
    expect(side).toBeGreaterThan(0.06);
    expect(side).toBeLessThan(0.15);
  });

  it('holds the hood still on screen while the suspension works', () => {
    const car = boxCar('sedan', 0.6), camera = new HoodCamera(16 / 9);
    drive(camera, car, 2, 0, 20);
    const seat = car.chassisPivot!.worldToLocal(camera.position.clone());
    car.mesh.position.set(3, 0.4, 9);
    car.chassisPivot!.position.y += 0.07;
    car.chassisPivot!.rotation.set(-0.04, 0, 0.03);
    drive(camera, car, 1, 0, 20);
    expect(car.chassisPivot!.worldToLocal(camera.position.clone()).distanceTo(seat)).toBeLessThan(1e-6);
  });

  it('eases into a sharp turn, stays close behind it and settles on the new heading', () => {
    const car = boxCar('sedan', 0.6), camera = new HoodCamera(16 / 9);
    const lag = () => car.mesh.rotation.y - Math.atan2(camera.getWorldDirection(new T.Vector3()).x, camera.getWorldDirection(new T.Vector3()).z);
    drive(camera, car, 2, 0, 0);
    let first = 0, widest = 0;
    for (let i = 0; i < 60; i++) {
      car.mesh.rotation.y += 1.2 * FRAME;
      drive(camera, car, 1, 0, 0);
      if (i === 2) first = car.mesh.rotation.y - lag();
      widest = Math.max(widest, lag());
    }
    expect(first).toBeLessThan(0.01);
    expect(widest).toBeGreaterThan(0.1);
    expect(widest).toBeLessThan(0.2);
    drive(camera, car, 180, 0, 0);
    expect(lag()).toBeCloseTo(0, 3);
  });

  it('returns to the road after a glance once the car is moving', () => {
    const car = boxCar('sedan', 0.6), camera = new HoodCamera(16 / 9);
    camera.follow(car, 0, 20, FRAME, false);
    camera.orbit(0.8);
    drive(camera, car, 30, 0, 20);
    expect(camera.getWorldDirection(new T.Vector3()).x).toBeLessThan(-0.6);
    drive(camera, car, 240, 0, 20);
    expect(camera.getWorldDirection(new T.Vector3()).x).toBeCloseTo(0, 1);
  });
});

class HoodRig extends CameraRig {
  readonly post = jasmine.createSpyObj<PostProcessingService>('post', ['setCamera', 'setSpeedBlur', 'pixelArt']);
  readonly batchCull = jasmine.createSpyObj<BatchCuller>('batch', ['releaseView']);
  protected readonly gameState = { speedBlur: signal(true) };
  protected pixelRatio(): number { return 1; }

  constructor() {
    super();
    this.initCamera();
  }

  frame(car: HoodCar, onFoot = false, menu = false): T.Camera {
    this.followPlayer(FRAME, 0, 0, 0, 0, onFoot, 0, 0, 0, menu, car);
    return this.activeCamera;
  }
}

describe('Hood view on key 4', () => {
  it('switches with the other views and falls back to third person on foot', () => {
    const rig = new HoodRig(), car = boxCar('sedan', 0.6);
    const iso = rig.frame(car);
    rig.setDriveCamera(3);
    expect(rig.frame(car)).toBeInstanceOf(HoodCamera);
    expect(playerShine.value).toBe(HOOD_SHINE);
    expect(rig.frame(car, true)).toBeInstanceOf(ThirdPersonCamera);
    expect(playerShine.value).toBe(1);
    expect(rig.frame(car)).toBeInstanceOf(HoodCamera);
    rig.setDriveCamera(2);
    expect(rig.frame(car)).toBeInstanceOf(ThirdPersonCamera);
    rig.setDriveCamera(3);
    rig.frame(car);
    rig.setDriveCamera(0);
    expect(rig.frame(car)).toBe(iso);
    rig.setDriveCamera(3);
    rig.frame(car);
    rig.toggleDriveCamera();
    expect(rig.frame(car)).toBe(iso);
  });
});
