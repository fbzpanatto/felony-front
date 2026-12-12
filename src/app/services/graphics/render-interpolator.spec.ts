import * as THREE from 'three';
import { RenderInterpolator } from './render-interpolator';

describe('RenderInterpolator', () => {
  const step = (o: THREE.Object3D, x: number, yaw: number) => {
    o.position.set(x, 0, 0);
    o.rotation.set(0, yaw, 0);
  };

  it('shows the pose between the last two steps and restores the stepped pose', () => {
    const interp = new RenderInterpolator();
    const car = new THREE.Object3D();
    step(car, 0, 0);
    interp.capture([car]);
    step(car, 2, 0.4);

    interp.apply(0.25);
    expect(car.position.x).toBeCloseTo(0.5, 6);
    expect(car.rotation.y).toBeCloseTo(0.1, 5);
    expect(interp.lagX(car)).toBeCloseTo(-1.5, 6);

    interp.restore();
    expect(car.position.x).toBe(2);
    expect(car.rotation.y).toBeCloseTo(0.4, 6);
    expect(interp.lagX(car)).toBe(0);
  });

  it('snaps teleports and forgets objects that stopped being stepped', () => {
    const interp = new RenderInterpolator();
    const car = new THREE.Object3D();
    const gone = new THREE.Object3D();
    step(car, 0, 0);
    step(gone, 0, 0);
    interp.capture([car, gone]);
    step(car, 50, 0);
    step(gone, 1, 0);
    interp.capture([car]);
    step(car, 51, 0);
    step(gone, 2, 0);

    interp.apply(0.5);
    expect(car.position.x).toBeCloseTo(50.5, 6);
    expect(gone.position.x).toBe(2);
    interp.restore();

    step(car, 90, 0);
    interp.apply(0.5);
    expect(car.position.x).toBe(90);
  });
});
