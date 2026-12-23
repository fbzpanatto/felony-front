import { facadeNight } from './facade-night';
import { detectMultiDraw, drawFacade, groupFacades } from './facade-batch';
import { batchTown } from './town-batches';
import { compactLevels } from './town-geometry';
import { drain, pacer } from '../../city/street-pacer';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { hash2 } from '../../../models/utils';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { onChunkView } from '../../graphics/chunk-view-cull';
import type { TownPack, TownTile } from './town-pack';
import type { TownBarriers } from './town-walls';
import { facade, hillside, hillsideMaterial, storeyHeight, storeys, upperStorey } from './hillside-houses';
import { BuildingShadows } from './building-shadows';
import { paintAccess, type TownAccess } from './town-access';
import { buildings, urbanBuildings, planLot, type Building, type Lot } from './town-lots';

type House = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
type Asset = Building | typeof upperStorey;
type Models = Map<Asset, House[]>;
let pending: Promise<Models> | undefined;

export function houseAssets(): Promise<Models> {
  return pending ??= loadModels().catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
}

async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader();
  const models = new Map<Asset, House[]>();
  const atlases = new Map<T.Material,Uint8Array>();
  const load = async (path: string, modular: boolean, type: Asset): Promise<House> => {
    const { scene,parser } = await loader.loadAsync(path);
    const model = scene.getObjectByProperty('isMesh', true);
    if (!(model instanceof T.Mesh) || !(model.material instanceof T.MeshStandardMaterial) || !model.material.map) {
      throw new Error('Invalid Campos building: ' + path);
    }
    if (modular) {
      hillsideMaterial(model.material);
      const image = parser.json.images?.[0]?.bufferView;
      if (Number.isInteger(image)) atlases.set(model.material,new Uint8Array(await parser.getDependency('bufferView',image)));
    }
    model.material.name = type;
    facadeNight(model.material, [model.material.name]);
    compactLevels([model.geometry]);
    model.geometry.computeBoundingSphere();
    return model as House;
  };
  const results = await Promise.allSettled(([...Object.keys(buildings), upperStorey] as Asset[]).map(async type => {
    const modular = type === hillside || type === upperStorey;
    const urban = type === upperStorey || type in urbanBuildings;
    const base = urban ? '/assets/buildings/urban/' : '/assets/places/campos-town/houses/';
    const file = type + '.glb';
    const full = await load(base + file, modular, type);
    const levels = [full];
    models.set(type, levels);
    if (!urban) return;
    const reduced = await Promise.allSettled([1, 2].map(level => load(base + 'lod' + level + '/' + file, modular, type)));
    for (const result of reduced) {
      if (result.status === 'rejected') console.warn('Campos LOD unavailable', result.reason);
      levels.push(result.status === 'fulfilled' ? result.value : levels[levels.length - 1]);
    }
  }));
  for (const result of results) {
    if (result.status === 'rejected') console.warn('Campos building unavailable', result.reason);
  }
  if (!models.size) throw new Error('No Campos buildings available');
  const ground = models.get(hillside), upper = models.get(upperStorey);
  if (ground && upper) upper.forEach((floor,i) => {
    const shared = ground[i]?.material, original = floor.material;
    const a = shared && atlases.get(shared), b = atlases.get(original);
    if (!shared || shared === original || !a || !b || a.length !== b.length || !a.every((v,k) => v === b[k]) ||
        shared.roughness !== original.roughness || shared.metalness !== original.metalness) return;
    floor.material = shared;
    original.map?.dispose();
    original.dispose();
  });
  const urbanTypes: Building[] = ['sobrado-estreito','casa-terrea-urbana','loja-com-apartamentos','sobrado-geminado',
    'loja-com-arcadas','clinica-compacta','bloco-residencial','mercado-de-bairro'];
  const local: Building[] = ['casa-serrana','casa-hortensias','casa-araucaria','chale-alpino',
    'residencial-pinhal','residencial-mantiqueira','residencial-serrano','pousada-enxaimel'];
  for (const level of [2,1,0]) {
    const choices = level ? urbanTypes : local;
    groupFacades(choices.flatMap(type => models.get(type)?.[level] ?? []));
  }
  return models;
}

const box = new T.Box3();
const sphere = new T.Sphere();
const eye = new T.Vector3();
const tones = [0xfff5e7, 0xe4e5dd, 0xffe6d7, 0xf4f1ff, 0xffffff].map(color => new T.Color(color));

export function townHouses(...args: Parameters<typeof townHouseSteps>) {
  return drain(townHouseSteps(...args));
}

