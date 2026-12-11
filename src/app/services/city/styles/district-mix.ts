import type { Mix, Zone } from './style';

const ADDITIONS: Readonly<Record<Zone, Mix>> = {
  downtown: [['setbackTower', 0.35], ['bank', 0.2], ['cinema', 0.15], ['hospital', 0.15], ['slabBlock', 0.15]],
  commercial: [['supermarket', 0.22], ['cinema', 0.15], ['bank', 0.15], ['cornerRestaurant', 0.18], ['shoppingParade', 0.2], ['busTerminal', 0.1]],
  residential: [['rowHomes', 0.35], ['gardenVilla', 0.2], ['slabBlock', 0.3], ['cornerRestaurant', 0.15]],
  suburb: [['rowHomes', 0.3], ['gardenVilla', 0.45], ['cornerRestaurant', 0.15], ['workshop', 0.1]],
  industrial: [['workshop', 0.4], ['logisticsCenter', 0.4], ['waterTower', 0.2]],
  civic: [['hospital', 0.22], ['library', 0.2], ['theater', 0.18], ['policeStation', 0.16], ['busTerminal', 0.14], ['waterTower', 0.1]],
};

export function withDistrictBuildings(base: Readonly<Record<Zone, Mix>>): Readonly<Record<Zone, Mix>> {
  const mix = (zone: Zone): Mix => [
    ...base[zone].map(([type, weight]) => [type, weight * 0.65] as const),
    ...ADDITIONS[zone].map(([type, weight]) => [type, weight * 0.35] as const),
  ];
  return { downtown: mix('downtown'), commercial: mix('commercial'), residential: mix('residential'), suburb: mix('suburb'), industrial: mix('industrial'), civic: mix('civic') };
}
