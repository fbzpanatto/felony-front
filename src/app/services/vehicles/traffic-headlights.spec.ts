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
    const lamps = mesh.geometry.getAttribute('lamps');
    expect(lamps.getX(0)).toBe(0);
    expect(lamps.getX(1)).toBeGreaterThan(0);
    lights.hide();
    expect(mesh.visible).toBeFalse();
    lights.update(scene, texture, 0, 0, 0, [car(35), car(42)], []);
    expect(batch()).toBe(mesh);
    expect(mesh.count).toBe(1);
    expect(lamps.getY(0)).toBeLessThan(lamps.getY(1));
    lights.update(scene, texture, 0, 0, 0, [], []);
    expect(mesh.visible).toBeFalse();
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
    const draw = () => lights.update(scene, texture, 6000, 980, -47000, [vehicle], []);
    draw();
    const mesh = batch();
    expect(mesh.visible).toBeTrue();
    const row = (i: number) => mesh.geometry.getAttribute('floor' + i);
    expect(row(1).getY(0)).toBeCloseTo(.065, 4);
    expect(row(0).getX(0)).toBeCloseTo(.065 - .6, 4);
    expect(row(2).getZ(0)).toBeCloseTo(.065 - .6, 4);
    expect(row(3).getY(0)).toBeLessThan(0);
    expect(row(4).getY(0)).toBeGreaterThan(0);
    drop = true;
    draw();
    expect(mesh.visible).toBeFalse();
  });
});
