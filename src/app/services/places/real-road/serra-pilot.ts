import { SERRA_SPOT, type SerraOrigin } from './serra-spot';
import * as T from 'three';
import { hash3, mulberry32 } from '../../../models/utils';
import { onChunkView } from '../../graphics/chunk-view-cull';
import { RAIL_OFFSET, type RealRoad } from './real-road';
import type { RoadRect } from './road-landscape';
import { SerraGrove } from './serra-grove';
import { serraInk } from './serra-ink';
import { clearingMaterial } from './serra-clearing';

type Ground = { mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>; floor(x: number, z: number): number };
function pilotCenter(origin?: SerraOrigin) {
  return new T.Vector2(SERRA_SPOT.x + (origin?.x ?? 0), SERRA_SPOT.z + (origin?.z ?? 0));
}
const reach = 188;
const crowns = [
  [30, -1, 16.85],
  [44, -9, 12.95],
  [-4, -88, 13.9],
  [11, -106, 14.6],
  [21, -107, 10],
  [41, -149, 16.4],
  [63, -115, 12.5],
  [-17, -122, 16],
  [-31, 14, 13],
  [-34, 29, 17],
  [49, 31, 16],
  [-56, 70, 13],
  [17, 89, 12],
  [44, 78, 16],
  [70, -25, 12],
  [94, -33, 11],
  [103, -145, 16],
  [103, -127, 18],
  [-102, 81, 12],
  [-95, 73, 15],
] as const;

export function inSerraPilot(rect: RoadRect, origin?: SerraOrigin): boolean {
  const center = pilotCenter(origin);
  const { ix, iz, sizeX, sizeZ } = rect;
  const x = T.MathUtils.clamp(center.x, ix * sizeX, (ix + 1) * sizeX);
  const z = T.MathUtils.clamp(center.y, iz * sizeZ, (iz + 1) * sizeZ);
  return Math.hypot(x - center.x, z - center.y) < reach;
}

function roadside(grove: SerraGrove, road: RealRoad, local: number[], ground: Ground, center: T.Vector2) {
  for (const i of local) {
    const a = road.sections[i],
      b = road.sections[i + 1];
    if (a.layout.structure !== 'road' || b.layout.structure !== 'road') continue;
    if (Math.hypot(a.p.x - center.x, a.p.z - center.y) > reach) continue;
    for (const side of [-1, 1]) {
      const rand = mulberry32(hash3(i, side, 345) * 4294967296);
      const gap = T.MathUtils.smoothstep(Math.hypot(a.p.x - center.x, a.p.z - center.y), 140, reach);
      if (rand() < 0.14 + gap) continue;
      const clump = Math.floor(rand() * 3) + 2;
      const high = rand() > 0.5;
      for (let n = 0; n < clump; n++) {
        const d = side * (a.radius + RAIL_OFFSET + 0.24 + rand() ** 2 * 2.9);
        const along = rand() - 0.33;
        const x = a.p.x + a.tz * d + along * a.tx,
          z = a.p.z - a.tx * d + along * a.tz;
        const near = road.sample(x, z);
        if (near.offset - near.radius < RAIL_OFFSET + 0.18) continue;
        const flowers = rand() < 0.25;
        const height = flowers ? 0.55 + rand() * 0.5 : 0.62 + rand() * (high ? 1.5 : 0.7);
        grove.meadow(x, ground.floor(x, z), z, height, flowers, rand());
      }
    }
  }
}

