import { lookoutSite, picnicSite, squareSiteAt, stops } from './square-sites';
import type { TownTile } from './town-pack';
import type { Terrace } from './town-earthworks';
import type { Item } from './furniture-plan';

interface Square {
  site: Terrace;
  fixtures: readonly (readonly [Item, number, number, number])[];
}

const services = ['banca-de-revistas','barraca-de-frutas','carrinho-de-sorvete','mapa-do-parque'] as const;
const squares: Square[] = stops.map((site,i) => ({
  site, fixtures: [
    ['abrigo-de-onibus',2.55,2.6,0], [services[i],-3,-2,Math.PI/2],
    [i%2 ? 'coleta-seletiva' : 'bebedouro-de-parque',3,-3,-Math.PI/2],
  ],
}));
squares.push({
  site: picnicSite,
  fixtures: [
    ['pergolado-com-trepadeira',-2.5,-2,0], ['mesa-de-piquenique',-2.5,-2,0],
    ['carrinho-de-sorvete',3,1,-Math.PI/2], ['bebedouro-de-parque',3,-3,-Math.PI/2],
  ],
}, {
  site: lookoutSite,
  fixtures: [
    ['binoculo-de-mirante',0,-4,Math.PI], ['mapa-do-parque',3.5,2,-Math.PI/2],
    ['mesa-de-piquenique',-3,-1,Math.PI/2], ['bebedouro-de-parque',3.5,-2,-Math.PI/2],
  ],
});

export function squareAt(tile: TownTile) {
  const site = squareSiteAt(tile);
  return site && squares.find(square => square.site === site);
}

export function squarePoint(site: Terrace, u: number, v: number) {
  const yaw = Math.atan2(site[4],site[5]), fx = Math.sin(yaw), fz = Math.cos(yaw);
  return { x:site[0]/100+fz*u+fx*v, z:site[2]/100-fx*u+fz*v, yaw };
}

export function squareEntrance(x: number, z: number) {
  for (const { site } of squares) {
    const dx = x-site[0]/100, dz = z-site[2]/100;
    if (Math.abs(dx)>18 || Math.abs(dz)>18) continue;
    const along = (dx*site[4]+dz*site[5])/1000;
    if (along>11 && along<18) return 1.85-Math.abs(dx*site[5]-dz*site[4])/1000;
  }
  return -Infinity;
}
