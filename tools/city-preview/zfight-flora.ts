import * as THREE from 'three';
import { TILE_DEPTH_M, TILE_WIDTH_M } from '../../src/app/models/world-descriptor';
import { townForest } from '../../src/app/services/places/campos-town/town-forest';
import { distanceModel } from '../../src/app/services/city/building-lod';
import { planterRow } from '../../src/app/services/city/building-kit/props';
import { CHERRY, CYPRESS, FICUS, IPE, JACARANDA, MAPLE, OAK, PALM, PINE, POPLAR, WILLOW,
  crownGeo, shrubGeo, trunkGeo } from '../../src/app/services/city/flora';
import { bedRows, lilyGeo, parterreGeo, reedGeo } from '../../src/app/services/city/park-flora';
import { pilotShrub, pilotTree } from '../../src/app/services/city/pilot-flora';
import { Foliage } from '../../src/app/services/graphics/foliage';
import { TriangleScan } from './triangle-scan';
import { camposStage } from '../../src/app/services/challenges/mountain/campos-scene';

function floraSink(scan: TriangleScan, far: boolean): Parameters<typeof pilotTree>[0] {
  return {
    in: (_, emit) => emit(), quad: () => {},
    geo: (key, geo, x, y, z, sx, sy, sz, yaw = 0) => scan.add(key, far ? distanceModel(geo) ?? geo : geo,
      new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(sx, sy, sz)).setPosition(x, y, z), key.startsWith('pilotLeaf')),
  };
}

function catalog(): void {
  const check = (name: string, ...meshes: THREE.BufferGeometry[]): void => {
    const scan = new TriangleScan();
    meshes.forEach((mesh, i) => scan.add(String(i), mesh, undefined, name.startsWith('bush/') && i === 1));
    scan.check(name);
  };
  check('lilies', lilyGeo());
  check('reeds', reedGeo());
  check('hedges', parterreGeo());
  for (let n = 1; n <= 8; n++) {
    check('garden/' + n, bedRows(n, false), bedRows(n, true));
    check('roof/' + n, planterRow(n, false), planterRow(n, true));
  }
  const foliage = new Foliage({ value: 0 });
  for (let i = 0; i < 4; i++) {
    const shapes: Record<string, THREE.BufferGeometry> = {};
    foliage.buildBush(i, shapes);
    check('bush/' + i, ...Object.values(shapes));
    check('shrub/' + i, shrubGeo(i));
  }
  for (const kind of [CHERRY, CYPRESS, FICUS, IPE, JACARANDA, MAPLE, OAK, PALM, PINE, POPLAR, WILLOW]) {
    check(kind.shape + '/trunk', trunkGeo(kind.shape));
    for (let i = 0; i < 3; i++) check(kind.shape + '/' + i, crownGeo(kind.shape, i));
    for (const far of [true, false]) for (let i = 0; i < 64; i++) {
      const scan = new TriangleScan();
      const sink = floraSink(scan, far);
      pilotTree(sink, kind, i, 0.2, 1, 1.6, i % 2 ? 1.65 : 3.3, 3.3, i * 0.37);
      pilotShrub(sink, i + 1, 0.2, 1, 0.6 + i / 80);
      scan.check([kind.shape, i, far].join('/'));
    }
  }
  const heights = new Array<number>((TILE_WIDTH_M / 10 + 1) * (TILE_DEPTH_M / 10 + 1)).fill(16500);
  const forest = townForest({ i: 0, j: 0, minX: 0, minZ: 0, h: heights, roads: [] }, 0);
  for (const far of [true, false]) for (let i = 0; i < 256; i++) {
    const scan = new TriangleScan();
    forest(floraSink(scan, far), i, 0, i / 2, 1, 7 + i % 4, 8, i * 0.37, 0);
    scan.check(`araucaria/${i}/${far}`);
  }
  console.log('Vegetation catalog complete');
}

function mountain(): void {
  const materials: Record<string, THREE.Material> = {};
  for (const key of ['pilotGrass', 'pilotBark', 'pilotLeaf0', 'pilotLeaf1', 'pilotLeaf2', 'pilotLeaf3']) {
    materials[key] = new THREE.MeshStandardMaterial({ name: key });
  }
  const stage = camposStage('up', false, materials);
  const spot = stage.route.sections[Math.floor(stage.route.sections.length * 0.76)];
  stage.update(spot.p.x, spot.p.z);
  const matrix = new THREE.Matrix4();
  let instances = 0;
  stage.mesh.traverse(group => {
    const scan = new TriangleScan();
    for (const child of group.children) {
      if (!(child instanceof THREE.InstancedMesh) || Array.isArray(child.material)) continue;
      const key = child.material.name || (child.material.side === THREE.DoubleSide ? 'grass' : '');
      if (!/^(pilotBark|pilotLeaf|grass)/.test(key)) continue;
      for (let i = 0; i < child.count; i++) {
        child.getMatrixAt(i, matrix);
        scan.add(key, child.geometry, matrix, key !== 'pilotBark');
        instances++;
      }
    }
    scan.check('Campos');
  });
  if (!instances) throw new Error('Missing road vegetation');
  console.log('Road instances', instances);
}

catalog();
mountain();
