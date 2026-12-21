import { prepareDamage, suspendDamage } from '../../../../models/paint-scuffs';
import type { Vehicle } from '../../../../models/vehicle';
import type { StoredVehicle } from '../../../../models/types';
import { supportsBodyKits, type BodyKit } from '../../../../models/body-kit';
import { getStylizedRigModule } from '../registry';
import { BodyKitPreview } from './preview';

interface Installed {
  rig: BodyKitPreview;
  kit: BodyKit;
  paint: number;
}

const installed = new WeakMap<Vehicle['body'], Installed>();

export function syncBodyKit(car: Vehicle, stored: StoredVehicle | undefined): void {
  if (!car.body || !supportsBodyKits(car.type) || stored?.type !== car.type || stored.id !== car.instanceId) return;
  const kit = stored.bodyKit ?? 'Original';
  if (kit !== 'Original' && car.wheels.some(w => !w.geometry.getAttribute('position')?.count)) return;
  const current = installed.get(car.body);
  if (current?.kit === kit && current.paint === car.color) return;
  if (!current && kit === 'Original') return;
  const rig = current?.rig ?? new BodyKitPreview(car.type, car.body, car.wheels, car.frontWheelPivots);
  const swap = !current || kit === 'Original';
  if (swap) suspendDamage(car);
  rig.show(kit,car.color);
  if (swap) prepareDamage(car);
  if (kit === 'Original') installed.delete(car.body);
  else installed.set(car.body,{rig,kit,paint:car.color});
}

export function repaintBodyKit(car: Vehicle): void {
  const current = installed.get(car.body);
  if (!current || current.paint === car.color) return;
  current.rig.show(current.kit,car.color);
  current.paint = car.color;
}

export function mountBodyKit(car: Vehicle, lookup: () => StoredVehicle | undefined): void {
  if (!car.instanceId || !supportsBodyKits(car.type)) return;
  const body = car.body;
  // GLB dressing computes rim geometry from the factory wheel scale.
  void getStylizedRigModule(car.type)?.ready?.().then(() => {
    if (car.body === body) syncBodyKit(car,lookup());
  }).catch(error => console.warn('Body kit mount failed',error));
}
