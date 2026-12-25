import { serraPost, type GuardPost } from './guard-post';
import { drain, pacer } from '../../city/street-pacer';
import * as THREE from 'three';
import { hash3 } from '../../../models/utils';
import { FICUS, PINE } from '../../city/flora';
import { pilotShrub, pilotTree } from '../../city/pilot-flora';
import { CanopyShadow } from '../../graphics/canopy-shadow';
import { CONFIG } from '../../../models/constants';
import { bankSoilWeight, RAIL_OFFSET, type RealRoad, type RoadSection } from './real-road';

const rock = new THREE.DodecahedronGeometry(0.5);
const tuft = new THREE.BufferGeometry();
const blades: number[] = [];
for (let i = 0; i < 9; i++) {
  const a = i * 2.39996, dx = Math.cos(a), dz = Math.sin(a);
  const h = 0.32 + (i % 4) * 0.12, bend = 0.12 + (i % 3) * 0.1;
  blades.push(dx * 0.09 - dz * 0.055, 0, dz * 0.09 + dx * 0.055,
    dx * bend, h, dz * bend, dx * 0.09 + dz * 0.055, 0, dz * 0.09 - dx * 0.055);
}
tuft.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3));
tuft.computeVertexNormals();
const grass = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 1 });
const box = new THREE.BoxGeometry(1, 1, 1);
const shade = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false,
  polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const matte = new THREE.MeshStandardMaterial({ roughness: 1 });
const transform = new THREE.Object3D();

export interface RoadRect {
  ix: number;
  iz: number;
  sizeX: number;
  sizeZ: number;
}

export type RoadTree = (flora: Parameters<typeof pilotTree>[0], x: number, y: number, z: number,
  size: number, width: number, height: number, yaw: number, roll: number, verge?: RoadVerge) => void;

export type RoadVerge = (x: number, z: number, kind: 'rock' | 'shrub' | 'sapling') =>
  { x: number; y: number; z: number; size: number } | undefined;

export interface RoadPlantBatch {
  readonly keepRoadRocks?: boolean;
  low(x: number, y: number, z: number, size: number, yaw: number): void;
}

export function roadLandscape(...args: Parameters<typeof roadLandscapeSteps>) {
  return drain(roadLandscapeSteps(...args));
}

