import * as THREE from 'three';
import { receiveHeadlights } from '../services/places/campos-town/town-headlights';
import { Vehicle } from './vehicle';
import { scuffPaint } from './paint-scuffs';

describe('Player paint wear', () => {
  it('marks the struck side only, preserves shared paint and clears on repair and respawn', () => {
    const car = new Vehicle('player', 'sedan', 0);
    const scene = new THREE.Scene();
    const original = new THREE.MeshStandardMaterial({ color: 0xededed });
    const geometry = new THREE.BoxGeometry(2, 1, 4);
    const panel = new THREE.Mesh(geometry, original);
    const spare = new THREE.Mesh(geometry, original);
    car.body = new THREE.Group();
    panel.position.y = .55;
    car.body.add(panel);
    scene.add(car.body, new THREE.AmbientLight(0xffffff, 2));
    receiveHeadlights(car.body);
    const renderer = new THREE.WebGLRenderer();
    const error = jasmine.createSpy('shaderError');
    renderer.debug.onShaderError = error;
    const target = new THREE.WebGLRenderTarget(120, 40);
    const camera = new THREE.OrthographicCamera(-2, 2, 1, 0, .1, 20);
    const draw = (side: number) => {
      camera.position.set(side * 5, 0, 0);
      camera.lookAt(0, 0, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(120 * 40 * 4);
      renderer.readRenderTargetPixels(target, 0, 0, 120, 40, pixels);
      return pixels;
    };
    try {
      const before = draw(1), far = draw(-1);
      car.damage(10);
      scuffPaint(car, 1, 0, 18);
      expect(spare.material).toBe(original);
      expect(panel.material).not.toBe(original);
      expect(draw(1).some((value, i) => value + 8 < before[i])).toBeTrue();
      expect(draw(-1)).toEqual(far);
      expect(error).not.toHaveBeenCalled();
      car.hp = car.maxHp;
      car.damage(0);
      expect(panel.material).toBe(original);
      car.damage(10);
      scuffPaint(car, 1, 0, 18);
      car.respawn();
      expect(panel.material).toBe(original);
    } finally {
      target.dispose();
      geometry.dispose();
      original.dispose();
      renderer.dispose();
    }
  });
});
