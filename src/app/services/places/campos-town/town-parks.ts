import { boardwalk } from './girardi-boardwalk';
import { ownsWalk } from './girardi-walk';
import { townNight } from './town-night';
import { weatherShelter } from './shelter-finish';
import { CAMPOS_TOP } from '../../../models/world-descriptor';
import { CAPIVARI_LINE } from './bus-line';
import type { TownPassengers } from './town-passengers';
import { compactLevels } from './town-geometry';
import { paintAccess, paintSquare } from './town-access';
import { gardenBeds } from './park-gardens';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { parkBatch, parkLevels } from './park-lod';
import type { Lot } from './town-lots';
import { furniturePlan, furniture, type Item } from './furniture-plan';
import type { TownPack, TownTile } from './town-pack';
import { domingosTile, chavesTile, gazeboTile, capivariTile } from './park-surfaces';
import type { TownBarriers } from './town-walls';
import type { TownWater } from './town-water';

type Model = { levels: T.BufferGeometry[]; material: T.MeshStandardMaterial };
type Placement = readonly [x: number, y: number, z: number, yaw: number];
const cache = new Map<string, Promise<Model>>();

function asset(name: string, waterline: number) {
  const cached = cache.get(name);
  if (cached) return cached;
  const pending = new GLTFLoader().loadAsync('/assets/places/campos-town/parks/' + name + '.glb').then(async ({scene}) => {
    const mesh = scene.getObjectByProperty('isMesh', true);
    if (!(mesh instanceof T.Mesh) || !(mesh.material instanceof T.MeshStandardMaterial) || !mesh.material.map) {
      throw new Error('Invalid park model ' + name);
    }
    const levels = await parkLevels(mesh.geometry,waterline).catch((error: unknown) => {
      console.warn('Keeping full park model', name, error);
      return [mesh.geometry as T.BufferGeometry];
    });
    compactLevels(levels);
    if (name === 'abrigo-de-onibus') weatherShelter(mesh.material);
    return { levels, material: mesh.material };
  }).catch((error: unknown) => {
    cache.delete(name);
    throw error;
  });
  cache.set(name, pending);
  return pending;
}

function fence(edges: TownBarriers, [x,,z,yaw]: Placement, w: number, d: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (const a of [-1, 1]) {
    const u = a*w*c, v = -a*w*s, p = a*d*s, q = a*d*c;
    edges.add(x+u+p,z+v+q,x+u-p,z+v-q);
    edges.add(x+u+p,z+v+q,x-u+p,z-v+q);
  }
}