export function* townHouseSteps(root: T.Group, pack: TownPack, tile: TownTile, models: Models, barriers: TownBarriers,
                           floor: (x: number, z: number) => number, overlay?: T.CanvasTexture, access?: TownAccess) {
  const ctx = (overlay?.image as HTMLCanvasElement | undefined)?.getContext('2d');
  const pause = pacer();
  const batches = new Map<Building, Lot[]>();
  for (let i = tile.i - 1; i <= tile.i + 1; i++) for (let j = tile.j - 1; j <= tile.j + 1; j++) {
    const owner = pack.tile(i,j);
    if (!owner || (!ctx && !access && owner !== tile)) continue;
    for (const site of owner.terraces ?? []) {
      if (Math.abs(site[0]/100 - tile.i*W) > W/2+28 || Math.abs(site[2]/100 - tile.j*D) > D/2+28) continue;
      if (pause()) yield;
      const lot = planLot(pack, owner, site, floor);
      if (!models.has(lot.type)) continue;
      if (!lot.interior) access?.add(lot);
      if (ctx) paintAccess(ctx, tile, lot, pack);
      if (owner !== tile) continue;
      lot.corners.forEach(([a,b], k) => {
        const [c,d] = lot.corners[(k+1)%4];
        barriers.add(a,b,c,d);
      });
      const lots = batches.get(lot.type) ?? [];
      lots.push(lot);
      batches.set(lot.type, lots);
    }
  }
  const shadows = new BuildingShadows();
  for (const [type, lots] of batches) {
    if (pause()) yield;
    const upper = type === hillside ? models.get(upperStorey) : undefined;
    renderLots(root, type, models.get(type)!, lots, shadows, upper);
  }
  shadows.attach(root);
  return Array.from(batches.values()).flat();
}

export function houseLevel(distanceSq: number, previous: number): number {
  if (distanceSq < (previous === 0 ? 42 : 36) ** 2) return 0;
  return distanceSq < (previous === 2 ? 72 : 80) ** 2 ? 1 : 2;
}

interface Instance {
  bounds: T.Sphere;
  box: T.Box3;
  matrix: T.Matrix4;
  color: T.Color;
  level: number;
}

function renderLots(root: T.Group, type: Building, models: House[], lots: Lot[], shadows: BuildingShadows, upper?: House[]) {
  const ground: Instance[] = [], floors: Instance[] = [];
  for (const lot of lots) {
    const { x, z, yaw, size, base } = lot;
    const vertical = Math.max(size, buildings[type].size * .94);
    const count = upper ? storeys(lot) : 1;
    const matrix = new T.Matrix4().makeRotationY(yaw).scale(new T.Vector3(size, vertical, size)).setPosition(x,base,z);
    shadows.add(models[0].geometry, count === 1 ? matrix : matrix.clone().scale(new T.Vector3(1, count, 1)));
    for (let floor = 0; floor < count; floor++) {
      const transform = floor ? matrix.clone().setPosition(x, base + floor * vertical * storeyHeight, z) : matrix;
      const color = type === hillside ? facade(lot, floor) : tones[Math.floor(hash2(Math.round(100*z), Math.round(100*x)) * tones.length)];
      const choices = floor ? upper! : models;
      const geometry = choices[0].geometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      const bounds = geometry.boundingSphere!.clone().applyMatrix4(transform);
      const box = geometry.boundingBox!.clone();
      for (const lod of choices) {
        if (!lod.geometry.boundingBox) lod.geometry.computeBoundingBox();
        box.union(lod.geometry.boundingBox!);
      }
      box.applyMatrix4(transform);
      (floor ? floors : ground).push({ bounds, box, matrix: transform, color, level: -1 });
    }
  }
  renderInstances(root, type, models, ground);
  if (upper && floors.length) renderInstances(root, upperStorey, upper, floors);
}

function renderInstances(root: T.Group, type: Asset, models: House[], houses: Instance[]) {
  const meshes = models.map((model, level) => {
    const mesh = new T.InstancedMesh(model.geometry, model.material, houses.length);
    mesh.name = 'Campos · ' + type + (level ? ' · LOD' + level : '');
    mesh.receiveShadow = true;
    mesh.onBeforeRender = detectMultiDraw;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    houses.forEach(({ matrix, color }, index) => {
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color);
    });
    mesh.instanceColor!.setUsage(T.DynamicDrawUsage);
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });
  const slots = meshes.map(() => houses.slice());
  const changed = meshes.map(() => false);
  onChunkView(root, (camera, frustum, offset, focus, _frame, scene) => {
    if (focus) eye.copy(focus);
    else eye.copy(camera.position).sub(offset);
    for (const mesh of meshes) mesh.count = 0;
    for (const house of houses) {
      const distanceSq = eye.distanceToSquared(house.bounds.center);
      if (distanceSq > 190 ** 2) continue;
      sphere.copy(house.bounds).translate(offset);
      if (!frustum.intersectsSphere(sphere)) continue;
      house.level = meshes.length === 1 ? 0 : houseLevel(distanceSq, house.level);
      if (!frustum.intersectsBox(box.copy(house.box).translate(offset))) continue;
      const mesh = meshes[house.level];
      const slot = mesh.count++;
      if (slots[house.level][slot] === house) continue;
      slots[house.level][slot] = house;
      changed[house.level] = true;
      mesh.setMatrixAt(slot, house.matrix);
      mesh.setColorAt(slot, house.color);
    }
    for (let i = 0; i < meshes.length; i++) {
      const mesh = meshes[i];
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      if (!drawFacade(scene,mesh)) batchTown(scene,mesh);
      if (!changed[i]) continue;
      changed[i] = false;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  });
}
