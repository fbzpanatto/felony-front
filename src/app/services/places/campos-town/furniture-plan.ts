import { squareAt, squarePoint } from './neighborhood-squares';
import { hash2 } from '../../../models/utils';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { capivariTile, chavesTile, domingosTile, gazeboTile } from './park-surfaces';
import { buildings, type Lot } from './town-lots';
import type { TownPack, TownTile } from './town-pack';

// Uniform scale and half-extents in metres. Canopies overhang the solid footprint.
export const furniture = {
  'banco-serrano': [1.84,.9,.32],
  'floreira-hortensias': [1.55,.76,.43],
  'lampiao-da-praca': [3.8,.19,.19],
  'abrigo-de-onibus': [3.85,1.81,.86],
  'banca-de-revistas': [2.85,1.29,1.14],
  'barraca-de-frutas': [2.48,1.12,.74],
  'bebedouro-de-parque': [1.08,.3,.28],
  'binoculo-de-mirante': [1.57,.18,.18],
  'bomba-de-posto-classica': [1.85,.39,.29],
  'carrinho-de-sorvete': [2.3,.87,.46],
  'chafariz-de-praca': [4,2,2],
  'coleta-seletiva': [2.08,1,.4],
  'mapa-do-parque': [2.3,1,.25],
  'mesa-de-piquenique': [2.16,1.05,.95],
  'pergolado-com-trepadeira': [4.4,1.66,1.12],
  'portal-do-parque': [5.1,2.1,.39],
  'relogio-de-praca': [3.42,.21,.21],
  'torre-com-escorregador': [4.1,1.96,.79],
} as const;

export type Item = keyof typeof furniture;
export interface Site { item: Item; x: number; z: number; yaw: number; platform?: { lot: Lot; side: number; end: number } }

function forecourt(lot: Lot): Item | undefined {
  if ((lot.x === 4443.29 && lot.z === -3441.03) || (lot.x === 3847.87 && lot.z === -2684.41)) return 'abrigo-de-onibus';
  const roll = hash2(Math.round(lot.x*100), Math.round(lot.z*100));
  switch (lot.type) {
    case 'oficina-urbana': return 'bomba-de-posto-classica';
    case 'mercado-de-bairro': return roll < .65 ? 'barraca-de-frutas' : 'coleta-seletiva';
    case 'estacao-da-vila':
    case 'escola-de-bairro': return 'abrigo-de-onibus';
    case 'clinica-compacta': return roll < .44 ? 'abrigo-de-onibus' : 'banco-serrano';
    case 'edificio-comercial':
    case 'comercial-capivari': return roll < .45 ? 'banca-de-revistas' : 'abrigo-de-onibus';
    case 'chocolateria': return roll < .36 ? 'carrinho-de-sorvete' : 'floreira-hortensias';
    case 'hotel-urbano': return 'relogio-de-praca';
    case 'loja-com-apartamentos':
    case 'loja-com-arcadas': return roll < .18 ? 'coleta-seletiva' : roll < .5 ? 'floreira-hortensias' : roll < .75 ? 'lampiao-da-praca' : 'banco-serrano';
    default: return undefined;
  }
}

export function furniturePlan(pack: TownPack, tile: TownTile, lots: readonly Lot[]) {
  const sites: Site[] = [];
  function add(item: Item, x: number, z: number, yaw = 0) {
    sites.push({ item, x, z, yaw });
  }
  const square = squareAt(tile);
  if (square) for (const [item,u,v,rotation] of square.fixtures) {
    const { x,z,yaw } = squarePoint(square.site,u,v);
    add(item,x,z,yaw+rotation);
  }
  const east = Math.PI/2;
  if (domingosTile(tile)) add('relogio-de-praca',1069,-2201,.6);
  if (gazeboTile(tile)) {
    add('carrinho-de-sorvete',1436,-1105,east);
    add('bebedouro-de-parque',1441,-1105,-east);
    add('mesa-de-piquenique',1431,-1104,.4);
  }
  if (chavesTile(tile)) {
    add('chafariz-de-praca',2004,-2474);
    add('pergolado-com-trepadeira',2021,-2479);
    add('mesa-de-piquenique',2021,-2479);
    add('torre-com-escorregador',2031,-2479);
    add('bebedouro-de-parque',2026,-2476.5);
    add('carrinho-de-sorvete',2021,-2470,Math.PI);
    add('mapa-do-parque',2042,-2477,-east);
  }
  if (capivariTile(tile)) {
    add('portal-do-parque',4235.5,-3597,east);
    add('mapa-do-parque',4239,-3592,Math.PI);
    add('binoculo-de-mirante',4226.4,-3594.5,-east);
    add('mesa-de-piquenique',4226,-3589);
    add('pergolado-com-trepadeira',4226,-3589);
    add('mesa-de-piquenique',4231,-3588.5,.24);
    add('coleta-seletiva',4231,-3599.6);
  }
  for (const lot of lots) {
    const item = forecourt(lot);
    if (!item) continue;
    const { x,z,fx,fz,size,type,yaw } = lot;
    const [,w,d] = furniture[item];
    const { front,half } = buildings[type];
    const side = size*half - w;
    if (side-w < 1.65) continue;
    for (const sign of [1,-1]) {
      const offset = sign*side;
      const face = size*front;
      const depth = item === 'abrigo-de-onibus' ? pack.clearance(x,z,24)-3.6 : face+2.48;
      if (depth-d < face+.6) continue;
      const u = x+fx*depth+fz*offset, v = z+fz*depth-fx*offset;
      const radius = Math.hypot(w,d);
      if (Math.abs(u-tile.i*W)+radius >= W/2 || Math.abs(v-tile.j*D)+radius >= D/2) continue;
      if (pack.clearance(u,v,8,true) < radius+1.45) continue;
      if (sites.some(s => Math.hypot(s.x-u,s.z-v) < (s.item === item ? 75 : 9))) continue;
      const end = item === 'abrigo-de-onibus' ? Infinity : depth+d+1;
      const platform = item === 'abrigo-de-onibus' || depth+d+.9 > face+3.5 ? { lot, side: sign, end } : undefined;
      sites.push({ item, x: u, z: v, yaw, platform });
      break;
    }
  }
  return sites;
}
