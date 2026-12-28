import * as T from 'three';
import { cabinOf } from '../vehicles/cockpit/cabins';
import { RearView } from './rear-view';

describe('The world in the mirrors', () => {
  const cabin = cabinOf('bavarian')!, car = new T.Group(), eye = new T.PerspectiveCamera(66, 16 / 9, 0.15, 400), rear = new RearView();
  const at = (x: number, z: number) => car.localToWorld(new T.Vector3(x, 0.8, z));

  beforeAll(() => {
    car.position.set(40, 3, -70);
    car.rotation.y = 0.8;
    // The cabin is shared, and another spec may have left it seated in its own car.
    cabin.root.position.set(0, 0, 0);
    cabin.root.rotation.set(0, 0, 0);
    car.add(cabin.root, eye);
    eye.position.copy(cabin.eye);
    eye.rotation.y = Math.PI;
    car.updateMatrixWorld(true);
    rear.aim(cabin, eye);
  });
  afterAll(() => { cabin.root.removeFromParent(); });

  it('looks back through the glasses the driver has on screen', () => {
    expect(rear.views.length).toBe(2);
    expect(rear.sees(at(0, -30), 2)).toBeTrue();
    expect(rear.sees(at(4, -30), 2)).toBeTrue();
    expect(rear.sees(at(0, 30), 2)).toBeFalse();
    expect(rear.sees(at(-60, -10), 2)).toBeFalse();
    const other = new RearView();
    expect(other.sees(at(0, -30), 2)).toBeFalse();
    expect(other.job(null!, new T.Scene())).toBeUndefined();
  });

  it('keeps the left lane on the left of every glass', () => {
    for (const { camera, glass } of cabin.mirrors) {
      // The glass turns the picture over, as a mirror does.
      const across = (x: number) => -at(x, -60).project(camera).x;
      expect(across(3)).toBeLessThan(across(-3));
      // Its own +x points to the driver's right.
      expect(new T.Vector3(1, 0, 0).transformDirection(glass.matrixWorld).dot(new T.Vector3(1, 0, 0).transformDirection(car.matrixWorld))).toBeLessThan(0);
    }
  });
});
