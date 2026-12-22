import { CARDEX_CATALOG } from '../../garage/cardex-catalog';
import { driftCars } from '../drift-build';

export const circuitVehicles = [...CARDEX_CATALOG.filter(entry => entry.id === 'superbike'), ...driftCars];
