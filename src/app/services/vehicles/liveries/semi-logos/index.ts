import { LogoFn } from './draw';
import { AUTO_LOGOS } from './auto';
import { FOOD_LOGOS } from './food';
import { LOGISTICS_LOGOS } from './logistics';
import { MISC_LOGOS } from './misc';
import { CONSUMER_LOGOS } from './consumer';
import { SERVICES_LOGOS } from './services';
import { TRUCK_BRAND_LOGOS } from './truck-brands';

export type { LogoFn } from './draw';
export { FAMILY } from './draw';

export const SEMI_LOGOS: Readonly<Record<string, LogoFn>> = { ...LOGISTICS_LOGOS, ...AUTO_LOGOS, ...FOOD_LOGOS, ...MISC_LOGOS, ...TRUCK_BRAND_LOGOS, ...CONSUMER_LOGOS, ...SERVICES_LOGOS };
