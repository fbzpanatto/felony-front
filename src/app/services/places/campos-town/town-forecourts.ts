import * as T from 'three';
import { hash2 } from '../../../models/utils';
import { TILE_WIDTH_M as W, TILE_DEPTH_M as D } from '../../../models/world-descriptor';
import { parkedCar } from '../../city/building-kit/props';
import { merged } from '../../city/building-kit/geometry';
import { furniture, type Site } from './furniture-plan';
import { buildings, type Lot } from './town-lots';
import type { TownPack, TownTile } from './town-pack';
import { parkBatch } from './park-lod';

type Stall = { lot: Lot; side: number; x: number; y: number; z: number };

export function parkingPlan(pack: TownPack, tile: TownTile, lots: readonly Lot[], sites: readonly Site[],
                            floor: (x: number, z: number) => number) {
  const stalls: Stall[] = [];
  for (const lot of lots) {
    const { x, z, fx, fz, size, type } = lot;
    const { frontage, half, front } = buildings[type];
    if (frontage !== 'public' || type === 'escola-de-bairro' || type === 'oficina-urbana') continue;
    if (Math.hypot(x-4008,z+2743)<45 || Math.hypot(x-3339,z+3332)<45) continue;
    const offset = size*half-1.4, depth = size*front+3.2;
    if (offset < 4.3) continue;
    const first = hash2(x,z) < .5 ? 1 : -1;
    for (const side of [first,-first]) {
      const a = x+fx*depth+fz*side*offset, b = z+fz*depth-fx*side*offset;
      if (Math.abs(a-tile.i*W)+3 >= W/2 || Math.abs(b-tile.j*D)+3 >= D/2) continue;
      if (sites.some(s => {
        const [,w,d] = furniture[s.item];
        return Math.hypot(a-s.x,b-s.z) < 3+Math.hypot(w,d);
      }) || stalls.some(s => Math.hypot(a-s.x,b-s.z)<8)) continue;
      const heights = [floor(a,b)];
      for (const u of [-1.25,1.25]) for (const v of [-2.45,0,2.45]) {
        const px = a+fz*u+fx*v, pz = b-fx*u+fz*v;
        if (pack.clearance(px,pz,10,true)<4) continue;
        heights.push(floor(px,pz));
      }
      const y = Math.min(...heights);
      if (heights.length !== 7 || Math.max(...heights)-y > .12) continue;
      stalls.push({ lot, side, x:a, y, z:b });
      break;
    }
  }
  return stalls;
}

const paint = new T.MeshStandardMaterial({ roughness: .5 });
const trim = new T.MeshStandardMaterial({ color: 0x232935 });
const palette = [0xf1efe8,0x52697b,0xc44536,0x366163,0xc1c3c6,0x39425a];
let details: T.BufferGeometry;

export function parkedCars(root: T.Group, stalls: Stall[]) {
  if (!stalls.length) return;
  if (!details) {
    const parts = [parkedCar(true)];
    for (const x of [-.83,.83]) for (const z of [-1.32,1.32]) {
      parts.push(new T.CylinderGeometry(.31,.31,.21,10).rotateZ(Math.PI/2).translate(x,.31,z));
    }
    details = merged(parts);
    details.computeBoundingSphere();
  }
  const body = parkedCar(false);
  if (!body.boundingSphere) body.computeBoundingSphere();
  const matrices = stalls.map(({ lot,x,y,z }) => new T.Matrix4().makeRotationY(lot.yaw).setPosition(x,y,z));
  const colors = stalls.map(({ x,z }) => palette[Math.floor(hash2(z,x)*palette.length)]);
  parkBatch(root,'Campos · Estacionamento',[body],paint,matrices,55,colors);
  parkBatch(root,'Campos · Rodas e vidros',[details],trim,matrices,55);
}
