import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { TERRAIN_STEP } from '../real-road/road-mesh';
import { hash2 } from '../../../models/utils';
import type { Terrace } from './town-earthworks';
import { hillside } from './hillside-houses';
import { grove } from './town-habitat';
import type { TownPack, TownTile } from './town-pack';
export const COURTYARD_REACH = 15;
/** Homes behind the first row. They have no gate on the street. */
export const INTERIOR_REACH = 14;

export const urbanBuildings = {
  [hillside]: { frontage: 'wood', half: .506, back: .431, front: .478, size: 8, min: 7.5 },
  'clinica-compacta': { frontage: 'public', half: .475, back: .418, front: .39, size: 13.5, min: 11.5 },
  'deposito-duplo': { frontage: 'public', half: .487, back: .39, front: .37, size: 18, min: 13.5 },
  'escola-de-bairro': { frontage: 'public', half: .49, back: .25, front: .31, size: 21, min: 17 },
  'hotel-urbano': { frontage: 'public', half: .39, back: .308, front: .27, size: 18, min: 16 },
  'loja-com-arcadas': { frontage: 'public', half: .486, back: .328, front: .323, size: 11.5, min: 10 },
  'sobrado-estreito': { frontage: 'wood', half: .318, back: .433, front: .445, size: 12.5, min: 10.5 },
  'casa-terrea-urbana': { frontage: 'wood', half: .46, back: .44, front: .48, size: 11, min: 9.5 },
  'sobrado-geminado': { frontage: 'stone', half: .48, back: .415, front: .42, size: 13, min: 11 },
  'bloco-residencial': { frontage: 'stone', half: .48, back: .395, front: .32, size: 16, min: 13 },
  'torre-residencial': { frontage: 'stone', half: .335, back: .23, front: .23, size: 25, min: 21 },
  'loja-com-apartamentos': { frontage: 'public', half: .45, back: .36, front: .25, size: 15, min: 12 },
  'mercado-de-bairro': { frontage: 'public', half: .485, back: .42, front: .31, size: 16, min: 13 },
  'edificio-comercial': { frontage: 'public', half: .395, back: .36, front: .25, size: 18, min: 15 },
  'oficina-urbana': { frontage: 'public', half: .48, back: .39, front: .39, size: 15, min: 12 },
  'galpao-industrial': { frontage: 'public', half: .425, back: .48, front: .475, size: 16, min: 14 },
} as const;

export const buildings = {
  ...urbanBuildings,
  'capela-da-serra': { frontage: 'chapel', half: .275, back: .455, front: .465, size: 16, min: 13.5 },
  'estacao-da-vila': { frontage: 'public', half: .475, back: .245, front: .245, size: 21, min: 17 },
  'chocolateria': { frontage: 'public', half: .472, back: .368, front: .376, size: 12.8, min: 11 },
  'cabana-triangular': { frontage: 'wood', half: .393, back: .45, front: .466, size: 9.2, min: 8.2 },
  'casa-araucaria': { frontage: 'wood', half: .472, back: .301, front: .299, size: 14.6, min: 11.6 },
  'casa-hortensias': { frontage: 'wood', half: .466, back: .375, front: .405, size: 12.8, min: 10.4 },
  'residencial-mantiqueira': { frontage: 'stone', half: .47, back: .267, front: .273, size: 20, min: 15.5 },
  'residencial-pinhal': { frontage: 'stone', half: .415, back: .331, front: .331, size: 20, min: 16 },
  'casa-serrana': { frontage: 'wood', half: .45, back: .38, front: .41, size: 11.2, min: 9.2 },
  'chale-alpino': { frontage: 'wood', half: .375, back: .415, front: .415, size: 11.6, min: 9.6 },
  'pousada-enxaimel': { frontage: 'stone', half: .372, back: .486, front: .478, size: 16, min: 13.5 },
  'residencial-serrano': { frontage: 'stone', half: .465, back: .324, front: .348, size: 20, min: 15.5 },
  'comercial-capivari': { frontage: 'public', half: .477, back: .313, front: .314, size: 18, min: 13.8 },
} as const;

export type Building = keyof typeof buildings;
type Floor = (x: number, z: number) => number;

const smallHomes: readonly Building[] = ['casa-serrana','sobrado-estreito','casa-terrea-urbana','casa-hortensias','chale-alpino'];
const smallShops: readonly Building[] = ['loja-com-arcadas','loja-com-apartamentos','chocolateria','clinica-compacta'];