export function* roadLandscapeSteps(road: RealRoad, rect: RoadRect,
  floor: (x: number, z: number) => number, spans: readonly number[], materials: Record<string, THREE.Material>,
  skipEdge?: (section: RoadSection, side: -1 | 1) => boolean, canPlant?: (x: number, z: number) => boolean, tree?: RoadTree, verge?: RoadVerge, plants?: RoadPlantBatch, post?: GuardPost,
  serraRoot?: THREE.Group) {
  const { ix, iz, sizeX, sizeZ } = rect;
  const group = new THREE.Group();
  const shadows: number[] = [], tones: number[] = [], indices: number[] = [];
  function contact(x: number, z: number, radius: number) {
    const base = shadows.length / 3;
    shadows.push(x, floor(x, z) + 0.06, z);
    tones.push(0.025, 0.04, 0.025, 0.42);
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, sx = x + Math.cos(a) * radius, sz = z + Math.sin(a) * radius;
      shadows.push(sx, floor(sx, sz) + 0.06, sz);
      tones.push(0.025, 0.04, 0.025, 0);
      indices.push(base, base + 1 + (i + 1) % 8, base + 1 + i);
    }
  }
  const batches = new Map<string, { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[]; colors: number[] }>();
  function place(geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number,
    w: number, h: number, d: number, yaw: number, tilt = 0, key = geometry.uuid, material: THREE.Material = matte) {
    transform.position.set(x, y, z);
    transform.rotation.set(0, yaw, tilt, 'YXZ');
    transform.scale.set(w, h, d);
    transform.updateMatrix();
    let batch = batches.get(key);
    if (!batch) {
      batch = { geometry, material, matrices: [], colors: [] };
      batches.set(key, batch);
    }
    batch.matrices.push(transform.matrix.clone());
    if (material === matte || material === grass) batch.colors.push(color);
  }
  const canopy = new CanopyShadow();
  const flora: Parameters<typeof pilotTree>[0] = {
    geo: (key, geo, x, y, z, w, h, d, yaw = 0) => {
      if (key.startsWith('pilotLeaf')) canopy.leaf(x, y, z, w, h, d);
      place(geo, 0xffffff, x, y, z, w, h, d, yaw, 0, key, materials[key]);
    },
    quad: (_key, x, _y, z, w) => contact(x, z, w * 0.6),
    in: (_layer, emit) => emit(),
  };
  const [ox, , oz] = CONFIG.CAM_ISO_OFFSET;
  const viewRun = Math.hypot(ox, oz) / CONFIG.CAM_DRIFT_HEIGHT;
  // The physics lookup ends near the shoulder; higher trees farther away can still cross the view.
  const pause = pacer();
  const nearby: { ax: number; az: number; dx: number; dz: number; y: number; dy: number; radius: number }[] = [];
  for (let i = 1; i < road.points.length; i++) {
    if (!(i % 256) && pause()) yield;
    const [x, z] = road.points[i];
    const [ax, az] = road.points[i - 1];
    if (Math.max(x, ax) < ix * sizeX - 85 || Math.min(x, ax) > (ix + 1) * sizeX + 85 ||
        Math.max(z, az) < iz * sizeZ - 85 || Math.min(z, az) > (iz + 1) * sizeZ + 85) continue;
    nearby.push({ ax, az, dx: x - ax, dz: z - az, y: road.heights[i - 1], dy: road.heights[i] - road.heights[i - 1],
      radius: road.layout[i].radius });
  }
  // Protect the projected crown as well as the trunk for any isometric camera yaw.
  const obscuresRoad = (x: number, y: number, z: number, reach: number, top: number) => nearby.some(({ ax, az, dx, dz, y: base, dy, radius }) => {
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const distance = Math.hypot(x - ax - t * dx, z - az - t * dz) - radius;
    const rise = y - (base + dy * t) + top;
    return distance < reach + Math.max(0, rise) * viewRun;
  });
  const cellsX = Math.round(sizeX * 18 / 160), cellsZ = Math.round(sizeZ * 18 / 160);
  for (let i = 0; i < cellsX; i++) for (let j = 0; j < cellsZ; j++) {
    if (!j && pause()) yield;
    const seedX = ix * cellsX + i, seedZ = iz * cellsZ + j;
    const roll = (salt: number) => hash3(seedX, seedZ, salt);
    const x = (ix + (i + 0.05 + roll(1) * 0.9) / cellsX) * sizeX;
    const z = (iz + (j + 0.05 + roll(2) * 0.9) / cellsZ) * sizeZ;
    if (canPlant && !canPlant(x, z)) continue;
    const near = road.sample(x, z), clearance = near.offset - near.radius;
    if (near.structure === 'road' && clearance > 0 && clearance < 16) {
      const weight = bankSoilWeight(x, z, clearance, floor(x, z) - road.heightAt(x, z));
      const patch = 0.5 + 0.25 * Math.sin(x / 29 + z / 37) + 0.25 * Math.cos(z / 17 - x / 24);
      if (roll(18) < (0.24 + weight * 0.74) * (0.55 + patch * 0.45)) {
        for (let member = 0; member < 2 + Math.floor(4 * patch); member++) {
          const salt = 21 + member * 6;
          const sx = x + (roll(salt) - 0.5) * 3.6, sz = z + (roll(salt + 1) - 0.5) * 3.6;
          const bank = road.sample(sx, sz);
          if (bank.structure !== 'road' || bank.offset < bank.radius + RAIL_OFFSET + 1.1) continue;
          const sy = floor(sx, sz), size = 0.65 + roll(salt + 2) * 0.9;
          if (obscuresRoad(sx, sy, sz, size, size * 0.72)) continue;
          const yaw = roll(salt + 3) * Math.PI * 2, tone = roll(salt + 4);
          if (roll(salt + 5) < 0.18 + patch * 0.2) {
            if (!plants || plants.keepRoadRocks) place(rock, tone < 0.5 ? 0x857c68 : 0x716f60, sx, sy + 0.06, sz, size * 1.2, size * 0.6, size, yaw);
          } else {
            place(tuft, tone < 0.4 ? 0x978754 : 0x70783e, sx, sy - 0.06, sz, size, size, size, yaw, 0, tuft.uuid, grass);
          }
        }
      }
    }
    if (clearance < 4 || (near.cut > 0.3 && clearance < 16)) continue;
    const y = floor(x, z), size = 0.75 + roll(4) * 0.6, yaw = roll(3) * Math.PI * 2;
    const woodland = 0.5 + 0.27 * Math.sin(x / 83 + z / 113) + 0.22 * Math.cos(z / 47 - x / 77);
    const relief = y - near.height;
    const valley = Number.isFinite(clearance) && relief < -2 && clearance < 48 + 20 * Math.max(0, -near.cut);
    const canopyScale = Number.isFinite(clearance) ? THREE.MathUtils.smoothstep(clearance, 6, 32) * 0.55 + 0.45 : 1;
    const width = (6.2 + woodland * 2.6) * size * canopyScale, height = (6 + woodland * 2) * size * canopyScale;
    if (obscuresRoad(x, y, z, width * 1.4, height * 1.9 + 5) || valley || roll(5) > 0.14 + woodland * 0.84) {
      if (obscuresRoad(x, y, z, size * 4, size * 4)) continue;
      const kind = roll(6);
      if (kind >= .37 && kind <= .91) continue;
      const spot = verge?.(x, z, kind > .91 ? 'rock' : 'shrub');
      const sx = spot?.x ?? x, sz = spot?.z ?? z;
      const sy = spot?.y ?? y;
      const scale = spot?.size ?? size;
      if (kind < .37) {
        if (plants) plants.low(sx,sy,sz,scale*1.7,yaw);
        else pilotShrub(flora, sx, sy, sz, scale * 1.7, x, z);
      } else if (!plants || plants.keepRoadRocks) {
        place(rock, 0x887f70, sx, sy + .18, sz, scale * 3.2, scale * 2.1, scale * 3, yaw);
      }
      canopy.finishTree();
      continue;
    }
    if (tree) {
      tree(flora, x, y, z, size, width, height, yaw, roll(8), verge);
      canopy.finishTree();
      continue;
    }
    const pine = roll(8) < 0.2;
    pilotTree(flora, pine ? PINE : FICUS, x, y, z, 2.4 * size, width, height, yaw);
    canopy.finishTree();
  }
  for (const i of spans) {
    if (pause()) yield;
    const a = road.sections[i], b = road.sections[i + 1];
    if ((a.layout.structure === 'tunnel') !== (b.layout.structure === 'tunnel')) {
      const radius = b.radius + 0.7, yaw = Math.atan2(b.tx, b.tz);
      for (let j = 0; j < 12; j++) {
        const angle = (j + 0.5) * Math.PI / 12, offset = Math.cos(angle) * radius;
        place(box, 0x928d80, b.p.x + b.tz * offset, b.p.y + 4.2 + Math.sin(angle) * radius * 0.48,
          b.p.z - b.tx * offset, radius * Math.PI / 12 * Math.hypot(Math.sin(angle), 0.48 * Math.cos(angle)) + 0.12,
          0.46, 1.4, yaw, -Math.atan2(0.48 * Math.cos(angle), Math.sin(angle)));
      }
    }
    if (a.layout.structure === 'bridge' && Math.floor(a.meters / 20) !== Math.floor(b.meters / 20)) {
      const bottom = road.heightAt(a.p.x, a.p.z) - 1, top = a.p.y - 0.15;
      if (top > bottom) place(box, 0x938c7e, a.p.x, (top + bottom) / 2, a.p.z, a.radius * 1.3, top - bottom, 1.3, Math.atan2(a.tx, a.tz));
    }
    if (a.layout.structure !== 'road' || b.meters <= a.meters) continue;
    const station = Math.ceil(a.meters / 4) * 4;
    if (station >= b.meters) continue;
    const t = (station - a.meters) / (b.meters - a.meters);
    for (const side of [-1, 1] as const) {
      if (skipEdge?.(a, side)) continue;
      const start = side * (a.radius + RAIL_OFFSET + .2), end = side * (b.radius + RAIL_OFFSET + .2);
      const x = THREE.MathUtils.lerp(a.p.x + a.tz*start, b.p.x + b.tz*end, t);
      const z = THREE.MathUtils.lerp(a.p.z - a.tx*start, b.p.z - b.tx*end, t);
      const y = THREE.MathUtils.lerp(a.p.y,b.p.y,t);
      const yaw = Math.atan2(THREE.MathUtils.lerp(a.tx,b.tx,t), THREE.MathUtils.lerp(a.tz,b.tz,t));
      if (post) place(post.geometry, 0xffffff, x,y,z, 1,1,1, yaw + (side < 0 ? Math.PI : 0), 0, 'guard-post', post.material);
      else place(box, 0x828889, x,y-.35,z, .2,2.56,.15,yaw,0,serraRoot ? 'guard-post' : box.uuid);
    }
  }
  for (const [key, { geometry, material, matrices, colors }] of batches) {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    if (serraRoot && key === 'guard-post' && material instanceof THREE.MeshStandardMaterial) {
      mesh.name = key;
      serraPost(serraRoot, mesh, material);
    }
    mesh.receiveShadow = true;
    const color = new THREE.Color();
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    colors.forEach((tone, i) => mesh.setColorAt(i, color.setHex(tone)));
    group.add(mesh);
  }
  canopy.attach(group);
  if (plants && !indices.length) return group;
  const shadowGeo = new THREE.BufferGeometry();
  shadowGeo.setAttribute('position', new THREE.Float32BufferAttribute(shadows, 3));
  shadowGeo.setAttribute('color', new THREE.Float32BufferAttribute(tones, 4));
  shadowGeo.setIndex(indices);
  group.add(new THREE.Mesh(shadowGeo, shade));
  return group;
}
