import { appearancePools, pickAppearance } from './appearance-rarity';
import type { VehicleType } from './types';

// Order defines the traffic livery indices used for stickers.
export const SEMI_BRAND_IDS = [
  'corroios', 'sedeixa', 'magaloca', 'amazoff', 'volksvagui', 'pirellada', 'petrobraco',
  'ipirangou', 'fiasco', 'translouca', 'dhell', 'fedeu', 'upss', 'loguei',
  'jadeu', 'braspressa', 'rodonave', 'tntnt', 'totalespera', 'mercades', 'vorvo',
  'toyotada', 'chevrole', 'forde', 'renold', 'escandala', 'michelao', 'goodyeah',
  'hondaqui', 'bostch', 'xeu', 'mobio', 'guarana', 'pepsiu', 'nestre',
  'sadiada', 'perdidao', 'heinekenga', 'brama', 'eskol', 'redboi', 'mcdonaldo',
  'burguerkingo', 'ifome', 'casasbahiada', 'carrefuro', 'paodeacucar', 'havaianadas', 'bancodobrasiu',
  'escuro', 'sprunk', 'ecola', 'gopostal', 'logger', 'friboi', 'mercadosolto',
  'jamaicanas', 'ambreja', 'nudebank', 'itao', 'caixao', 'itaipavia', 'schinfra',
  'coronha', 'jackdaniela', 'ipioca', 'cachaca52', 'monstro', 'nescaos', 'bauduvida',
  'miojao', 'quibom', 'garotao', 'lactacao', 'hellmaes', 'elmaxips', 'piracanjuda',
  'danonao', 'pontoquente', 'rennervosa', 'riachuela', 'leroi', 'kalungada', 'sentauro',
  'xein', 'aliexpresso', 'polishopping', 'hyundai', 'peujo', 'mitsubicho', 'jipe',
  'iveco', 'daffo', 'random', 'semparar', 'mourada', 'vivomorto', 'timbum',
  'oie', 'portoinseguro', 'bradescoisa', 'santanderrapa', 'picpei', 'ubernada', 'problemas99',
  'rapidinho', 'ypepe', 'omomo', 'bombrium', 'tigrao', 'sujinil',
] as const;

const semiOnly = new Set<typeof SEMI_BRAND_IDS[number]>([
  'magaloca', 'volksvagui', 'petrobraco', 'upss', 'jadeu', 'rodonave', 'totalespera',
  'vorvo', 'toyotada', 'forde', 'renold', 'michelao', 'goodyeah', 'bostch',
  'guarana', 'nestre', 'mcdonaldo', 'burguerkingo', 'casasbahiada', 'carrefuro', 'paodeacucar',
  'havaianadas', 'bancodobrasiu', 'friboi', 'mercadosolto', 'caixao', 'schinfra', 'jackdaniela',
  'ipioca', 'cachaca52', 'miojao', 'piracanjuda', 'pontoquente', 'rennervosa', 'leroi',
  'aliexpresso', 'polishopping', 'random', 'semparar', 'portoinseguro', 'bradescoisa', 'santanderrapa',
  'ubernada', 'problemas99', 'rapidinho', 'omomo', 'bombrium',
]);

export const TRUCK_BRANDS: readonly number[] = SEMI_BRAND_IDS.flatMap((id, i) => semiOnly.has(id) ? [] : [i]);

export function stickerBrandIndex(type: VehicleType, livery: number): number | undefined {
  if (type === 'truck') return TRUCK_BRANDS[livery];
  return type === 'semi' ? livery : undefined;
}

const trafficLiveryPools = {
  truck: appearancePools(TRUCK_BRANDS.length, id => TRUCK_BRANDS[id]),
  semi: appearancePools(SEMI_BRAND_IDS.length),
};

// The street worker and the garage use -1 for ordinary paint and 0..4 for race designs.
export function superbikeRaceIndex(roll: number): number {
  return roll < 0.10 ? Math.floor(roll * 50) : -1;
}

const specialModels = [
  'bavarian', 'kaido', 'delta', 'escort', 'kanjo', 'esprit', 'kansainx', 'shogun', 'moto', 'tofu86',
] as const satisfies readonly VehicleType[];
export type SpecialPaintType = typeof specialModels[number];
const specialTypes = new Set<string>(specialModels);

export function hasSpecialPaint(type: string): type is SpecialPaintType {
  return specialTypes.has(type);
}

export function specialPaintIndex(roll: number): number {
  return roll < 0.10 ? 4 : Math.floor((roll * 100 - 10) / 22.5);
}

export function trafficLiveryId(type: VehicleType, roll?: number): number | undefined {
  if (type !== 'truck' && type !== 'semi') return undefined;
  return pickAppearance(trafficLiveryPools[type], roll ?? Math.random());
}