function district(pack: TownPack, tile: TownTile, site: Terrace, x: number, z: number): Building {
  // Pin unique landmarks to surveyed terraces, independent of tile iteration order.
  if (site[0] === 114498 && site[2] === -68228) return 'clinica-compacta';
  if (site[0] === 384787 && site[2] === -268441) return 'edificio-comercial';
  if (site[0] === 208707 && site[2] === -131173) return 'loja-com-arcadas';
  if (site[0] === 490447 && site[2] === -452299) return 'mercado-de-bairro';
  if (site[0] === 178736 && site[2] === -252226) return 'chocolateria';
  if (site[0] === -136877 && site[2] === -206969) return 'loja-com-apartamentos';
  if (site[0] === 244743 && site[2] === -225328) return 'chocolateria';
  if (site[0] === 246460 && site[2] === -228387) return 'loja-com-apartamentos';
  if (site[0] === 223430 && site[2] === -234978) return 'casa-serrana';
  if (site[0] === 400814 && site[2] === -274313) return 'oficina-urbana';
  if (site[0] === 333892 && site[2] === -333208) return 'edificio-comercial';
  if (site[0] === 387588 && site[2] === -322642) return 'estacao-da-vila';
  if (site[0] === 381378 && site[2] === -386192) return 'capela-da-serra';
  if (site[3] === 268134077 && site[2] >= -3500 && site[2] <= 100) {
    return site[2] < 0 ? 'galpao-industrial' : 'deposito-duplo';
  }
  const road = pack.manifest.roads[site[3]];
  const street = road.name ?? '';
  const capivari = Math.hypot(x - 4061, z + 3626);
  const shopping = /Macedo Soares|Vitor Godinho|Djalma Forjaz|Paulo Ribas|Marconde Machado/.test(street);
  const roll = hash2(site[2], site[0]);
  let neighbors = 0;
  for (let i = tile.i-1; i <= tile.i+1; i++) for (let j = tile.j-1; j <= tile.j+1; j++) {
    for (const other of pack.tile(i,j)?.terraces ?? []) {
      if (other[6] === undefined && other !== site && (other[0]-site[0])**2 + (other[2]-site[2])**2 < 15000**2) neighbors++;
    }
  }
  const variant = hash2(site[0] + 17, site[2]);
  const urban = hash2(site[0], site[2] + 93);
  const tourist = capivari < 1100 || /Jaguaribe|Adhemar|Ademar|Emílio Ribas|Engenheiro Gustavo Kaiser/.test(street);
  if (site[6] === INTERIOR_REACH) {
    if (Math.abs(pack.naturalHeight(tile,x+8*site[4]/1000,z+8*site[5]/1000)-site[1]/100) > 1.5) return hillside;
    if (neighbors >= 8 && variant < .3) return variant < .08 ? 'torre-residencial' : 'bloco-residencial';
    return urban < .36 ? 'sobrado-estreito' : urban < .7 ? 'casa-terrea-urbana' : 'sobrado-geminado';
  }
  if (site[6] === COURTYARD_REACH) {
    if (shopping || capivari < 450) return variant < .55 ? 'loja-com-arcadas' : 'chocolateria';
    if (Math.abs(pack.naturalHeight(tile,x,z)-site[1]/100) > 2) return hillside;
    if (road.highway !== 'residential' || neighbors >= 8) {
      if (variant < .25) return 'loja-com-apartamentos';
      if (variant < .42) return 'bloco-residencial';
      if (variant < .52) return 'mercado-de-bairro';
    }
    if (neighbors < 3 && variant < .33) return 'cabana-triangular';
    return variant < .55 ? 'sobrado-estreito' : variant < .78 ? 'casa-terrea-urbana' : 'sobrado-geminado';
  }
  if (shopping || capivari < 320) {
    if (roll < .16) return 'chocolateria';
    if (roll < .33) return 'loja-com-arcadas';
    if (roll < .47) return 'pousada-enxaimel';
    if (roll < .6) return 'loja-com-apartamentos';
    return 'comercial-capivari';
  }
  if (capivari > 1100 && /^(residential|living_street)$/.test(road.highway) &&
      Math.abs(x - tile.i * W) < W/2 - 12 && Math.abs(z - tile.j * D) < D/2 - 12) {
    const dx = pack.naturalHeight(tile, x + 10, z) - pack.naturalHeight(tile, x - 10, z);
    const dz = pack.naturalHeight(tile, x, z + 10) - pack.naturalHeight(tile, x, z - 10);
    const rise = Math.hypot(dx, dz);
    if (rise >= 2.4 && roll < (rise >= 4 ? .61 : .38)) return hillside;
  }
  if (/^(primary|secondary|tertiary)$/.test(road.highway) && neighbors >= 3 && site[1] < 7500) {
    if (tourist && roll < .28) return variant < .55 ? 'pousada-enxaimel' : 'hotel-urbano';
    if (variant < .16) return 'loja-com-arcadas';
    if (variant < .35) return 'loja-com-apartamentos';
    if (variant < .46) return 'mercado-de-bairro';
    if (variant < .53) return 'clinica-compacta';
    if (variant < .66) return 'edificio-comercial';
    if (variant < .77 && neighbors >= 10) return 'torre-residencial';
    if (variant < .9) return 'bloco-residencial';
    return tourist ? 'comercial-capivari' : 'sobrado-geminado';
  }
  if (tourist && roll < (capivari < 650 ? .54 : .32)) return 'pousada-enxaimel';
  if (capivari > 850 && neighbors >= 2 && site[1] < 6000 && urban < .48) {
    if (!tourist && capivari > 1800 && neighbors <= 6 && variant < .24) {
      if (variant < .095) return 'galpao-industrial';
      return variant < .17 ? 'deposito-duplo' : 'oficina-urbana';
    }
    if (variant < .05 && neighbors >= 5) return 'escola-de-bairro';
    if (variant < .1) return 'clinica-compacta';
    if (variant < .33) return 'casa-terrea-urbana';
    if (variant < .45) return 'sobrado-estreito';
    if (variant < .56) return 'sobrado-geminado';
    if (variant < .67) return 'mercado-de-bairro';
    if (variant < .735) return 'loja-com-arcadas';
    if (variant < .8) return 'loja-com-apartamentos';
    if (variant < .845 && (tourist || neighbors >= 5)) return 'hotel-urbano';
    if (variant < .89) return 'bloco-residencial';
    if (neighbors >= 5) return variant < .96 ? 'edificio-comercial' : 'torre-residencial';
    return 'casa-terrea-urbana';
  }
  if (neighbors >= 7 && roll > .46) {
    if (variant < .33) return 'residencial-mantiqueira';
    return variant < .66 ? 'residencial-pinhal' : 'residencial-serrano';
  }
  const relief = Math.abs(pack.naturalHeight(tile,x,z) - site[1]/100);
  if (neighbors <= 5 && (site[1] > 7500 || grove(x,z) > .64 || relief > 1.35)) {
    return roll < .31 ? 'cabana-triangular' : 'chale-alpino';
  }
  if (variant < .33) return 'casa-araucaria';
  return variant < .66 ? 'casa-hortensias' : 'casa-serrana';
}

