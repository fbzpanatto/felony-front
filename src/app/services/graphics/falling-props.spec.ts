import * as THREE from 'three';
import { FallingProps } from './falling-props';
import { isDestroyed, markDestroyed } from '../city/breakables';

describe('falling props', () => {
  it('topples toward the car, then leaves the scene and frees its materials', () => {
    const scene = new THREE.Scene();
    const props = new FallingProps(() => scene);
    const mat = new THREE.MeshBasicMaterial();
    const disposed = spyOn(mat, 'dispose');
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.2, 6, 0.2), mat);
    pole.position.y = 3;
    props.spawn([pole], 10, 0, 20, 1, 0, 15, [mat]);

    for (let i = 0; i < 60; i++) props.update(1 / 60);
    const top = pole.getWorldPosition(new THREE.Vector3());
    expect(top.x).toBeGreaterThan(12);
    expect(top.y).toBeLessThan(1.5);

    for (let i = 0; i < 300; i++) props.update(1 / 60);
    expect(scene.children.length).toBe(0);
    expect(disposed).toHaveBeenCalled();
  });

  it('remembers a destroyed prop by world position', () => {
    expect(isDestroyed(123.4, -56.7)).toBeFalse();
    markDestroyed(123.4, -56.7);
    expect(isDestroyed(123.41, -56.69)).toBeTrue();
  });
});
