import * as THREE from 'three';
import { PAINT_CHANNEL_CAP, PAINT_FINISH, TIRE_FINISH, TRIM_FINISH } from '../finish';
import { createReverseMaterial, createTintedGlassMaterial } from '../kit';

const PAINT_DESATURATE = 0.14;

export const BACKING = {
  ceiling: 0x2a3039,
  interior: 0x0d1015,
};

export const GLASS_TINT = {
  screen: 0x1a2230,
  side: 0x232b38,
  quarter: 0x2e3846,
};

export const C = {
  paint: 0xffffff,
  frame: 0x101216,
  pillar: 0x0e1013,
  arch: 0x040405,
  bumper: 0x23262d,
  grilleBack: 0x0b0c0f,
  slat: 0x3a3d45,
  chrome: 0xc3ccdf,
  lens: 0xf4f6fb,
  amber: 0xff9a18,
  tailRed: 0xd01c1c,
  plate: 0xe7e9ee,
  plateBack: 0x2e323b,
  rubber: 0x0c0d10,
  step: 0x30343c,
  wiper: 0x0b0c0e,
  mirror: 0x15171b,
  mirrorFace: 0x6f8199,
  chassis: 0x1c212a,
  underbody: 0x0b0d10,
  doorLeaf: 0xd9dde3,
  doorFrame: 0x9aa0a8,
  hinge: 0x6d727c,
  rod: 0xc9ced6,
  tank: 0x8b919b,
  exhaust: 0x8b919b,
  pipeMouth: 0x050506,
  mudflap: 0x101216,
  roofRail: 0xb9bfc7,
  rearFrame: 0x868d97,
  tape: 0xe8ebef,
  skirt: 0x1a1c21,
  seal: 0x0a0b0e,
  handle: 0x1a1d24,
  shadow: 0x07080a,
  fender: 0x15171b,
};

interface StylizedSharedMaterials {
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
}

const bodyMaterialCache = new Map<number, THREE.MeshStandardMaterial>();
let sharedMaterials: StylizedSharedMaterials | null = null;

function capChannels(hex: number): number {
  const channels = [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
  const luma = 0.299 * channels[0] + 0.587 * channels[1] + 0.114 * channels[2];
  const muted = channels.map((c) => c + (luma - c) * PAINT_DESATURATE);
  const peak = Math.max(...muted);
  const scale = peak > PAINT_CHANNEL_CAP ? PAINT_CHANNEL_CAP / peak : 1;
  const [r, g, b] = muted.map((c) => Math.floor(c * scale));
  return (r << 16) | (g << 8) | b;
}

export function getBodyMaterial(color: number, roughness?: number): THREE.MeshStandardMaterial {
  const key = roughness === undefined ? color : color + 0x1000000;
  const cached = bodyMaterialCache.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshStandardMaterial({
    name: `stylized_truck_body_${color.toString(16)}`,
    color: new THREE.Color(capChannels(color)),
    vertexColors: true,
    ...PAINT_FINISH,
    roughness: roughness ?? PAINT_FINISH.roughness,
  });
  bodyMaterialCache.set(key, mat);
  return mat;
}

export function getSharedMaterials(): StylizedSharedMaterials {
  if (sharedMaterials) return sharedMaterials;
  sharedMaterials = {
    trim: new THREE.MeshStandardMaterial({ name: 'stylized_truck_trim', vertexColors: true, ...TRIM_FINISH }),
    glass: createTintedGlassMaterial('stylized_truck_glass'),
    wheel: new THREE.MeshStandardMaterial({ name: 'stylized_truck_wheel', vertexColors: true, ...TIRE_FINISH }),
    reverse: createReverseMaterial('stylized_truck_reverse'),
  };
  return sharedMaterials;
}

export function disposeTruckMaterials(): void {
  if (sharedMaterials) {
    sharedMaterials.trim.dispose();
    sharedMaterials.glass.dispose();
    sharedMaterials.wheel.dispose();
    sharedMaterials.reverse.dispose();
    sharedMaterials = null;
  }
  for (const mat of bodyMaterialCache.values()) {
    mat.dispose();
  }
  bodyMaterialCache.clear();
}
