import { currentAt } from './town-current';
import { capivariReflection, capivariTile } from './park-surfaces';
import * as THREE from 'three';
import { inlandWater } from '../../graphics/land-cover';
import type { TownTile } from './town-pack';
import type { TownWater } from './town-water';

export function* townWaterMesh(water: TownWater, tile: TownTile, ground: THREE.BufferGeometry) {
  if (!water.near(tile.minX, tile.minZ)) return;
  const grid = ground.getAttribute('position'), triangles = ground.getIndex()!;
  const rock = ground.getAttribute('rockExposure');
  const soil = ground.getAttribute('soilExposure');
  const level = new Float32Array(grid.count), depth = new Float32Array(grid.count).fill(-10);
  for (let i = 0; i < grid.count; i++) {
    if (i && i % 1024 === 0) yield;
    const sample = water.sample(grid.getX(i), grid.getZ(i));
    if (!sample) continue;
    level[i] = sample.level;
    const wet = 1 - THREE.MathUtils.smoothstep(Math.abs(grid.getY(i)-sample.level), .15, 1.7);
    if (sample.edge < 5 && wet > 0) {
      const x = grid.getX(i), z = grid.getZ(i);
      const patch = .5 + .25*Math.sin(.48*x+.31*z) + .25*Math.cos(.83*z-.23*x);
      const shore = wet*(1-THREE.MathUtils.smoothstep(sample.edge,.4,4.2));
      soil.setX(i,Math.max(soil.getX(i),shore*(.52+.35*patch)));
      if (rock) rock.setX(i,Math.max(rock.getX(i),shore*THREE.MathUtils.smoothstep(patch,.48,.92)*.78));
    }
    depth[i] = Math.min(sample.level - grid.getY(i), (0.6 - sample.edge) * 0.42);
  }

  const vertices: number[] = [], uv: number[] = [], depths: number[] = [], indices: number[] = [];
  const flow: number[] = [];
  const ids = new Map<number, number>();
  function vertex(i: number): number {
    const existing = ids.get(i);
    if (existing !== undefined) return existing;
    const id = ids.size;
    ids.set(i, id);
    const x = grid.getX(i), z = grid.getZ(i);
    vertices.push(x, level[i], z);
    uv.push(x/12, z/12);
    flow.push(...currentAt(water,x,z));
    depths.push(depth[i]);
    return id;
  }
  // Match the terrain diagonal. Interpolated depth then meets the actual bank at zero.
  for (let k = 0; k < triangles.count; k += 3) {
    const a = triangles.getX(k), b = triangles.getX(k+1), c = triangles.getX(k+2);
    if (Math.max(depth[a],depth[b],depth[c]) <= .025) continue;
    indices.push(vertex(a),vertex(b),vertex(c));
  }
  if (!indices.length) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('waterFlow', new THREE.Float32BufferAttribute(flow, 2));
  geometry.setAttribute('bedDepth', new THREE.Float32BufferAttribute(depths, 1));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, inlandWater(capivariTile(tile) ? capivariReflection : undefined));
  mesh.name = 'Campos · Water';
  mesh.receiveShadow = true;
  return mesh;
}
