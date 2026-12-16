import type { VehicleSpec, VehicleType } from '../../models/types';
import { ORGANIC_FACTORY_SPECS, ORGANIC_LATERAL_G } from '../../models/organic-vehicle-balance';
import type { ApiVehicleSpec } from './api.types';

export function factorySpec(type: VehicleType, spec: VehicleSpec): VehicleSpec {
  return { ...spec, ...ORGANIC_FACTORY_SPECS[type], maxLateralG: ORGANIC_LATERAL_G[type] };
}

export function vehicleSpec(v: ApiVehicleSpec): VehicleSpec {
  return {
    maxSpeed: v.max_speed, accel: v.accel, mass: v.mass, hp: v.hp,
    len: v.len, wid: v.wid, hgt: v.hgt, cls: v.cls_code as VehicleSpec['cls'],
    brake: v.brake, grip: v.grip, steerRate: v.steer_rate, steerMax: v.steer_max,
    driftGrip: v.drift_grip, offroadMult: v.offroad_mult, maxLateralG: v.max_lateral_g,
    drivetrain: v.drivetrain ?? undefined,
    powerOversteer: v.power_oversteer,
  };
}
