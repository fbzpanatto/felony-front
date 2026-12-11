import * as THREE from 'three';
import { PAINT_CHANNEL_CAP, PAINT_FINISH, TIRE_FINISH, TRIM_FINISH } from '../finish';
import { createReverseMaterial, createTintedGlassMaterial } from '../kit';

const PAINT_DESATURATE = 0.14;

export const BACKING = {
  ceiling: 0x2a3039,
  interior: 0x0d1015,
};

export const GLASS_TINT = {
  screen: 0x1b2330,
  side: 0x232b38,
  rear: 0x151820,
};

export const C = {
  paint: 0xffffff,
  rubber: 0x0c0d10,
  frame: 0x101216,
  pillar: 0x0e1013,
  seam: 0x0b0c0e,
  skirt: 0x1a1c21,
  skirtStrip: 0x2b2f37,
  bumper: 0x1e2128,
  bumperLip: 0x2b2f37,
  arch: 0x040405,
  grille: 0x0b0c0f,
  slat: 0x606874,
  chrome: 0xb9c0c9,
  lampHousing: 0x14161a,
  lampBack: 0x08090b,
  lens: 0xf4f6fb,
  drl: 0xf2f6ff,
  amber: 0xff9a18,
  tailRed: 0xd01c1c,
  reflector: 0xc42222,
  plate: 0xc2cad4,
  platePocket: 0x15181d,
  plateFrame: 0x3c424b,
  plateLamp: 0xf0f4fb,
  handle: 0x22262c,
  handleBar: 0xa8b0ba,
  hinge: 0x1a1d22,
  mirror: 0x15171b,
  mirrorBack: 0x2b3038,
  mirrorFace: 0x6f8199,
  antenna: 0x1a1d22,
  acBase: 0x8d939b,
  vent: 0x2a2e35,
  step: 0x30343c,
  wiper: 0x0b0c0e,
  exhaust: 0x8b919b,
  pipeMouth: 0x050506,
  towHook: 0x4a5058,
  fogLens: 0xd8dee8,
  tire: 0x111215,
  rim: 0x2c3038,
  steel: 0x8f97a1,
  hub: 0x9ba3ad,
  lug: 0x08090b,
  brakeDrum: 0x33373e,
  trimRing: 0x555b64,
  beacon: 0xd01c1c,
};

interface VanSharedMaterials {
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
}

const bodyMaterialCache = new Map<number, THREE.MeshStandardMaterial>();
let sharedMaterials: VanSharedMaterials | null = null;

function capChannels(hex: number): number {
  const channels = [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
  const luma = 0.299 * channels[0] + 0.587 * channels[1] + 0.114 * channels[2];
  const muted = channels.map((c) => c + (luma - c) * PAINT_DESATURATE);
  const peak = Math.max(...muted);
  const scale = peak > PAINT_CHANNEL_CAP ? PAINT_CHANNEL_CAP / peak : 1;
  const [r, g, b] = muted.map((c) => Math.floor(c * scale));
  return (r << 16) | (g << 8) | b;
}

export function getBodyMaterial(color: number): THREE.MeshStandardMaterial {
  const cached = bodyMaterialCache.get(color);
  if (cached) return cached;
  const mat = new THREE.MeshStandardMaterial({
    name: `stylized_van_body_${color.toString(16)}`,
    color: new THREE.Color(capChannels(color)),
    vertexColors: true,
    ...PAINT_FINISH,
  });
  bodyMaterialCache.set(color, mat);
  return mat;
}

export function getSharedMaterials(): VanSharedMaterials {
  if (sharedMaterials) return sharedMaterials;
  sharedMaterials = {
    trim: new THREE.MeshStandardMaterial({ name: 'stylized_van_trim', vertexColors: true, ...TRIM_FINISH }),
    glass: createTintedGlassMaterial('stylized_van_glass'),
    wheel: new THREE.MeshStandardMaterial({ name: 'stylized_van_wheel', vertexColors: true, ...TIRE_FINISH }),
    reverse: createReverseMaterial('stylized_van_reverse'),
  };
  return sharedMaterials;
}

export function disposeVanMaterials(): void {
  if (sharedMaterials) {
    sharedMaterials.trim.dispose();
    sharedMaterials.glass.dispose();
    sharedMaterials.wheel.dispose();
    sharedMaterials.reverse.dispose();
    sharedMaterials = null;
  }
  for (const mat of bodyMaterialCache.values()) mat.dispose();
  bodyMaterialCache.clear();
}
