import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleType } from '../../models/types';
import { realRears } from '../game/dev-trials';
import { CAR_REARS, type Exhaust, type Metal, type Tip } from './car-rears';

export const PIPES = 'exhaust_pipes';

const SIDES = 14;
const CREASE = 0.7;
const SOOT = 0x090d14;
/** Colour of the pipe by distance from the mouth, m. Titanium turns blue, purple and gold where it runs hot. */
const METALS: Record<Metal, readonly (readonly [at: number, color: number])[]> = {
  steel: [[0, 0x9aa2ad]],
  chrome: [[0, 0xd3d9e0]],
  black: [[0, 0x262b33]],
  titanium: [[0, 0x3b5fc4], [0.05, 0x7d4fa6], [0.1, 0xcf9a4c], [0.17, 0xaab0b8]],
};

const geometries = new Map<VehicleType, THREE.BufferGeometry>();
const metal = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, vertexColors: true, roughness: 0.4, metalness: 0.24 });
// Turning the trial off hides the pipes of the cars already on the road.
Object.defineProperty(metal, 'visible', { get: realRears });

const down = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

/** Unit vector of the gas leaving `tip`, in the body frame. */
export function jetDirection({ aim }: Exhaust, tip: Tip, target: THREE.Vector3): THREE.Vector3 {
  return aim ? target.set(aim[0] * Math.sign(tip[0]), aim[1], aim[2]).normalize() : target.set(0, 0, -1);
}

function pipe(exhaust: Exhaust, tip: Tip): THREE.BufferGeometry {
  const { metal: finish, length, shield } = exhaust.made!;
  const [x, y, z, r] = tip;
  const bands = METALS[finish];
  const tone = bands[bands.length - 1][1];
  // A short tip covers a painted disc, so its throat ends before that disc shows inside it.
  const throat = Math.min(0.13, 0.15 * length);
  // Radius, distance from the mouth and colour, from the bottom of the throat out over the lip and along the pipe.
  const rings: [radius: number, at: number, color: number][] = [
    [0, throat, SOOT], [0.8 * r, throat, SOOT], [0.82 * r, 0.02, SOOT], [0.86 * r, 0.006, bands[0][1]],
    [0.94 * r, 0, bands[0][1]], [r, 0.008, bands[0][1]],
    ...bands.slice(1).map(([at, color]): [number, number, number] => [r, at, color]),
    ...(shield ? [[r, 0.55, tone], [1.4 * r, 0.57, SOOT], [1.4 * r, 0.6, tone], [1.4 * r, 1.75, tone], [1.4 * r, 1.78, SOOT], [r, 1.8, tone]] as [number, number, number][] : []),
    [r, length, tone], [0, length, tone],
  ];
  const geometry = new THREE.LatheGeometry(rings.map(([radius, at]) => new THREE.Vector2(radius, at)), SIDES);
  geometry.deleteAttribute('uv');
  const colors = new Float32Array(geometry.getAttribute('position').count * 3), tint = new THREE.Color();
  for (let i = 0; i < colors.length / 3; i++) tint.setHex(rings[i % rings.length][2]).toArray(colors, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const turn = new THREE.Quaternion().setFromUnitVectors(up, jetDirection(exhaust, tip, down).negate());
  geometry.applyQuaternion(turn).translate(x, y, z);
  return toCreasedNormals(geometry, CREASE);
}

/** Bolts the exhaust to a car whose model came without one. */
export function mountExhaust(type: VehicleType, body: THREE.Object3D): void {
  const { exhaust } = CAR_REARS[type];
  if (!exhaust.made || !realRears()) return;
  let geometry = geometries.get(type);
  if (!geometry) {
    geometry = mergeGeometries(exhaust.tips.map(tip => pipe(exhaust, tip)));
    geometries.set(type, geometry);
  }
  const mesh = new THREE.Mesh(geometry, metal);
  mesh.name = PIPES;
  mesh.receiveShadow = true;
  body.add(mesh);
}

export function showPipes(body: THREE.Object3D | undefined, shown: boolean): void {
  const pipes = body?.getObjectByName(PIPES);
  if (pipes) pipes.visible = shown;
}
