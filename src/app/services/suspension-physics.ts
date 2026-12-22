import { ChassisSuspension } from '../models/suspension/chassis';
import { WheelDynamics } from '../models/suspension/wheel-dynamics';
import type { VehicleDriveAdapter } from '../models/vehicle-physics';
import type { Vehicle } from '../models/vehicle';
import { gutterHeight } from './graphics/gutter-height';
import { semiTrailerSlots, wheelSlotsFor } from './vehicles/factory/wheels';

export class SuspensionPhysics {
  constructor(private readonly dynamics = new WheelDynamics()) {}

  mount(car: Vehicle): ChassisSuspension {
    if (car.suspension) return car.suspension;
    const slots = car.isTrailer ? semiTrailerSlots() : wheelSlotsFor(car.type, car.spec);
    return car.suspension = new ChassisSuspension(car, slots, this.dynamics);
  }

  standaloneStep(car: Vehicle, dt: number, adapter?: VehicleDriveAdapter): VehicleDriveAdapter {
    if (!car.suspension && car.wheelContacts.length) {
      const slots = car.wheelContacts.map(({x, z, r}) => ({x, z, r, front: z > 0, w: r * .76}));
      car.suspension = new ChassisSuspension(car, slots, this.dynamics);
    }
    const rig = this.mount(car);
    const sin = Math.sin(car.angle), cos = Math.cos(car.angle);
    for (const { x, z, wheel } of rig.corners) {
      const wx = car.pos.x + cos * x + sin * z;
      const wz = car.pos.y - sin * x + cos * z;
      wheel.road = car.gutterProbe ? gutterHeight(0, wx, wz, car.gutterProbe) : car.groundAt?.(wx, wz) ?? 0;
    }
    rig.step(dt);
    return adapter?.road ? adapter : { ...adapter, road: rig.roadForces() };
  }

  step(car: Vehicle, dt: number): void {
    this.mount(car).step(dt);
  }
}

export const headlessSuspension = new SuspensionPhysics();
