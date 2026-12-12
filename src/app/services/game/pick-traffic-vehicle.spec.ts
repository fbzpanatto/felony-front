import { Box3, BoxGeometry, Group, Mesh, Raycaster, Scene, Vector3 } from 'three';
import { pickTrafficVehicle } from './pick-traffic-vehicle';

describe('pickTrafficVehicle', () => {
  let scene: Scene;
  let raycaster: Raycaster;

  function vehicle(z: number) {
    const mesh = new Group();
    mesh.add(new Mesh(new BoxGeometry(2, 2, 2)));
    mesh.position.z = z;
    scene.add(mesh);
    scene.updateMatrixWorld();
    return { alive: true, mesh };
  }

  beforeEach(() => {
    scene = new Scene();
    raycaster = new Raycaster(new Vector3(0, 0, 10), new Vector3(0, 0, -1));
  });

  it('uses the closest visible traffic mesh and skips hidden or removed vehicles', () => {
    const nearer = vehicle(5);
    const farther = vehicle(0);
    expect(pickTrafficVehicle(raycaster, [farther, nearer], [])).toBe(nearer);
    nearer.mesh.children[0].visible = false;
    expect(pickTrafficVehicle(raycaster, [nearer, farther], [])).toBe(farther);
    scene.remove(farther.mesh);
    expect(pickTrafficVehicle(raycaster, [nearer, farther], [])).toBeNull();
  });

  it('rejects a vehicle behind a building but accepts one in front', () => {
    const far = vehicle(0);
    const near = vehicle(8);
    const building = new Box3(new Vector3(-2, -2, 3), new Vector3(2, 2, 4));
    expect(pickTrafficVehicle(raycaster, [far], [[building]])).toBeNull();
    expect(pickTrafficVehicle(raycaster, [far, near], [[building]])).toBe(near);
  });

  it('checks world-space occluders after the camera origin shifts', () => {
    const far = vehicle(0);
    const building = new Box3(new Vector3(98, -2, 203), new Vector3(102, 2, 204));
    expect(pickTrafficVehicle(raycaster, [far], [[building]], { x: 100, z: 200 })).toBeNull();
    expect(raycaster.ray.origin.toArray()).toEqual([0, 0, 10]);
  });
});
