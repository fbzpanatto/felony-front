import { hasSpecialPaint, SPECIAL_PAINTS } from '../../models/vehicle-paints';
import { dev } from '../game/dev-trials';
import { FIXED_COLORS } from '../vehicles/factory/vehicle-mix';
import type { VehicleType } from '../../models/types';

export interface CardexEntry {
  num: string; // ex: '#001'
  id: VehicleType;
  name: string;
  category: 'street' | 'sport' | 'exotic' | 'utility' | 'heavy' | 'bike' | 'police';
  livery?: number;
}

/**
 * FALLBACK offline do CarDex. Quando a API responde, o catálogo oficial vem
 * do servidor (CatalogService) — este array só existe para o jogo continuar
 * jogável sem backend.
 */
const entries: CardexEntry[] = [
  { num: '#001', id: 'sedan', name: 'Hound', category: 'street' },
  { num: '#002', id: 'shogun', name: 'Shogun AWD', category: 'sport' },
  { num: '#003', id: 'charger69', name: 'V8 Charger 69', category: 'sport' },
  { num: '#004', id: 'tofu86', name: 'Tofu 86', category: 'sport' },
  { num: '#005', id: 'countach', name: 'Toro Countach', category: 'exotic' },
  { num: '#007', id: 'dmc', name: 'DMC Time-Machine', category: 'exotic' },
  { num: '#008', id: 'ronin', name: 'Ronin MK4', category: 'sport' },
  { num: '#009', id: 'fuoco', name: 'Fuoco Turbo', category: 'sport' },
  { num: '#011', id: 'kaido', name: 'Kaidō GT', category: 'sport' },
  { num: '#013', id: 'muscle', name: 'Muscle V8', category: 'sport' },
  { num: '#014', id: 'hatch', name: 'Hatch Compacto', category: 'street' },
  { num: '#015', id: 'taxi', name: 'Táxi Urbano', category: 'utility' },
  { num: '#016', id: 'pickup', name: 'Picape Utilitária', category: 'utility' },
  { num: '#017', id: 'van', name: 'Van de Carga', category: 'utility' },
  { num: '#019', id: 'truck', name: 'Caminhão Pesado', category: 'heavy' },
  { num: '#020', id: 'bus', name: 'Ônibus Coletivo', category: 'heavy' },
  { num: '#021', id: 'moto', name: 'Moto Esportiva', category: 'bike' },
  { num: '#022', id: 'esprit', name: 'Flower Esprit', category: 'exotic' },
  { num: '#024', id: 'interceptor', name: 'Patrol', category: 'police' },
  { num: '#025', id: 'swat', name: 'Blindado SWAT', category: 'police' },
  { num: '#026', id: 'kanjo', name: 'Kanjo R', category: 'sport' },
  { num: '#029', id: 'apex', name: 'Apex Rotary', category: 'sport' },
  { num: '#030', id: 'bavarian', name: 'Bavarian M', category: 'sport' },
  { num: '#031', id: 'kansainx', name: 'Kansai NX', category: 'sport' },
  { num: '#032', id: 'escort', name: 'Vau Rally RS', category: 'sport' },
  { num: '#033', id: 'delta', name: 'Spear D.', category: 'sport' },
  { num: '#034', id: 'gol', name: 'Square', category: 'street' },
  { num: '#035', id: 'powerrage', name: 'Strong Rage', category: 'sport' },
  { num: '#036', id: 'ttrs', name: 'TT RS', category: 'sport' },
  { num: '#037', id: 'ttrscup', name: 'TT RS Cup', category: 'sport' },
  { num: '#038', id: 'chevette', name: 'Chevette', category: 'street' },
  { num: '#039', id: 'superbike', name: 'Superbike', category: 'bike' },
  ...(dev ? [
    { num: '#040', id: 'deora', name: 'Deora II', category: 'exotic' } as const,
    { num: '#041', id: 'mach6', name: 'Mach 6', category: 'exotic' } as const,
  ] : []),
];

export const CARDEX_CATALOG: CardexEntry[] = entries.map(entry => ({
  ...entry, livery: hasSpecialPaint(entry.id) ? SPECIAL_PAINTS[entry.id] : FIXED_COLORS[entry.id]?.[0],
}));
