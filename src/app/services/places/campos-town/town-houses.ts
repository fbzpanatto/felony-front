import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { hash2 } from '../../../models/utils';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { onChunkView } from '../../graphics/chunk-view-cull';
import type { TownPack, TownTile } from './town-pack';
import type { TownBarriers } from './town-walls';
import { BuildingShadows } from './building-shadows';
import { paintAccess, type TownAccess } from './town-access';
import { buildings, urbanBuildings, planLot, type Building, type Lot } from './town-lots';

type House = T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
type Models = Map<Building, House[]>;
let pending: Promise<Models> | undefined;

export function houseAssets(): Promise<Models> {
  return pending ??= loadModels().catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
}

async function loadModels(): Promise<Models> {
  const loader = new GLTFLoader();
  const models = new Map<Building, House[]>();
  const load = async (path: string): Promise<House> => {
    const { scene } = await loader.loadAsync(path);
    const model = scene.getObjectByProperty('isMesh', true);
    if (!(model instanceof T.Mesh) || !(model.material instanceof T.MeshStandardMaterial) || !model.material.map) {
      throw new Error('Invalid Campos building: ' + path);
    }
    model.geometry.computeBoundingSphere();
    return model as House;
  };
  const results = await Promise.allSettled((Object.keys(buildings) as Building[]).map(async type => {
    const urban = type in urbanBuildings;
    const base = urban ? '/assets/buildings/urban/' : '/assets/places/campos-town/houses/';
    const file = type + '.glb';
    const full = await load(base + file);
    const levels = [full];
    models.set(type, levels);
    if (!urban) return;
    const reduced = await Promise.allSettled([1, 2].map(level => load(base + 'lod' + level + '/' + file)));
    for (const result of reduced) {
      if (result.status === 'rejected') console.warn('Campos LOD unavailable', result.reason);
      levels.push(result.status === 'fulfilled' ? result.value : levels[levels.length - 1]);
    }
  }));
  for (const result of results) {
    if (result.status === 'rejected') console.warn('Campos building unavailable', result.reason);
  }
  if (!models.size) throw new Error('No Campos buildings available');
  return models;
}

const sphere = new T.Sphere();
const eye = new T.Vector3();
const tones = [0xfff5e7, 0xe4e5dd, 0xffe6d7, 0xf4f1ff, 0xffffff].map(color => new T.Color(color));

export function townHouses(root: T.Group, pack: TownPack, tile: TownTile, models: Models, barriers: TownBarriers,
                           floor: (x: number, z: number) => number, overlay?: T.CanvasTexture, access?: TownAccess) {
  const ctx = (overlay?.image as HTMLCanvasElement | undefined)?.getContext('2d');
  const batches = new Map<Building, Lot[]>();
  for (let i = tile.i - 1; i <= tile.i + 1; i++) for (let j = tile.j - 1; j <= tile.j + 1; j++) {
    const owner = pack.tile(i,j);
    if (!owner || (!ctx && !access && owner !== tile)) continue;
    for (const site of owner.terraces ?? []) {
      if (Math.abs(site[0]/100 - tile.i*W) > W/2+28 || Math.abs(site[2]/100 - tile.j*D) > D/2+28) continue;
      const lot = planLot(pack, owner, site, floor);
      if (!models.has(lot.type)) continue;
      access?.add(lot);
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
  for (const [type, lots] of batches) renderLots(root, type, models.get(type)!, lots, shadows);
  shadows.attach(root);
  return Array.from(batches.values()).flat();
}

export function houseLevel(distanceSq: number, previous: number): number {
  if (distanceSq < (previous === 0 ? 42 : 36) ** 2) return 0;
  return distanceSq < (previous === 2 ? 72 : 80) ** 2 ? 1 : 2;
}

function renderLots(root: T.Group, type: Building, models: House[], lots: Lot[], shadows: BuildingShadows) {
  const houses = lots.map(({ x, z, yaw, size, base }) => {
    const vertical = Math.max(size, buildings[type].size * .94);
    const matrix = new T.Matrix4().makeRotationY(yaw).scale(new T.Vector3(size, vertical, size)).setPosition(x,base,z);
    shadows.add(models[0].geometry, matrix);
    const color = tones[Math.floor(hash2(Math.round(100*z), Math.round(100*x)) * tones.length)];
    const bounds = models[0].geometry.boundingSphere!.clone().applyMatrix4(matrix);
    return { bounds, matrix, color, level: -1 };
  });
  const meshes = models.map((model, level) => {
    const mesh = new T.InstancedMesh(model.geometry, model.material, lots.length);
    mesh.name = 'Campos · ' + type + (level ? ' · LOD' + level : '');
    mesh.receiveShadow = true;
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
  onChunkView(root, (camera, frustum, offset, focus) => {
    if (focus) eye.copy(focus);
    else eye.copy(camera.position).sub(offset);
    for (const mesh of meshes) mesh.count = 0;
    for (const house of houses) {
      const distanceSq = eye.distanceToSquared(house.bounds.center);
      if (distanceSq > 190 ** 2) continue;
      sphere.copy(house.bounds).translate(offset);
      if (!frustum.intersectsSphere(sphere)) continue;
      house.level = meshes.length === 1 ? 0 : houseLevel(distanceSq, house.level);
      const mesh = meshes[house.level];
      mesh.setMatrixAt(mesh.count, house.matrix);
      mesh.setColorAt(mesh.count++, house.color);
    }
    for (const mesh of meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    }
  });
}