// Outside its tile the ground sampler returns raw heights. Match the adjacent terrain triangles.
export function acrossSeam(tile: TownTile, floor: Floor): Floor {
  const step = TERRAIN_STEP;
  return (x,z) => {
    if (x >= tile.minX && x <= tile.minX + W && z >= tile.minZ && z <= tile.minZ + D) return floor(x,z);
    const a = Math.floor(x/step)*step, b = Math.floor(z/step)*step;
    const u = (x-a)/step, v = (z-b)/step;
    const right = floor(a+step,b), bottom = floor(a,b+step);
    if (u+v <= 1) return (1-u-v)*floor(a,b) + u*right + v*bottom;
    return (u+v-1)*floor(a+step,b+step) + (1-u)*bottom + (1-v)*right;
  };
}

function foundation(x: number, y: number, z: number, fx: number, fz: number, type: Building, size: number, floor: Floor) {
  const { half, back, front } = buildings[type];
  const corners = [[-half,-back],[half,-back],[half,front],[-half,front]].map(([u,v]) =>
    [x + size*(u*fz + v*fx), z + size*(v*fz - u*fx)]);
  let base = y, top = y;
  corners.forEach(([a,b], k) => {
    const [c,d] = corners[(k+1)%4];
    for (let j = 0; j < 20; j++) {
      const level = floor(a + (c-a)*j/20, b + (d-b)*j/20);
      base = Math.min(base, level);
      top = Math.max(top, level);
    }
  });
  return { corners, base, rise: top - base };
}

export function planLot(pack: TownPack, tile: TownTile, site: Terrace, floor: Floor) {
  const x = site[0]/100, y = site[1]/100, z = site[2]/100;
  const yaw = Math.atan2(site[4],site[5]), fx = Math.sin(yaw), fz = Math.cos(yaw);
  const edge = Math.min(W/2 - Math.abs(x - tile.i*W), D/2 - Math.abs(z - tile.j*D));
  const preferred = district(pack, tile, site, x, z);
  const small = buildings[preferred].frontage === 'wood';
  if (edge < 10) floor = acrossSeam(tile, floor);
  const compact = buildings[preferred].frontage === 'public' ? smallShops : smallHomes;
  const fallback = compact[Math.floor(hash2(site[2]+29,site[0]) * compact.length)];
  const clearance = pack.clearance(x,z) - 5.1;
  let type: Building = edge < 10 ? (site[0] % 2 ? 'chale-alpino' : 'casa-serrana')
    : !small && edge < 12 ? fallback : preferred;
  let size = buildings[type].size + hash2(site[0], site[2]) - .5;
  if (edge < 10) size = buildings[type].min;
  let pad = foundation(x,y,z,fx,fz,type,size,floor);
  while (pad.rise > (edge < 10 ? .15 : .18) || pad.corners.some(([a,b]) => Math.hypot(a-x,b-z) >= clearance)) {
    if (size > buildings[type].min) {
      size = Math.max(buildings[type].min, size - .5);
    } else {
      if (type === 'chale-alpino' || type === 'casa-serrana') break;
      type = type === fallback ? 'casa-serrana' : fallback;
      size = buildings[type].size;
    }
    pad = foundation(x,y,z,fx,fz,type,size,floor);
  }
  return { x, z, yaw, fx, fz, type, size, base: pad.base - .065, corners: pad.corners, interior: site[6] === INTERIOR_REACH };
}

export type Lot = ReturnType<typeof planLot>;
