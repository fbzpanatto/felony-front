import * as THREE from 'three';
import { SIDES } from '../types';
import { PartBin, createReverseMaterial, createTintedGlassMaterial, sideDisc } from '../kit';

const PAINT_DESATURATE = 0.06;

export const C = {
  paint: 0xffffff,
  glassSide: 0x1b2230,
  glassScreen: 0x141a26,
  glassRear: 0x10151f,
  trim: 0x0e1013,
  seam: 0x090a0c,
  skirt: 0x191c22,
  arch: 0x050506,
  bumper: 0x1e2128,
  grille: 0x080a0d,
  slat: 0x3b4048,
  carbon: 0x14171c,
  chrome: 0xbfc6d0,
  steel: 0x8b919b,
  tailRed: 0xc21a14,
  amber: 0xff8a14,
  lens: 0xeef4ff,
  drl: 0xf4f8ff,
  plate: 0xc6ccd6,
  exhaust: 0x9aa1ab,
  pipeMouth: 0x040405,
  mirrorFace: 0x6d7f96,
  tire: 0x111215,
  rim: 0x23272e,
  hub: 0x9ba3ad,
  lug: 0x08090b,
  brake: 0x3a3f47,
  caliper: 0x141519,
};

interface StylizedSharedMaterials {
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
}

const bodyMaterialCache = new Map<number, THREE.MeshStandardMaterial>();
let sharedMaterials: StylizedSharedMaterials | null = null;
let sharedWheelGeometry: THREE.BufferGeometry | null = null;

function capChannels(hex: number): number {
  const channels = [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
  return (Math.min(channels[0], 0xff) << 16) | (Math.min(channels[1], 0xff) << 8) | Math.min(channels[2], 0xff);
}

export function getBodyMaterial(color: number): THREE.MeshStandardMaterial {
  const key = capChannels(color);
  const cached = bodyMaterialCache.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshStandardMaterial({
    name: `stylized_ronin_body_${key.toString(16)}`,
    vertexColors: true,
    color: new THREE.Color(key).lerp(new THREE.Color(0xffffff), PAINT_DESATURATE),
    roughness: 0.5,
    metalness: 0.22,
  });
  bodyMaterialCache.set(key, mat);
  return mat;
}

export function getSharedMaterials(): StylizedSharedMaterials {
  if (sharedMaterials) return sharedMaterials;
  sharedMaterials = {
    trim: new THREE.MeshStandardMaterial({ name: 'stylized_ronin_trim', vertexColors: true, roughness: 0.58, metalness: 0.18 }),
    glass: createTintedGlassMaterial('stylized_ronin_glass'),
    wheel: new THREE.MeshStandardMaterial({ name: 'stylized_ronin_wheel', vertexColors: true, roughness: 0.85, metalness: 0.05 }),
    reverse: createReverseMaterial('stylized_ronin_reverse'),
  };
  return sharedMaterials;
}

/** Roda unitária (raio 1, largura 1) — escala aplicada por `addWheelSet`. */
export function getWheelGeometry(): THREE.BufferGeometry {
  if (sharedWheelGeometry) return sharedWheelGeometry;
  const bin = new PartBin();

  const profile = [
    [0.66, -0.5], [0.86, -0.5], [0.96, -0.44], [1.0, -0.34],
    [1.0, 0.34], [0.96, 0.44], [0.86, 0.5], [0.66, 0.5], [0.66, -0.5],
  ];
  bin.add(new THREE.LatheGeometry(profile.map(([r, a]) => new THREE.Vector2(r, a)), 30).rotateZ(-Math.PI / 2), C.tire);

  bin.add(new THREE.CylinderGeometry(0.66, 0.66, 0.86, 26, 1, true).rotateZ(Math.PI / 2), C.rim);

  for (const side of SIDES) {
    bin.add(new THREE.CylinderGeometry(0.62, 0.55, 0.16, 26, 1, true).rotateZ(Math.PI / 2).translate(side * 0.34, 0, 0), C.rim);
    bin.add(sideDisc(0.34, 20, side, 0.402, 0, 0), C.brake);
    bin.add(sideDisc(0.155, 18, side, 0.418, 0, 0), C.hub);
    bin.add(sideDisc(0.09, 12, side, 0.426, 0, 0), C.lug);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const spoke = new THREE.BoxGeometry(0.09, 0.5, 0.16)
        .rotateX(a)
        .translate(side * 0.36, Math.sin(a) * 0.36, Math.cos(a) * 0.36);
      bin.add(spoke, C.rim);
    }
    bin.add(new THREE.TorusGeometry(0.63, 0.022, 5, 26).rotateY(Math.PI / 2).translate(side * 0.44, 0, 0), C.chrome);
    bin.add(sideDisc(0.055, 12, side, 0.44, 0, 0), C.lug);
  }

  sharedWheelGeometry = bin.build();
  return sharedWheelGeometry;
}

export function disposeRoninMaterials(): void {
  sharedWheelGeometry?.dispose();
  sharedWheelGeometry = null;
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
