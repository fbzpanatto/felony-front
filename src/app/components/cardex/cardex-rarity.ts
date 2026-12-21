import { trafficDiscovery } from '../../models/traffic-types';
import type { VehicleType } from '../../models/types';

const tiers = new Map([
  [1, 'Lendário'], [1.25, 'Épico'], [1.5, 'Muito raro'], [1.75, 'Raro'], [2.5, 'Incomum'],
]);
const hours = { day: 'Dia · 6h–18h', night: 'Noite · 18h–6h', any: 'Qualquer horário' };

export function cardDiscovery(type: VehicleType) {
  const traffic = trafficDiscovery(type);
  if (!traffic) {
    return type === 'interceptor' || type === 'swat'
      ? { rarity: 'Policial', hint: 'Em perseguições' } : null;
  }
  return { rarity: tiers.get(traffic.rate ?? 0) ?? 'Comum', hint: hours[traffic.period] };
}
