import * as THREE from 'three';
import { tireSmoke } from '../game/dev-trials';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { headlessSuspension } from '../suspension-physics';
import { ParticleFx } from './particle-fx';
import { tireMarkMaterial } from './tire-mark-material';

describe('drift marks', () => {
  it('places each track above its surface and switches from rubber to soil per wheel', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { quad: new THREE.PlaneGeometry() }, mat: { tireMark: tireMarkMaterial() } });
    fx.setMarkCount(4);
    spyOn(fx, 'smoke');
    const surface = (x: number) => ({ y: x < 0 ? 0.2 : 0.23, grass: x >= 0 });
    fx.wheelMarks(0, 0, 0, 2, 2, surface);
    fx.wheelMarks(0.2, 1, 0, 2, 2, surface);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    const color = new THREE.Color();
    for (let i = 0; i < 4; i++) {
      mesh.getMatrixAt(i, matrix);
      mesh.getColorAt(i, color);
      expect(matrix.elements[13]).toBeCloseTo((i % 2 ? 0.23 : 0.2) + 0.045);
      expect(color.getHex()).toBe(i % 2 ? 0x925932 : 0x1b1918);
      expect(matrix.elements[4] / matrix.elements[6]).toBeCloseTo(0.2);
    }
  });

  it('breaks the mark on a lifted tyre and waits for ground travel to resume smoke', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { quad: new THREE.PlaneGeometry() }, mat: { tireMark: tireMarkMaterial() } });
    fx.setMarkCount(16);
    const rig = headlessSuspension.mount(new Vehicle('player', 'bavarian', 0));
    const wheel = rig.wheels[0];
    spyOn(Math, 'random').and.returnValue(.1);
    const smoke = spyOn(fx, 'smoke');
    const mark = spyOn(scene.children[0] as THREE.InstancedMesh, 'setMatrixAt');
    const move = (z: number) => fx.wheelMarks(0, z, 0, 2, 2, () => ({ y: 0, grass: false }), rig);
    move(0);
    wheel.normalForce = 0;
    move(1);
    expect(mark).toHaveBeenCalledTimes(3);
    wheel.normalForce = wheel.setup.staticLoad;
    move(2);
    expect(mark).toHaveBeenCalledTimes(6);
    expect(smoke).toHaveBeenCalledTimes(6);
    move(3);
    expect(mark).toHaveBeenCalledTimes(10);
    expect(smoke).toHaveBeenCalledTimes(10);
  });

  it('smokes only the driven tyres of a launch, even before the car moves', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { quad: new THREE.PlaneGeometry() }, mat: { tireMark: tireMarkMaterial() } });
    fx.setMarkCount(16);
    const smoke = spyOn(fx, 'smoke');
    const spin = () => fx.wheelMarks(0, 0, 0, 2, 2, () => ({ y: 0, grass: false }), undefined, front => !front);
    fx.update(.05);
    spin();
    spin();
    expect(smoke).toHaveBeenCalledTimes(2);
    expect(smoke.calls.allArgs().every(([, z]) => z === -1)).toBeTrue();
  });

  it('aligns marks and smoke with the slope under each wheel in Campos', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { quad: new THREE.PlaneGeometry() }, mat: { tireMark: tireMarkMaterial() } });
    fx.setMarkCount(4);
    fx.fxY = 982;
    spyOn(Math, 'random').and.returnValue(.1);
    const smoke = spyOn(fx, 'smoke');
    const surface = (_x: number, z: number) => ({ y: 982 + z*.1, grass: false });
    fx.wheelMarks(0, -45000, 0, 2, 2, (x,z) => surface(x,z+45000));
    fx.wheelMarks(0, -44998, 0, 2, 2, (x,z) => surface(x,z+45000));
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    for (let i=0; i<4; i++) {
      mesh.getMatrixAt(i, matrix);
      expect(matrix.elements[13]).toBeCloseTo(982.045 + (i < 2 ? .2 : 0),3);
      expect(matrix.elements[5]/matrix.elements[6]).toBeCloseTo(.1,4);
      expect(smoke.calls.argsFor(i)[3]).toBeCloseTo(982 + (i < 2 ? .3 : .1),3);
    }
  });
});

describe('Vehicle effects on slopes', () => {
  afterEach(() => tireSmoke.set(true));

  it('emits flames and tire smoke from the wheel surface independently of the global effect height', () => {
    tireSmoke.set(false);
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { spark: new THREE.BoxGeometry() }, mat: {} });
    fx.init();
    fx.fxY = 22;
    spyOn(Math, 'random').and.returnValue(.1);
    fx.fluxFlames(1,.1,2,0,982);
    fx.smoke(-1,2,1,981.9);
    fx.update(0);
    const m = new THREE.Matrix4();
    (scene.children[0] as THREE.InstancedMesh).getMatrixAt(0,m);
    expect(m.elements[13]).toBeCloseTo(982.15,3);
    (scene.children[1] as THREE.InstancedMesh).getMatrixAt(0,m);
    expect(m.elements[13]).toBeCloseTo(982.08,3);
    expect(fx.fxY).toBe(22);
  });

  it('fits both edges of each skid to the cross-slope', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { quad: new THREE.PlaneGeometry() }, mat: { tireMark: tireMarkMaterial() } });
    fx.setMarkCount(4);
    const surface = (x: number, z: number) => ({ y: 12 + .21 * x - .14 * z, grass: false });
    fx.wheelMarks(0, 0, 0, 2, 2, surface);
    fx.wheelMarks(.4, 1, 0, 2, 2, surface);
    const mesh = scene.children[0] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    for (let i = 0; i < 4; i++) {
      mesh.getMatrixAt(i, m);
      for (const x of [-.5,.5]) for (const y of [-.5,.5]) {
        const point = new THREE.Vector3(x,y,0).applyMatrix4(m);
        expect(point.y - surface(point.x,point.z).y).toBeCloseTo(.045, 4);
      }
    }
  });

  it('keeps engine smoke low, batches flames and clears the plume on reset', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { spark: new THREE.BoxGeometry() }, mat: {} });
    fx.init();
    fx.fxY = 120;
    fx.engineSmoke(0, 1, 0);
    fx.update(.45);
    const mesh = scene.children[1] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(0, m);
    expect(m.elements[13]).toBeGreaterThan(121);
    expect(m.elements[13]).toBeLessThan(122);
    fx.engineSmoke(0, 1, 0, true);
    fx.update(.016);
    expect(mesh.count).toBeGreaterThan(1);
    fx.reset();
    expect(mesh.count).toBe(0);
  });
});

