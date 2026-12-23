import { signal } from '@angular/core';
import * as T from 'three';
import { VEHICLE_SPECS } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { BatchCuller } from '../city/batch-cull';
import { PostProcessingService } from '../post-processing.service';
import { engineDial } from '../powertrain.service';
import { cabinOf } from '../vehicles/cockpit/cabins';
import { CameraRig } from './camera-rig';
import { CockpitCamera } from './cockpit-camera';
import { HOOD_SHINE, playerShine } from './anime-coat';
import { HoodCar } from './hood-camera';

const TRIANGLE_CAP = 30_000;

function glbCar(type: VehicleType): HoodCar & { type: VehicleType; steer: number } {
  const spec = VEHICLE_SPECS[type];
  const mesh = new T.Group(), chassisPivot = new T.Group(), body = new T.Group();
  const shell = new T.Mesh(new T.BoxGeometry(spec.wid, spec.hgt, spec.len)), glass = new T.Mesh(new T.PlaneGeometry());
  shell.position.y = spec.hgt / 2;
  glass.name = 'glb_glass';
  chassisPivot.position.y = 0.36;
  body.position.y = -0.36;
  body.add(shell, glass);
  chassisPivot.add(body);
  mesh.add(chassisPivot);
  return { mesh, body, chassisPivot, spec, type, steer: 0 };
}

class Rig extends CameraRig {
  readonly post = jasmine.createSpyObj<PostProcessingService>('post', ['setCamera', 'setSpeedBlur']);
  readonly batchCull = jasmine.createSpyObj<BatchCuller>('batch', ['releaseView']);
  protected readonly gameState = { speedBlur: signal(true) };
  protected pixelRatio(): number { return 1; }

  constructor() {
    super();
    this.initCamera();
  }

  frame(car: HoodCar, onFoot = false, vz = 0): T.Camera {
    this.followPlayer(1 / 60, 0, 0, 0, vz, onFoot, 0, 0, 0, false, car);
    return this.activeCamera;
  }
}

const glassOf = (car: HoodCar) => car.body.getObjectByName('glb_glass')!;
const drawn = (car: HoodCar) => glassOf(car).layers.test(new T.PerspectiveCamera().layers);

describe('Cockpit view on key 5', () => {
  const cabin = cabinOf('bavarian')!;

  it('sits the driver in the cabin and gives the car back on every way out', () => {
    const rig = new Rig(), car = glbCar('bavarian');
    car.mesh.position.set(30, 4, -80);
    car.mesh.rotation.y = 1.1;
    const parts = car.body.children.length;
    const inside = () => cabin.root.parent === car.chassisPivot && !drawn(car);

    rig.setDriveCamera(4);
    const camera = rig.frame(car);
    expect(camera).toBeInstanceOf(CockpitCamera);
    expect(inside()).toBeTrue();
    expect(car.body.children.length).toBe(parts);
    expect(car.mesh.worldToLocal(camera.position.clone()).distanceTo(cabin.eye)).toBeLessThan(1e-4);
    expect(playerShine.value).toBe(HOOD_SHINE);

    const outside = (step: () => void) => {
      rig.setDriveCamera(4);
      rig.frame(car);
      expect(inside()).toBeTrue();
      step();
      expect(cabin.root.parent).toBeNull();
      expect(drawn(car)).toBeTrue();
      expect(car.body.children.every(part => part.renderOrder === 0)).toBeTrue();
    };
    for (const view of [0, 1, 2, 3] as const) outside(() => { rig.setDriveCamera(view); rig.frame(car); });
    outside(() => rig.frame(car, true));
    expect(rig.frame(car)).toBe(camera);
  });

  it('moves to the next car and keeps the hood view where there is no interior', () => {
    const rig = new Rig(), first = glbCar('bavarian'), second = glbCar('bavarian'), sedan = glbCar('sedan');
    rig.setDriveCamera(4);
    rig.frame(first);
    rig.frame(second);
    expect(cabin.root.parent).toBe(second.chassisPivot);
    expect(drawn(first)).toBeTrue();
    const camera = rig.frame(sedan);
    expect(cabin.root.parent).toBeNull();
    expect(drawn(sedan)).toBeTrue();
    expect(sedan.mesh.worldToLocal(camera.position.clone()).z).toBeGreaterThan(sedan.spec.len / 2);
  });

  it('turns the wheel with the steering and the needles with speed and revs', () => {
    const rig = new Rig(), car = glbCar('bavarian');
    engineDial.rpm = 0;
    rig.setDriveCamera(4);
    for (let i = 0; i < 60; i++) rig.frame(car);
    const [speed, revs] = [cabin.speedNeedle.rotation.z, cabin.revNeedle.rotation.z];
    car.steer = 0.4;
    engineDial.rpm = 6000;
    for (let i = 0; i < 60; i++) rig.frame(car, false, 40);
    expect(cabin.wheel.rotation.z).toBeGreaterThan(1);
    expect(cabin.speedNeedle.rotation.z).toBeLessThan(speed - 0.5);
    expect(cabin.revNeedle.rotation.z).toBeLessThan(revs - 0.5);
    engineDial.rpm = 0;
  });

  it('is drawn after the car and the opened deck, and before the world it hides', () => {
    const rig = new Rig(), car = glbCar('bavarian'), order: number[] = [];
    rig.setDriveCamera(4);
    rig.frame(car);
    const shell = Math.max(...car.body.children.map(part => part.renderOrder));
    cabin.root.traverse(part => {
      if (part instanceof T.Mesh) order.push(part.renderOrder);
      else expect(part.renderOrder).toBe(0);
    });
    const [deck, ...rest] = order.sort((a, b) => a - b);
    expect(shell).toBeLessThan(deck);
    expect(rest[0]).toBeGreaterThan(deck);
    expect(rest[rest.length - 1]).toBeLessThan(0);
  });

  it('stays light, whole and out of the shadow pass', () => {
    let triangles = 0;
    cabin.root.traverse(part => {
      if (!(part instanceof T.Mesh)) return;
      const geometry: T.BufferGeometry = part.geometry;
      expect(part.castShadow).toBeFalse();
      triangles += (geometry.index ?? geometry.getAttribute('position')).count / 3;
      for (const name of ['position', 'normal']) {
        const values = geometry.getAttribute(name)?.array ?? [];
        expect(Array.from(values).every(Number.isFinite)).toBeTrue();
      }
    });
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    expect(cabinOf('bavarian')).toBe(cabin);
  });
});