export function* mountSerraPilot(
  root: T.Group,
  tile: T.Group,
  rect: RoadRect,
  road: RealRoad,
  local: number[] | undefined,
  ground: Ground,
  step: number,
  origin?: SerraOrigin,
) {
  if (!inSerraPilot(rect, origin)) return;
  const center = pilotCenter(origin);
  const grove = new SerraGrove();
  const { ix, iz, sizeX, sizeZ } = rect;
  const minX = ix * sizeX,
    minZ = iz * sizeZ;
  const shade = new Float32Array(ground.mesh.geometry.getAttribute('position').count);
  const cols = sizeX / step + 1;
  function tree(dx: number, dz: number, height: number, pine: boolean, seed: number) {
    const x = center.x + dx,
      z = center.y + dz;
    const u = x - minX,
      v = z - minZ;
    if (u < -15 || v < -15 || u > sizeX + 15 || v > sizeZ + 15) return;
    const near = road.sample(x, z);
    if (near.structure !== 'road' || near.offset - near.radius < height * (pine ? 0.87 : 1.28) + 1.5) return;
    const radius = height * (pine ? 0.52 : 0.72);
    for (let j = Math.max(0, Math.ceil((v - radius) / step)); j <= Math.min(sizeZ, v + radius) / step; j++) {
      for (let i = Math.max(0, Math.ceil((u - radius) / step)); i <= Math.min(sizeX, u + radius) / step; i++) {
        const index = j * cols + i;
        shade[index] = Math.max(
          shade[index],
          1 - T.MathUtils.smoothstep(Math.hypot(step * i - u, step * j - v), radius * 0.25, radius),
        );
      }
    }
    if (u < 0 || u >= sizeX || v < 0 || v >= sizeZ) return;
    const y = ground.floor(x, z);
    if (pine) grove.araucaria(x, y, z, height, seed, Math.hypot(dx, dz) < 65);
    else grove.broadleaf(x, y, z, height, seed);
  }
  const clusters = [
    [35, 1, 11],
    [39, 5, 14],
    [35, -4, 6.6],
    [32, 3, 7],
    [29, -9, 7.5],
    [41, -13, 9],
    [26, -11, 5],
    [25, 2, 6],
    [33, 8, 10],
    [-10, -75, 7],
    [-7, -66, 6],
    [4, -94, 7],
    [-2, -74, 3.6],
    [-6, -65, 4],
    [-8, -59, 3.1],
    [6, -88, 2.5],
    [10, -86, 2.3],
    [0, -73, 3],
    [29, -105, 4],
    [18, -98, 3],
    [32, -97, 3],
    [6, -87, 4],
  ];
  for (const [x, z, h] of clusters) tree(x, z, h, false, hash3(x, z, h) * 4294967296);
  for (const [x, z, h] of crowns) tree(x, z, h, true, hash3(x, z, h) * 4294967296);
  yield;
  for (let i = -18; i <= 18; i++) {
    if (i % 8 === 0) yield;
    for (let j = -18; j <= 18; j++) {
      const rand = mulberry32(hash3(i, j, 123) * 4294967296);
      const x = (i + rand()) * 10,
        z = (j + rand()) * 10;
      const dist = Math.hypot(x, z);
      if (dist > reach || dist < 27) continue;
      const groveWeight = 0.46 + 0.25 * Math.cos(0.078 * x - 0.048 * z) + 0.28 * Math.sin(0.071 * z + 0.035 * x);
      if (rand() > (groveWeight + 0.12) * (1 - T.MathUtils.smoothstep(dist, 148, reach))) continue;
      const clearing = T.MathUtils.smoothstep(Math.hypot(x - 55, z + 43), 22, 56);
      const ridge = T.MathUtils.smoothstep(Math.hypot(x - 5, z + 94), 25, 62);
      const h = (5 + rand() * 7) * (0.29 + 0.71 * clearing) * (0.43 + 0.57 * ridge);
      if (crowns.some(([cx, cz]) => Math.hypot(cx - x, cz - z) < 7)) continue;
      tree(x, z, h, false, rand() * 65535);
    }
  }
  if (local) roadside(grove, road, local, ground, center);
  yield;
  const original = ground.mesh.material;
  ground.mesh.geometry.setAttribute('groveShade', new T.BufferAttribute(shade, 1));
  const meadow = clearingMaterial(original, true, origin);
  const geometry = grove.geometry();
  const mesh = geometry && new T.Mesh(geometry, serraInk());
  if (mesh) {
    mesh.name = 'SP-123 · km 34,5';
    mesh.receiveShadow = true;
    mesh.visible = false;
    tile.add(mesh);
  }
  onChunkView(root, (_camera, _eye, _offset, _focus, _frame, _scene, view) => {
    if (mesh) mesh.visible = view.anime;
    ground.mesh.material = view.anime ? meadow : original;
  });
}
