import { syncPanelDamage, suspendDamage, type TrafficDamageFrame } from '../../models/paint-scuffs';
import { showPipes } from './exhaust-pipes';
import { smoothWheelMaterial } from './stylized/kaido/merged-wheel-tread';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { Vehicle } from '../../models/vehicle';
import type { VehicleType } from '../../models/types';
import { getSharedMaterials as truckMaterials } from './stylized/truck/materials';
import { getWheelGeometry } from './stylized/heavy-wheel';

export const TRAFFIC_LOD_FAR_DISTANCE_SQUARED = 42 ** 2;
const NEAR_DISTANCE_SQUARED = 36 ** 2;

interface LodPart {
  mesh: THREE.Mesh;
  near: THREE.BufferGeometry;
  far: THREE.BufferGeometry;
  nearMaterial?: THREE.Material | THREE.Material[];
  farMaterial?: THREE.Material;
}

const geometries = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
const vehicles = new WeakMap<Vehicle, { parts: LodPart[]; distant: boolean }>();

const wheelLodTypes = new Set<VehicleType>([
  'shogun', 'dmc', 'kaido', 'apex', 'powerrage', 'ttrs', 'ttrscup', 'muscle', 'bus', 'gol', 'chevette', 'tofu86', 'moto', 'superbike',
  'charger69', 'esprit', 'bavarian', 'escort', 'kanjo', 'delta',
  'fuoco', 'ronin', 'countach', 'kansainx', 'interceptor', 'interceptor-c5', 'swat',
]);

function wheelsOnlyTrafficLod(type: VehicleType): boolean {
  return wheelLodTypes.has(type);
}

function usesProceduralWheelLod(type: VehicleType): boolean {
  return type === 'truck' || type === 'semi';
}

export function supportsTrafficLod(type: VehicleType): boolean {
  return usesProceduralWheelLod(type) || wheelsOnlyTrafficLod(type)
    || type === 'sedan' || type === 'van' || type === 'hatch' || type === 'pickup' || type === 'taxi';
}

function simplify(mesh: THREE.Mesh, wheel: boolean, maxError: number): THREE.BufferGeometry {
  const source = mesh.geometry;
  const cached = geometries.get(source);
  if (cached) return cached;

  const base = source.index ? source : mergeVertices(source);
  const index = new Uint32Array(base.index!.array);
  const position = base.getAttribute('position');
  const normal = base.getAttribute('normal');
  const uv = base.getAttribute('uv');
  const color = base.getAttribute('color');
  const weights = [0.12, 0.12, 0.12, ...(uv ? [0.4, 0.4] : []), ...(color ? [0.35, 0.35, 0.35] : [])];
  const stride = weights.length;
  const positions = new Float32Array(position.count * 3);
  const attributes = new Float32Array(position.count * stride);
  for (let i = 0; i < position.count; i++) {
    positions.set([position.getX(i), position.getY(i), position.getZ(i)], i * 3);
    const offset = i * stride;
    attributes.set([normal.getX(i), normal.getY(i), normal.getZ(i)], offset);
    if (uv) attributes.set([uv.getX(i), uv.getY(i)], offset + 3);
    if (color) attributes.set([color.getX(i), color.getY(i), color.getZ(i)], offset + (uv ? 5 : 3));
  }

  // The light overlays still use these body triangles, so their vertices must stay in place.
  const locks = wheel ? null : new Uint8Array(position.count);
  if (locks) {
    for (const child of mesh.children) {
      if (!(child instanceof THREE.Mesh) || !child.name.startsWith('glb_lamp_')) continue;
      if (child.geometry.getAttribute('position') !== position || !child.geometry.index) continue;
      for (const vertex of child.geometry.index.array) locks[vertex] = 1;
    }
  }

  const groups = base.groups.length ? base.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
  const far = new THREE.BufferGeometry();
  const output = position.count <= 65536 ? new Uint16Array(index.length) : new Uint32Array(index.length);
  let count = 0;
  for (const group of groups) {
    const target = Math.max(3, Math.floor(group.count / 3 * (wheel ? 0.25 : 0.32)) * 3);
    const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
      index.subarray(group.start, group.start + group.count), positions, 3, attributes, stride,
      weights, locks, target, maxError, ['LockBorder'],
    );
    output.set(reduced, count);
    if (base.groups.length) far.addGroup(count, reduced.length, group.materialIndex);
    count += reduced.length;
  }

  if (count >= index.length) {
    geometries.set(source, source);
    return source;
  }
  far.setIndex(new THREE.BufferAttribute(output.slice(0, count), 1));
  // The original paint index addresses the full mesh, not these reduced triangles.
  if (!wheel && 'paintIndex' in source.userData) far.userData['lodPaint'] = true;
  for (const [name, attribute] of Object.entries(base.attributes)) far.setAttribute(name, attribute);
  far.boundingBox = source.boundingBox;
  far.boundingSphere = source.boundingSphere;
  geometries.set(source, far);
  return far;
}

