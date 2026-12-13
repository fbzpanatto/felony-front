import * as THREE from 'three';
import { hash3 } from '../../../models/utils';
import { FICUS, PINE } from '../../city/flora';
import { pilotShrub, pilotTree } from '../../city/pilot-flora';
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
const canopyProxy = new THREE.OctahedronGeometry(1).getAttribute('position');
const casterMaterial = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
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

export function roadLandscape(road: RealRoad, rect: RoadRect,
  floor: (x: number, z: number) => number, spans: readonly number[], materials: Record<string, THREE.Material>,
  skipEdge?: (section: RoadSection, side: -1 | 1) => boolean) {
  const { ix, iz, sizeX, sizeZ } = rect;
  const group = new THREE.Group();
  const canopies: number[] = [];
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
  const flora: Parameters<typeof pilotTree>[0] = {
    geo: (key, geo, x, y, z, w, h, d, yaw = 0) => place(geo, 0xffffff, x, y, z, w, h, d, yaw, 0, key, materials[key]),
    quad: (_key, x, _y, z, w) => contact(x, z, w * 0.6),
    in: (_layer, emit) => emit(),
  };
  const [ox, , oz] = CONFIG.CAM_ISO_OFFSET;
  const viewRun = Math.hypot(ox, oz) / CONFIG.CAM_DRIFT_HEIGHT;
  // The physics lookup ends near the shoulder; higher trees farther away can still cross the view.
  const nearby = road.points.flatMap(([x, z], i) => {
    if (!i) return [];
    const [ax, az] = road.points[i - 1];
    if (Math.max(x, ax) < ix * sizeX - 85 || Math.min(x, ax) > (ix + 1) * sizeX + 85 ||
        Math.max(z, az) < iz * sizeZ - 85 || Math.min(z, az) > (iz + 1) * sizeZ + 85) return [];
    return [{ ax, az, dx: x - ax, dz: z - az, y: road.heights[i - 1], dy: road.heights[i] - road.heights[i - 1],
      radius: road.layout[i].radius }];
  });
  // Protect the projected crown as well as the trunk for any isometric camera yaw.
  const obscuresRoad = (x: number, y: number, z: number, reach: number, top: number) => nearby.some(({ ax, az, dx, dz, y: base, dy, radius }) => {
    const t = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const distance = Math.hypot(x - ax - t * dx, z - az - t * dz) - radius;
    const rise = y - (base + dy * t) + top;
    return distance < reach + Math.max(0, rise) * viewRun;
  });
  const cellsX = Math.round(sizeX * 18 / 160), cellsZ = Math.round(sizeZ * 18 / 160);
  for (let i = 0; i < cellsX; i++) for (let j = 0; j < cellsZ; j++) {
    const seedX = ix * cellsX + i, seedZ = iz * cellsZ + j;
    const roll = (salt: number) => hash3(seedX, seedZ, salt);
    const x = (ix + (i + 0.05 + roll(1) * 0.9) / cellsX) * sizeX;
    const z = (iz + (j + 0.05 + roll(2) * 0.9) / cellsZ) * sizeZ;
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
            place(rock, tone < 0.5 ? 0x857c68 : 0x716f60, sx, sy + 0.06, sz, size * 1.2, size * 0.6, size, yaw);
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
      if (roll(6) < 0.37) pilotShrub(flora, x, y, z, size * 1.7);
      else if (roll(6) > 0.91) place(rock, 0x887f70, x, y + 0.18, z, size * 3.2, size * 2.1, size * 3, yaw);
      continue;
    }
    const pine = roll(8) < 0.2;
    const spread = width * (pine ? 0.46 : 0.74);
    for (let v = 0; v < canopyProxy.count; v++) {
      canopies.push(x + spread * canopyProxy.getX(v), y + 3.24 * size + height * (0.24 + 0.43 * canopyProxy.getY(v)),
        z + spread * canopyProxy.getZ(v));
    }
    pilotTree(flora, pine ? PINE : FICUS, x, y, z, 2.4 * size, width, height, yaw);
  }
  for (const i of spans) {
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
    if (a.layout.structure === 'tunnel' || Math.floor(a.meters / 4) === Math.floor(b.meters / 4)) continue;
    for (const side of [-1, 1] as const) {
      if (skipEdge?.(a, side)) continue;
      const offset = side * (a.radius + RAIL_OFFSET + 0.14);
      place(box, 0x736e62, a.p.x + a.tz * offset, a.p.y + (a.layout.structure === 'bridge' ? 0.42 : -0.46), a.p.z - a.tx * offset,
        0.20, a.layout.structure === 'bridge' ? 0.84 : 2.48, 0.20, Math.atan2(a.tx, a.tz));
    }
  }
  for (const { geometry, material, matrices, colors } of batches.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.receiveShadow = true;
    const color = new THREE.Color();
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
    colors.forEach((tone, i) => mesh.setColorAt(i, color.setHex(tone)));
    group.add(mesh);
  }
  if (canopies.length) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(canopies, 3));
    const canopy = new THREE.Mesh(geometry, casterMaterial);
    canopy.castShadow = true;
    group.add(canopy);
  }
  const shadowGeo = new THREE.BufferGeometry();
  shadowGeo.setAttribute('position', new THREE.Float32BufferAttribute(shadows, 3));
  shadowGeo.setAttribute('color', new THREE.Float32BufferAttribute(tones, 4));
  shadowGeo.setIndex(indices);
  group.add(new THREE.Mesh(shadowGeo, shade));
  return group;
}
