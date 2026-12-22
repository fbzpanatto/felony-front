import * as T from 'three';
import { hash2 } from '../../../models/utils';
import { animeTreeCards } from '../../places/campos-town/anime-tree-cards';
import type { ForestAssets } from '../../places/campos-town/forest-assets';
import { ForestPlanting } from '../../places/campos-town/forest-planting';
import { forestSector, forestHandoff } from '../../places/campos-town/forest-sector';
import { MOUNTAIN_FAR } from '../../graphics/mountain-camera';
import { circuitOrigin, type CircuitRoute } from './circuit-track';
import type { CircuitGround } from './circuit-ground';

export function circuitTrees(root: T.Group, route: CircuitRoute, ground: CircuitGround, forest?: ForestAssets) {
  const plants = new ForestPlanting(false);
  const far = new ForestPlanting(false);
  const { scenery } = route.pack;
  const grove = new T.Group();
  grove.name = 'Interlagos · Arborização';
  root.add(grove);
  for (const [u,v,,h] of scenery.trees) {
    const x = u+circuitOrigin.x, z = v+circuitOrigin.z;
    const road = route.surfaceSample(x,z);
    const gap = road.offset - road.radius;
    const k = hash2(x*7,z*9);
    if (gap < 4.2 || (gap < 10 && h < 4.5)) continue;
    plants.treeAt(k < .06 && h > 13 ? 1 : 2,x,ground.height(x,z)-.18,z,k*6.28,Math.min(h, gap*1.65));
  }
  for (const [u,v,,h] of scenery.city.trees) {
    const x = u+circuitOrigin.x, z = v+circuitOrigin.z;
    const sector = u < -370 || u > 940 || v < -1030 || v > 680 ? far : plants;
    sector.treeAt(2,x,route.terrain(x,z)-.4,z,hash2(x,z)*6.28,Math.min(26,h));
  }
  if (forest) forestSector(root,grove,plants,forest,0,false,true);
  const trees = plants.trees.concat(far.trees);
  const material = animeTreeCards({ streetFar: { value: MOUNTAIN_FAR }, origin: forestHandoff.origin,
    reach: forest ? forestHandoff.reach : { value: 0 } });
  const mesh = new T.InstancedMesh(forest?.quad ?? new T.PlaneGeometry(), material, trees.length);
  const matrix = new T.Matrix4();
  for (const [i,tree] of trees.entries()) {
    matrix.makeRotationY(tree.yaw).setPosition(tree.base);
    matrix.elements[4] = tree.species * 3;
    matrix.elements[5] = tree.height;
    matrix.elements[7] = tree.girth ?? 1;
    matrix.elements[11] = 1;
    matrix.elements[13] += tree.height/2;
    mesh.setMatrixAt(i,matrix);
    mesh.setColorAt(i,tree.tone);
  }
  mesh.frustumCulled = false;
  mesh.name = 'Copas distantes';
  grove.add(mesh);
}
