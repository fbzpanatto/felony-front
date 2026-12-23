import type { VehicleType } from '../../../models/types';
import { buildBavarianCabin } from './bavarian';
import type { Cabin } from './cabin-kit';

/** A car listed here has its own interior; the others keep the hood view on the same key. */
const BUILDERS: Partial<Record<VehicleType, () => Cabin>> = {
  bavarian: buildBavarianCabin,
};

const built = new Map<VehicleType, Cabin>();

export function cabinOf(type: VehicleType | undefined): Cabin | undefined {
  if (!type) return undefined;
  const known = built.get(type);
  if (known) return known;
  const cabin = BUILDERS[type]?.();
  if (cabin) built.set(type, cabin);
  return cabin;
}
