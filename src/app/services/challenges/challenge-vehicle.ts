import { applyPartMods, type PartDef } from '../../models/part';
import type { VehicleSpec } from '../../models/types';
import { aplicarPontosPf, emptyUpgradeLevels } from '../garage/stored-vehicle';
import type { ChallengeBuild } from './course';

export function challengeVehicleSpec(base: VehicleSpec, build: ChallengeBuild | undefined, parts: readonly PartDef[]): VehicleSpec {
  const spec = { ...base };
  if (!build) return spec;
  aplicarPontosPf(spec, { ...emptyUpgradeLevels(), ...build.upgrades });
  applyPartMods(spec, parts.map(part => part.mods), parts.find(part => part.slot === 'tire')?.mods.grip);
  return spec;
}