export async function prepareTrafficLod(vehicle: Vehicle): Promise<void> {
  if (!vehicle.mesh || vehicles.has(vehicle)) return;
  if (usesProceduralWheelLod(vehicle.type)) {
    const far = getWheelGeometry('truckFar');
    const parts = vehicle.wheels.map(mesh => ({ mesh, near: mesh.geometry, far, nearMaterial: mesh.material, farMaterial: truckMaterials().wheel }));
    if (parts.length) vehicles.set(vehicle, { parts, distant: false });
    return;
  }
  if (!MeshoptSimplifier.supported) return;
  await MeshoptSimplifier.ready;
  if (!vehicle.mesh) return;
  const wheelsOnly = wheelsOnlyTrafficLod(vehicle.type);
  const wheelError = wheelsOnly ? 0.012 : 0.035;
  const bodyError = vehicle.type === 'taxi' || vehicle.type === 'sedan' ? 0.0035 : 0.012;
  if (!wheelsOnly) suspendDamage(vehicle);
  const body = wheelsOnly ? undefined : vehicle.body.getObjectByName('body');
  if (!wheelsOnly && !(body instanceof THREE.Mesh)) return;
  const parts: LodPart[] = [];
  for (const mesh of body instanceof THREE.Mesh ? [body, ...vehicle.wheels] : vehicle.wheels) {
    const near = mesh.geometry;
    const wheel = mesh !== body;
    const far = simplify(mesh, wheel, wheel ? wheelError : bodyError);
    const farMaterial = wheel && !Array.isArray(mesh.material) ? smoothWheelMaterial(mesh.material) : undefined;
    if (farMaterial) parts.push({ mesh, near, far, nearMaterial: mesh.material, farMaterial });
    else if (near !== far) parts.push({ mesh, near, far });
  }
  if (parts.length) vehicles.set(vehicle, { parts, distant: false });
}

export function updateTrafficLod(vehicle: Vehicle, distanceSquared: number, frame?: TrafficDamageFrame): void {
  const lod = vehicles.get(vehicle);
  if (!lod) return syncPanelDamage(vehicle, distanceSquared >= TRAFFIC_LOD_FAR_DISTANCE_SQUARED, frame, distanceSquared);
  const traffic = vehicle.role === 'traffic' && (!vehicle.tractor || vehicle.tractor.role === 'traffic');
  const police = vehicle.role === 'police' && (vehicle.type === 'interceptor' || vehicle.type === 'interceptor-c5' || vehicle.type === 'swat');
  const distant = (traffic || police) && distanceSquared >= (lod.distant ? NEAR_DISTANCE_SQUARED : TRAFFIC_LOD_FAR_DISTANCE_SQUARED);
  if (distant === lod.distant) return syncPanelDamage(vehicle, distant, frame, distanceSquared);
  if (distant) syncPanelDamage(vehicle, true);
  lod.distant = distant;
  showPipes(vehicle.body, !distant);
  for (const { mesh, near, far, nearMaterial, farMaterial } of lod.parts) {
    mesh.geometry = distant ? far : near;
    if (nearMaterial && farMaterial) mesh.material = distant ? farMaterial : nearMaterial;
  }
  if (!distant) syncPanelDamage(vehicle, false, frame, distanceSquared);
}