describe('Nitro smoke', () => {
  it('starts behind the tilted tip, expands and dissipates without leaving solid particles', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { spark: new THREE.BoxGeometry() }, mat: {} });
    fx.init();
    spyOn(Math, 'random').and.returnValue(.5);
    fx.fxY = 62;
    fx.nitroSmoke(4, 61.9, 8, new THREE.Vector3(0,.1,-1).normalize(), 10);
    fx.update(.016);
    const mesh = scene.children[1] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(0, m);
    expect(m.elements[13]).toBeGreaterThan(61.9);
    expect(m.elements[13]).toBeLessThan(62.1);
    expect(m.elements[14]).toBeLessThan(8);
    const sizes = mesh.geometry.getAttribute('plume');
    const width = sizes.getX(0);
    fx.update(.2);
    expect(sizes.getX(0)).toBeGreaterThan(width);
    fx.update(.5);
    expect(mesh.count).toBe(0);
    expect((scene.children[0] as THREE.InstancedMesh).count).toBe(0);
  });
});

describe('Collision particles', () => {
  it('leaves a dissipating smoke plume after the ignition flash', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { spark: new THREE.BoxGeometry(.45, .45, .45) }, mat: {} });
    fx.init();
    fx.explosion(0, 0, 0xff2b2b, 30);
    const solids = scene.children[0] as THREE.InstancedMesh;
    const plume = scene.children[1] as THREE.InstancedMesh;
    fx.update(.04);
    expect(plume.count).toBeGreaterThan(solids.count);
    fx.update(.6);
    expect(solids.count).toBe(0);
    expect(plume.count).toBeGreaterThan(0);
    fx.update(1);
    expect(plume.count).toBe(0);
  });

  it('streams sparks behind a car grinding along a wall, off the wall and never into the road', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { spark: new THREE.BoxGeometry(.45, .45, .45) }, mat: {} });
    fx.init();
    const solids = scene.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4();
    // The car runs along +z with the wall on its +x side.
    const site = { x: 5, z: 8, floor: 100, nx: -1, nz: 0, speed: 25, slide: -25, wall: true, grind: 2 };
    let z = 8, most = 0;
    for (let i = 0; i < 60; i++) {
      fx.impact({ ...site, z });
      z += 25 / 60;
      fx.update(1 / 60);
      most = Math.max(most, solids.count);
    }
    expect(most).toBeGreaterThan(40);
    expect(most).toBeLessThan(CONFIG.MAX_PARTICLES);
    let behind = 0;
    for (let i = 0; i < solids.count; i++) {
      solids.getMatrixAt(i, m);
      expect(m.elements[12]).toBeLessThan(site.x);
      expect(m.elements[13]).toBeGreaterThan(site.floor);
      if (m.elements[14] < z) behind++;
    }
    expect(behind / solids.count).toBeGreaterThan(.8);
  });

  it('emits low streaks and chips away from the wall at road elevation and recycles their shapes', () => {
    const scene = new THREE.Scene();
    const fx = new ParticleFx({ scene: () => scene, geo: { spark: new THREE.BoxGeometry(.45, .45, .45) }, mat: {} });
    fx.init();
    const solids = scene.children[0] as THREE.InstancedMesh;
    const dust = scene.children[1] as THREE.InstancedMesh;
    const site = { x: 5, z: 8, floor: 982, nx: -1, nz: 0, speed: 1, slide: 18, wall: true };
    fx.impact(site);
    fx.update(.01);
    expect(solids.count + dust.count).toBe(0);
    fx.impact({ ...site, speed: 25 });
    fx.update(.04);
    expect(solids.count).toBeGreaterThan(0);
    expect(dust.count).toBeGreaterThan(0);
    const m = new THREE.Matrix4(), scale = new THREE.Vector3();
    for (let i = 0; i < solids.count; i++) {
      solids.getMatrixAt(i, m);
      expect(m.elements[12]).toBeLessThan(site.x);
      expect(m.elements[13]).toBeGreaterThan(site.floor);
      expect(m.elements[13]).toBeLessThan(site.floor + 1);
      scale.setFromMatrixScale(m);
      expect(scale.y).toBeLessThan(.03);
    }
    fx.update(2);
    expect(solids.count + dust.count).toBe(0);
    fx.pickupBurst(0, 0, 0xffffff);
    fx.update(.01);
    solids.getMatrixAt(0, m);
    scale.setFromMatrixScale(m);
    expect(scale.x).toBeCloseTo(scale.y, 6);
    expect(scale.y).toBeCloseTo(scale.z, 6);
  });
});
