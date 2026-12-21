import { environment } from '../../environments/environment';
import type { VehicleType } from './types';

export const BODY_KITS = ['Original', 'Street', 'Sport'] as const;
export type BodyKit = typeof BODY_KITS[number];
export const KIT_CARS = [
  'gol', 'sedan', 'taxi', 'hatch', 'pickup', 'muscle', 'charger69', 'chevette',
  'tofu86', 'delta', 'escort', 'dmc', 'fuoco', 'countach', 'kaido', 'bavarian',
  'kanjo', 'ronin', 'shogun', 'apex', 'esprit', 'kansainx', 'powerrage', 'ttrs', 'ttrscup',
] as const satisfies readonly VehicleType[];
export type KitCar = typeof KIT_CARS[number];

export function supportsBodyKits(type: string | undefined): type is KitCar {
  return !environment.production && KIT_CARS.some(car => car === type);
}

export function isBodyKit(value: unknown): value is BodyKit {
  return BODY_KITS.some(kit => kit === value);
}
