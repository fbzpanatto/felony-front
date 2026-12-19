import { detailFoliage } from './leaf-detail';
import { prepareCanopy } from './tree-canopy';
import { treeLevels } from './lod-models';
import { forestDepth } from './forest-shadows';
import { nearFoliage, impostorMaterial } from './forest-material';
import { loadGuardPost } from '../real-road/guard-post';
import * as T from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root = '/assets/places/campos-town/forest/';
export const forestNames = [
  'araucaria',
  'pinheiro',
  'copa-larga',
  'rocha-granitica',
  'samambaia',
  'conjunto-rochas',
  'capim-serrano',
];
export type ForestAssets = Awaited<ReturnType<typeof load>>;
let pending: Promise<ForestAssets> | undefined;

export function forestAssets() {
  return (pending ??= load().catch((error) => {
    pending = undefined;
    throw error;
  }));
}

export function mountainAssets() {
  return forestAssets().catch((error: unknown) => {
    console.warn('SP-123 tree assets unavailable, keeping original vegetation', error);
    return null;
  });
}

async function load() {
  const loader = new GLTFLoader();
  const images = new T.TextureLoader();
  const [models, color, surface, guardPost] = await Promise.all([
    Promise.all(
      forestNames.map(async (name, modelIndex) => {
        const { scene } = await loader.loadAsync(root + name + '.glb');
        const model = scene.getObjectByProperty('isMesh', true);
        if (
          !(model instanceof T.Mesh) ||
          !(model.material instanceof T.MeshStandardMaterial) ||
          !model.geometry.index ||
          !model.material.map
        )
          throw Error('Invalid forest model: ' + name);
        const tree = modelIndex < 3;
        if (tree) {
          prepareCanopy(model.geometry, name);
          detailFoliage(model.material.map, name);
        }
        model.material.roughness = 1;
        nearFoliage(model.material, modelIndex);
        if (model.geometry.hasAttribute('color')) model.material.vertexColors = true;
        return model as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
      })
    ),
    images.loadAsync(root + 'color.png'),
    images.loadAsync(root + 'normal.png'),
    loadGuardPost(),
  ]);
  for (const texture of [color, surface]) {
    texture.flipY = false;
    texture.generateMipmaps = false;
    texture.minFilter = T.LinearFilter;
  }
  const rows = forestNames.length * 3;
  const material = impostorMaterial(color, surface, rows);
  const depth = forestDepth(color, rows);
  const levels = await treeLevels(models);
  return { models, levels: levels as T.BufferGeometry[][] | undefined, material, depth, guardPost, groundCover: true, quad: new T.PlaneGeometry() };
}
