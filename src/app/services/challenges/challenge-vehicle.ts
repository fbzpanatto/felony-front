import type { VehicleSpec } from '../../models/types';
import { aplicarPontosPf, emptyUpgradeLevels } from '../garage/stored-vehicle';
import type { ChallengeBuild } from './course';

export function challengeVehicleSpec(base: VehicleSpec, build: ChallengeBuild): VehicleSpec {
  const spec = { ...base };
  aplicarPontosPf(spec, { ...emptyUpgradeLevels(), ...build.upgrades }, build.type);
  return spec;
}
