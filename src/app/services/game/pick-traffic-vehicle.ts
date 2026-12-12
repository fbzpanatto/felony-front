import { Mesh, type Box3, type Intersection, type Raycaster, Vector3 } from 'three';
import type { Vehicle } from '../../models/vehicle';

type PickableVehicle = Pick<Vehicle, 'alive' | 'mesh'>;

export function pickTrafficVehicle<T extends PickableVehicle>(
  raycaster: Raycaster,
  vehicles: readonly T[],
  occluders: Iterable<readonly Box3[]>,
  worldOffset?: Readonly<{ x: number; z: number }>,
): T | null {
  let hitVehicle: T | null = null;
  let distance = Infinity;
  const hits: Intersection[] = [];
  for (const vehicle of vehicles) {
    if (!vehicle.alive || !vehicle.mesh?.parent) continue;
    vehicle.mesh.traverseVisible(object => {
      if (!(object instanceof Mesh)) return;
      hits.length = 0;
      const hit = raycaster.intersectObject(object, false, hits)[0];
      if (!hit || hit.distance >= distance) return;
      distance = hit.distance;
      hitVehicle = vehicle;
    });
  }
  if (!hitVehicle) return null;
  const ray = raycaster.ray.clone();
  if (worldOffset) {
    ray.origin.x += worldOffset.x;
    ray.origin.z += worldOffset.z;
  }
  const point = new Vector3();
  for (const boxes of occluders) {
    if (boxes.some(box => ray.intersectBox(box, point) && ray.origin.distanceTo(point) < distance)) return null;
  }
  return hitVehicle;
}