export function townParks(root: T.Group, tile: TownTile, floor: (x: number, z: number) => number,
                          water: TownWater, edges: TownBarriers, pack: TownPack, lots: readonly Lot[], overlay: T.CanvasTexture,
                          passengers: TownPassengers) {
  const domingos = domingosTile(tile), chaves = chavesTile(tile);
  const plaza = domingos || gazeboTile(tile) || chaves;
  const batches = new Map<Item, Placement[]>();
  const ctx = (overlay.image as HTMLCanvasElement).getContext('2d')!;
  paintSquare(ctx,tile);
  const visualOnly = new Set<Placement>();
  const sites = furniturePlan(pack,tile,lots);
  for (const { item,x,z,yaw,platform } of sites) {
    const [,w,d] = furniture[item];
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const levels = [-w,w].flatMap(u => [-d,d].map(v => floor(x+u*c+v*s,z-u*s+v*c)));
    const base = Math.min(...levels);
    const slope = Math.max(...levels) - base;
    const steep = slope > .24 && item !== 'chafariz-de-praca';
    if (steep && (item !== 'abrigo-de-onibus' || slope > .34 || !CAPIVARI_LINE.some(stop =>
      Math.hypot(stop.x - CAMPOS_TOP.x - x, stop.z - CAMPOS_TOP.z - z) < 8))) continue;
    if (platform && !steep) {
      paintAccess(ctx,tile,platform.lot,pack,platform.side,platform.end);
    }
    const spots = batches.get(item) ?? [];
    const spot: Placement = [x,base + (steep ? slope/2 : 0) - .025,z,yaw];
    if (steep) visualOnly.add(spot);
    spots.push(spot);
    batches.set(item,spots);
  }
  if (ownsWalk(tile)) {
    gardenBeds(root,false,floor,water,false,{tile,pack});
    boardwalk(root,tile,edges,floor,(name,x,y,z,yaw) => {
      const spots = batches.get(name) ?? [];
      spots.push([x,y,z,yaw]);
      batches.set(name,spots);
    });
  }
  townNight(root, lots, floor, batches.get('lampiao-da-praca') ?? []);
  if (!plaza && !capivariTile(tile) && !batches.size) return;
  let retired = false;
  root.addEventListener('removed', () => { retired = true; });
  for (const [item,spots] of batches) {
    const [size,w,d] = furniture[item];
    place(item,size,spots,w,d);
  }
  if (!plaza && !capivariTile(tile)) return;
  if (!domingos) gardenBeds(root,plaza,floor,water,chaves);

  function place(name: string, size: number, spots: Placement[], w: number, d: number, draft = 0) {
    asset(name,draft/size).then(model => {
      if (retired) return;
      const scale = new T.Vector3(size,size,size);
      const transforms = spots.map(spot => {
        const [x,y,z,yaw] = spot;
        if (name === 'portal-do-parque' || name === 'pergolado-com-trepadeira') {
          for (const u of [-w,w]) for (const v of name === 'portal-do-parque' ? [0] : [-d,d]) {
            const r = name === 'portal-do-parque' ? .39 : .2;
            fence(edges,[x+u*Math.cos(yaw)+v*Math.sin(yaw),y,z-u*Math.sin(yaw)+v*Math.cos(yaw),yaw],r,r);
          }
        } else if (!visualOnly.has(spot)) fence(edges,spot,w,d);
        if (name === 'abrigo-de-onibus') passengers.shelter(root,x,z,yaw,floor);
        return new T.Matrix4().makeRotationY(yaw).scale(scale).setPosition(x,y,z);
      });
      parkBatch(root,'Campos · ' + name,model.levels,model.material,transforms,Math.max(36,size*3.1),undefined,{splitFurniture: ownsWalk(tile)});
    }).catch((error: unknown) => console.warn('Campos park unavailable', name, error));
  }

  if (plaza) {
    const x = domingos ? 1069 : chaves ? 2004 : 1439;
    const z = domingos ? -2201 : chaves ? -2474 : -1116;
    const ring = (r: number, angles: number[]): Placement[] => angles.map(angle => {
      const yaw = angle*Math.PI/180;
      const u = x-r*Math.sin(yaw), v = z-r*Math.cos(yaw);
      return [u,floor(u,v)-.078,v,yaw];
    });
    if (domingos) {
      place('banco-serrano', 1.84, ring(5.1, [-90,30,150]), .9,.32);
      place('lampiao-da-praca', 3.8, ring(5.6, [-110,10,130]), .19,.19);
      place('floreira-hortensias', 1.55, ring(1.4, [0,90,180,270]), .76,.43);
      return;
    }
    if (chaves) {
      place('banco-serrano', 1.84, ring(7.25, [-135,-45,45,135]), .9,.32);
      place('lampiao-da-praca', 3.8, ring(8, [-157,-67,23,113]), .19,.19);
      place('floreira-hortensias', 1.55, ring(7.6, [-113,-23,67,157]), .76,.43);
      return;
    }
    place('gazebo-abernessia', 8.7, [[x,floor(x,z)-.09,z,0]], 3.4,3.55);
    place('banco-serrano', 1.84, ring(7.2, [-90,0,90]), .9,.32);
    place('lampiao-da-praca', 3.8, ring(8, [-123,-32,32,123]), .19,.19);
    place('floreira-hortensias', 1.55, ring(7.3, [-156,-68,68,156]), .76,.43);
    return;
  }

  const lake = water.sample(4203,-3597);
  if (!lake || lake.edge >= 0) return;
  const y = lake.level;
  place('palco-capivari', 17.6, [[4203,y-.66,-3597,Math.PI/2]], 7.9,8.8,.6);
  place('deque-capivari', 4.6, [[4213.2,y-.4,-3597,0]], 2.3,1.7,.32);
  place('pedalinho-cisne', 2.65, [
    [4185,y-.16,-3599,1.1], [4190,y-.16,-3583,-.7], [4178,y-.16,-3589,2.4],
  ], .8,1.28,.14);
}
