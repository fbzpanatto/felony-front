import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { setPlaceRoad } from '../game/place-support';
import { TrafficHeadlights } from './traffic-headlights';

describe('Traffic headlights', () => {
  let scene: THREE.Scene;
  let lights: TrafficHeadlights;
  const texture = new THREE.Texture();
  const batch = () => scene.getObjectByName('traffic-headlights') as THREE.InstancedMesh;

  function car(distance: number, type: 'moto' | 'sedan' | 'interceptor' = 'sedan'): Vehicle {
    const vehicle = new Vehicle(type === 'interceptor' ? 'police' : 'traffic', type, 0);
    vehicle.mesh = new THREE.Group();
    vehicle.mesh.position.x = distance;
    return vehicle;
  }

  beforeEach(() => {
    scene = new THREE.Scene();
    lights = new TrafficHeadlights();
  });

  afterEach(() => setPlaceRoad(null));

  it('keeps the precompiled batch hidden until a vehicle lights the road', () => {
    const prepared = lights.prepare(scene, texture);
    expect(prepared).toBe(batch());
    expect(prepared.visible).toBeFalse();
    expect(prepared.count).toBe(0);
    lights.update(scene, texture, 0, 0, 0, [], [car(8, 'interceptor')]);
    expect(batch()).toBe(prepared);
    expect(prepared.visible).toBeTrue();
    expect(prepared.count).toBe(1);
  });

  it('shares one batch across traffic and police, keeping the nearest eligible vehicles', () => {
    const cars = Array.from({ length: 12 }, (_, i) => car(16 - i));
    const hidden = car(0);
    hidden.mesh.visible = false;
    const wreck = car(0);
    wreck.alive = false;
    const trailer = car(0);
    trailer.isTrailer = true;
    lights.update(scene, texture, 0, 0, 0, [...cars, hidden, wreck, trailer, car(1, 'moto')], [car(2, 'interceptor')]);
    const mesh = batch();
    expect(mesh.count).toBe(8);
    expect(mesh.castShadow).toBeFalse();
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(1, matrix);
    expect(matrix.elements[12]).toBe(2);
    const spacing = mesh.geometry.getAttribute('floor0');
    const fade = mesh.geometry.getAttribute('floor1');
    expect(spacing.getW(0)).toBe(0);
    expect(spacing.getW(1)).toBeGreaterThan(0);
    lights.hide();
    expect(mesh.visible).toBeFalse();
    lights.update(scene, texture, 0, 0, 0, [car(35), car(42)], []);
    expect(batch()).toBe(mesh);
    expect(mesh.count).toBe(1);
    expect(fade.getW(0)).toBeLessThan(fade.getW(1));
    lights.update(scene, texture, 0, 0, 0, [], []);
    expect(mesh.visible).toBeFalse();
  });

  it('limits incoming light to two nearby beams facing the driver and clears them at dawn', () => {
    const cars = [car(0), car(1), car(-1)];
    for (const v of cars) v.mesh.position.z = -7;
    const update = () => lights.update(scene, texture, 0, 0, 0, cars, []);
    update();
    expect(lights.incoming.count).toBe(2);
    cars[0].mesh.rotation.y = Math.PI;
    cars[1].mesh.position.z = -28;
    update();
    expect(lights.incoming.count).toBe(1);
    lights.hide();
    expect(lights.incoming.count).toBe(0);
    cars[2].mesh.position.x = 9;
    update();
    expect(lights.incoming.count).toBe(0);
  });

  it('fades traffic and police projections together at dawn', () => {
    const cars = [car(0), car(1, 'interceptor')];
    const update = (level: number) => lights.update(scene, texture, 0, 0, 0, [cars[0]], [cars[1]], null, level);
    update(1);
    const power = batch().geometry.getAttribute('floor1');
    const full = power.getW(0);
    expect(full).toBeGreaterThan(0);
    update(.5);
    expect(batch().count).toBe(2);
    for (let i = 0; i < 2; i++) expect(power.getW(i)).toBeCloseTo(full / 2, 6);
    lights.hide();
    expect(batch().visible).toBeFalse();
  });

  it('keeps both beams visible over a changing crossfall between the ends and midpoint', () => {
    const vehicle = car(0);
    const grade = (x: number, z: number) =>
      x * .14 * Math.sin((z - vehicle.halfLen) * Math.PI / 5);
    setPlaceRoad({
      covers: () => true, support: () => undefined, collide: () => false, groundY: grade,
    });
    const white = new THREE.DataTexture(new Uint8Array([255,255,255,255]), 1, 1);
    white.needsUpdate = true;
    lights.update(scene, white, 0, 0, 0, [vehicle], []);
    const road = new THREE.PlaneGeometry(6, 10, 12, 40).rotateX(-Math.PI / 2);
    const pos = road.attributes['position'];
    for (let i = 0; i < pos.count; i++) pos.setY(i, grade(pos.getX(i), pos.getZ(i) + vehicle.halfLen + 5));
    const asphalt = new THREE.MeshBasicMaterial({ color: 0 });
    const street = new THREE.Mesh(road, asphalt);
    street.position.z = vehicle.halfLen + 5;
    scene.add(street);
    const camera = new THREE.OrthographicCamera(-2, 2, 5, -5, .1, 50);
    camera.position.set(0, 20, street.position.z);
    camera.up.set(0, 0, -1);
    camera.lookAt(street.position);
    const renderer = new THREE.WebGLRenderer();
    const target = new THREE.WebGLRenderTarget(40, 100);
    try {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(40 * 100 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 40, 100, pixels);
      let dark = 0;
      for (let i = 0; i < pixels.length; i += 4) if (!pixels[i]) dark++;
      expect(dark).toBe(0);
    } finally {
      target.dispose();
      renderer.dispose();
      white.dispose();
      road.dispose();
      asphalt.dispose();
    }
  });

  it('follows crests and crossfall at world coordinates without projecting across a drop', () => {
    const vehicle = car(0);
    vehicle.mesh.position.set(6000, 980, -47000);
    let drop = false;
    setPlaceRoad({
      covers: () => true, support: () => undefined, collide: () => false,
      groundY: (x, z) => 980 + (x - 6000) * .04 - .12 * Math.abs(z + 47000 - vehicle.halfLen - 5)
        + (drop && z > -46994 ? 5 : 0),
    });
    const draw = () => lights.update(scene, texture, 6000, 980, -46995, [vehicle], []);
    draw();
    const mesh = batch();
    expect(mesh.visible).toBeTrue();
    const row = (i: number) => mesh.geometry.getAttribute('floor' + i);
    expect(row(4).getY(0)).toBeCloseTo(.09, 4);
    expect(row(0).getY(0)).toBeCloseTo(.09 - .6, 4);
    expect(row(8).getY(0)).toBeCloseTo(.09 - .6, 4);
    expect(row(4).getX(0)).toBeLessThan(.09);
    expect(row(4).getZ(0)).toBeGreaterThan(.09);
    drop = true;
    draw();
    expect(mesh.visible).toBeFalse();
    expect(lights.incoming.count).toBe(1);
  });
});
