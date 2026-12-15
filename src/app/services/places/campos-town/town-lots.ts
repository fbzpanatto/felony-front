import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { TERRAIN_STEP } from '../real-road/road-mesh';
import { hash2 } from '../../../models/utils';
import type { Terrace } from './town-earthworks';
import { grove } from './town-habitat';
import type { TownPack, TownTile } from './town-pack';

export const urbanBuildings = {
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

function district(pack: TownPack, tile: TownTile, site: Terrace, x: number, z: number): Building {
  // Pin unique landmarks to surveyed terraces, independent of tile iteration order.
  if (site[0] === 244743 && site[2] === -225328) return 'chocolateria';
  if (site[0] === 246460 && site[2] === -228387) return 'loja-com-apartamentos';
  if (site[0] === 223430 && site[2] === -234978) return 'casa-serrana';
  if (site[0] === 400814 && site[2] === -274313) return 'oficina-urbana';
  if (site[0] === 333892 && site[2] === -333208) return 'edificio-comercial';
  if (site[0] === 387588 && site[2] === -322642) return 'estacao-da-vila';
  if (site[0] === 381378 && site[2] === -386192) return 'capela-da-serra';
  const street = pack.manifest.roads[site[3]].name ?? '';
  const capivari = Math.hypot(x - 4061, z + 3626);
  const shopping = /Macedo Soares|Vitor Godinho|Djalma Forjaz|Paulo Ribas|Marconde Machado/.test(street);
  const roll = hash2(site[2], site[0]);
  let neighbors = 0;
  for (let i = tile.i-1; i <= tile.i+1; i++) for (let j = tile.j-1; j <= tile.j+1; j++) {
    for (const other of pack.tile(i,j)?.terraces ?? []) {
      if (other !== site && (other[0]-site[0])**2 + (other[2]-site[2])**2 < 15000**2) neighbors++;
    }
  }
  if (shopping && capivari < 540 && roll < .3) return 'chocolateria';
  if (capivari < 320 || (shopping && capivari < 800 && roll < .78)) return 'comercial-capivari';
  const tourist = capivari < 1100 || /Jaguaribe|Adhemar|Ademar|Emílio Ribas|Engenheiro Gustavo Kaiser/.test(street);
  if (tourist && (shopping || roll < (capivari < 650 ? .54 : .32))) return 'pousada-enxaimel';
  const variant = hash2(site[0] + 17, site[2]);
  const urban = hash2(site[0], site[2] + 93);
  if (capivari > 850 && neighbors >= 2 && site[1] < 6000 && urban < .48) {
    if (!tourist && capivari > 1800 && neighbors <= 6 && variant < .24) {
      return variant < .095 ? 'galpao-industrial' : 'oficina-urbana';
    }
    if (variant < .33) return 'casa-terrea-urbana';
    if (variant < .56) return 'sobrado-geminado';
    if (variant < .67) return 'mercado-de-bairro';
    if (variant < .8) return 'loja-com-apartamentos';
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
    return neighbors <= 3 && roll < .31 ? 'cabana-triangular' : 'chale-alpino';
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
  const selected = district(pack, tile, site, x, z);
  const preferred = edge < 10 && selected.startsWith('casa-') ? 'casa-serrana' : selected;
  const small = buildings[preferred].frontage === 'wood';
  if (edge < 10) floor = acrossSeam(tile, floor);
  const fallback = preferred.startsWith('residencial-') ? 'casa-serrana' : 'chale-alpino';
  let type: Building = !small && edge < 12 ? fallback : preferred;
  let size = buildings[type].size + hash2(site[0], site[2]) - .5;
  let pad = foundation(x,y,z,fx,fz,type,size,floor);
  while (pad.rise > (edge < 10 ? .15 : .2)) {
    if (size > buildings[type].min) {
      size = Math.max(buildings[type].min, size - .5);
    } else {
      if (type === 'chale-alpino' || type === 'casa-serrana') break;
      type = fallback;
      size = buildings[type].size;
    }
    pad = foundation(x,y,z,fx,fz,type,size,floor);
  }
  return { x, z, yaw, fx, fz, type, size, base: pad.base - (edge < 10 ? .125 : .055), corners: pad.corners };
}

export type Lot = ReturnType<typeof planLot>;
