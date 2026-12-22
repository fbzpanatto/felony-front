import { VEHICLE_SPECS } from '../../models/constants';
import type { VehicleType, VehicleUpgrades } from '../../models/types';
import { CARDEX_CATALOG } from '../garage/cardex-catalog';
import type { ChallengeBuild } from './course';

export const driftCars = [...CARDEX_CATALOG, { id: 'interceptor-c5' as const, name: 'Interceptor C5', livery: 0x161b2e }]
  .filter(({ id }) => !['bike', 'heavy'].includes(VEHICLE_SPECS[id].cls))
  .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

export const rallyCars = driftCars.filter(car => car.id === 'delta' || car.id === 'escort');

export const driftStats = [
  ['maxSpeed', 'Velocidade final'], ['accel', 'Aceleração'], ['brake', 'Freios'],
  ['control', 'Controle'], ['hp', 'Lataria'], ['mass', 'Alívio de peso'],
] as const;
export type Attribute = typeof driftStats[number][0];
export type Allocation = Record<Attribute, number>;
export const empty: Allocation = { maxSpeed: 0, accel: 0, brake: 0, control: 0, hp: 0, mass: 0 };

export function driftBuild(type: VehicleType, allocation: Allocation): ChallengeBuild {
  const { control, ...levels } = allocation;
  const upgrades: VehicleUpgrades = { ...levels, grip: Math.ceil(control / 2), maxLateralG: Math.floor(control / 2) };
  return { type, upgrades };
}
