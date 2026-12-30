import { signal } from '@angular/core';
import * as T from 'three';
import { VEHICLE_SPECS } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { PAINT } from '../../models/vehicle-paints';
import { BatchCuller } from '../city/batch-cull';
import { PostProcessingService } from '../post-processing.service';
import { dashInView, dashReadings, engineDial } from '../powertrain.service';
import { ART } from '../vehicles/cockpit/bavarian-art';
import { cabinOf } from '../vehicles/cockpit/cabins';
import { feelDefaults, speedFeel } from '../game/speed-feel';
import { CameraRig } from './camera-rig';
import { CockpitCamera } from './cockpit-camera';
import { HOOD_SHINE, playerShine } from './anime-coat';
import { HoodCar } from './hood-camera';

const TRIANGLE_CAP = 25_000, CORNER_CAP = 22_000;

function glbCar(type: VehicleType): HoodCar & { type: VehicleType; steer: number; color: number } {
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
  return { mesh, body, chassisPivot, spec, type, steer: 0, color: PAINT.red };
}

class Rig extends CameraRig {
  readonly post = jasmine.createSpyObj<PostProcessingService>('post', ['setCamera', 'setSpeedBlur', 'pixelArt']);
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
  // The forces of the speed trial move the head; here the view must hold still.
  beforeEach(() => speedFeel.set({ ...feelDefaults(), on: false }));
  afterEach(() => speedFeel.set(feelDefaults()));

  afterEach(() => {
    dashInView.set(false);
    playerShine.value = 1;
  });

  const cabin = cabinOf('bavarian')!;
  const turn = (part: string) => cabin.root.getObjectByName(part)!.rotation.z;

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
    expect(dashInView()).toBeTrue();

    const outside = (step: () => void) => {
      rig.setDriveCamera(4);
      rig.frame(car);
      expect(inside()).toBeTrue();
      step();
      expect(cabin.root.parent).toBeNull();
      expect(dashInView()).toBeFalse();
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
    const [speed, revs] = [turn('speedNeedle'), turn('revNeedle')];
    car.steer = 0.4;
    engineDial.rpm = 6000;
    for (let i = 0; i < 60; i++) rig.frame(car, false, 40);
    expect(turn('wheel')).toBeGreaterThan(1);
    expect(turn('speedNeedle')).toBeLessThan(speed - 0.5);
    expect(turn('revNeedle')).toBeLessThan(revs - 0.5);
    engineDial.rpm = 0;
  });

  it('cracks the glass and lights the warning with the damage, and clears both after the repair', () => {
    const rig = new Rig(), car = glbCar('bavarian'), part = (name: string) => cabin.root.getObjectByName(name) as T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>;
    const drawnAt = (health: number) => {
      dashReadings.health = health;
      rig.frame(car);
      return [part('cracks').visible, part('warning').visible, part('cracks').material.map!.version] as const;
    };
    rig.setDriveCamera(4);
    const [cracked, warned, whole] = drawnAt(1);
    expect([cracked, warned]).toEqual([false, false]);
    expect(drawnAt(0.6)).toEqual([true, false, whole + 1]);
    expect(drawnAt(0.55)).toEqual([true, false, whole + 1]);
    expect(drawnAt(0.2)).toEqual([true, true, whole + 2]);
    expect(drawnAt(1).slice(0, 2)).toEqual([false, false]);
  });

  it('rattles the cabin around a still eye after a blow', () => {
    class Hit extends Rig {
      blow = 0;
      protected override get shaking(): number { return this.blow; }
    }
    const rig = new Hit(), car = glbCar('bavarian');
    rig.setDriveCamera(4);
    const eye = rig.frame(car).position.clone(), rest = cabin.root.position.clone();
    rig.blow = 1.5;
    expect(rig.frame(car).position.distanceTo(eye)).toBeLessThan(1e-6);
    expect(cabin.root.position.distanceTo(rest)).toBeGreaterThan(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? -1 : 1e-4);
    rig.blow = 0;
    rig.frame(car);
    expect(cabin.root.position.distanceTo(rest)).toBeLessThan(1e-6);
  });

  it('repaints the inside once when the car changes colour', () => {
    const rig = new Rig(), car = glbCar('bavarian'), sheets = new Set<T.CanvasTexture>();
    cabin.root.traverse(part => {
      if (part instanceof T.Mesh && part.material instanceof T.MeshLambertMaterial) sheets.add(part.material.map as T.CanvasTexture);
    });
    const [sheet] = sheets, body = () => [...sheet.image.getContext('2d')!.getImageData(ART.body[0] + 5, ART.body[1] + 5, 1, 1).data];
    rig.setDriveCamera(4);
    rig.frame(car);
    const [red, version] = [body(), sheet.version];
    rig.frame(car);
    expect(sheet.version).toBe(version);
    expect(red[0]).toBeGreaterThan(red[2] + 100);
    car.color = PAINT.blue;
    rig.frame(car);
    expect(body()[2]).toBeGreaterThan(body()[0] + 100);
  });

  it('is drawn before the car, which skips its pixels, and both before the world they hide', () => {
    const rig = new Rig(), car = glbCar('bavarian'), order: number[] = [], [part] = car.body.children as T.Mesh[];
    const { onBeforeRender, onAfterRender } = part, paint = new T.MeshStandardMaterial();
    const draw = (step: 'onBeforeRender' | 'onAfterRender') => (part[step] as (...args: unknown[]) => void)(null, null, null, part.geometry, paint, null);
    rig.setDriveCamera(4);
    rig.frame(car);
    cabin.root.traverse(piece => {
      if (piece instanceof T.Mesh) order.push(piece.renderOrder);
      else expect(piece.renderOrder).toBe(0);
    });
    expect(Math.max(...order)).toBeLessThan(Math.min(...car.body.children.map(piece => piece.renderOrder)));
    expect(Math.max(...car.body.children.map(piece => piece.renderOrder))).toBeLessThan(0);

    draw('onBeforeRender');
    expect([paint.stencilWrite, paint.stencilFunc]).toEqual([true, T.NotEqualStencilFunc]);
    draw('onAfterRender');
    expect([paint.stencilWrite, paint.stencilFunc]).toEqual([false, T.AlwaysStencilFunc]);
    rig.setDriveCamera(0);
    rig.frame(car);
    expect([part.onBeforeRender, part.onAfterRender]).toEqual([onBeforeRender, onAfterRender]);
  });

  it('stays light, whole and out of the shadow pass', () => {
    let triangles = 0, corners = 0;
    cabin.root.traverse(part => {
      if (!(part instanceof T.Mesh)) return;
      const geometry: T.BufferGeometry = part.geometry;
      expect(part.castShadow).toBeFalse();
      triangles += (geometry.index ?? geometry.getAttribute('position')).count / 3;
      corners += geometry.getAttribute('position').count;
      for (const name of ['position', 'normal']) {
        const values = geometry.getAttribute(name)?.array ?? [];
        expect(Array.from(values).every(Number.isFinite)).toBeTrue();
      }
    });
    expect(triangles).toBeLessThan(TRIANGLE_CAP);
    expect(corners).toBeLessThan(CORNER_CAP);
    expect(cabinOf('bavarian')).toBe(cabin);
  });
});
