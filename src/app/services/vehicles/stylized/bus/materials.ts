import * as THREE from 'three';
import { GLASS_COLOR, GLASS_FINISH, PAINT_CHANNEL_CAP, PAINT_FINISH, TIRE_FINISH, TRIM_FINISH } from '../finish';
import { SIDES } from '../types';
import { PartBin, createReverseMaterial, sideDisc } from '../kit';

const PAINT_DESATURATE = 0.14;

export const BACKING = {
  ceiling: 0x2a3039,
  interior: 0x0d1015,
};

export const C = {
  paint: 0xffffff,
  frame: 0x101216,
  pillar: 0x0e1013,
  skirt: 0x1a1c21,
  leaf: 0x1a1d24,
  arch: 0x040405,
  bumper: 0x23262d,
  acUnit: 0xc8ccd2,
  mirror: 0x15171b,
  lens: 0xf4f6fb,
  amber: 0xff9a18,
  signHousing: 0x08090a,
  signAmber: 0xffb000,
  tailRed: 0xd01c1c,
  grilleBack: 0x0b0c0f,
  slat: 0x3a3d45,
  plate: 0xc2cad4,
  skirtStrip: 0x2b2f37,
  rubber: 0x0c0d10,
  handrail: 0xe8c020,
  step: 0x30343c,
  wiper: 0x0b0c0e,
  mirrorFace: 0x6f8199,
  exhaust: 0x8b919b,
  pipeMouth: 0x050506,
  chrome: 0xb9c0c9,
  lampHousing: 0x14161a,
  lampBack: 0x08090b,
  drl: 0xf2f6ff,
  fogLens: 0xe8eef8,
  platePocket: 0x15181d,
  plateFrame: 0x3c424b,
  plateLamp: 0xf0f4fb,
  reflector: 0xc42222,
  seam: 0x0b0c0e,
  handle: 0x22262c,
  acBase: 0x8d939b,
  acTop: 0xd6dae0,
  acVent: 0x3a3f47,
  hatch: 0xd2d6dc,
  hatchRim: 0x2a2e35,
  antenna: 0x1a1d22,
  mirrorBack: 0x2b3038,
  tread: 0x181a1f,
  brakeDrum: 0x33373e,
  trimRing: 0x555b64,
  fuelDoor: 0x1d2026,
  marker: 0xd01c1c,
  tire: 0x111215,
  rim: 0x2c3038,
  hub: 0x9ba3ad,
  lug: 0x08090b,
};

interface StylizedSharedMaterials {
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
}

const bodyMaterialCache = new Map<number, THREE.MeshStandardMaterial>();
let sharedMaterials: StylizedSharedMaterials | null = null;
const wheelDetails = {
  full: { tire: 30, rim: 22, face: 32, trim: 24, trimTube: 4, ring: 22, hub: 16, cap: 12, hole: 10, bolt: 6 },
  truckNear: { tire: 24, rim: 18, face: 24, trim: 18, trimTube: 4, ring: 16, hub: 12, cap: 8, hole: 6, bolt: 4 },
  truckFar: { tire: 14, rim: 12, face: 16, trim: 14, trimTube: 3, ring: 0, hub: 10, cap: 6, hole: 4, bolt: 0 },
} as const;
const wheelGeometries = new Map<keyof typeof wheelDetails, THREE.BufferGeometry>();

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
    name: `stylized_bus_body_${color.toString(16)}`,
    color: new THREE.Color(capChannels(color)),
    vertexColors: true,
    ...PAINT_FINISH,
  });
  bodyMaterialCache.set(color, mat);
  return mat;
}

export function getSharedMaterials(): StylizedSharedMaterials {
  if (sharedMaterials) return sharedMaterials;
  sharedMaterials = {
    trim: new THREE.MeshStandardMaterial({ name: 'stylized_bus_trim', vertexColors: true, ...TRIM_FINISH }),
    glass: new THREE.MeshStandardMaterial({
      name: 'stylized_bus_glass',
      color: GLASS_COLOR,
      ...GLASS_FINISH,
    }),
    wheel: new THREE.MeshStandardMaterial({ name: 'stylized_bus_wheel', vertexColors: true, ...TIRE_FINISH }),
    reverse: createReverseMaterial('stylized_bus_reverse'),
  };
  return sharedMaterials;
}

export function getWheelGeometry(detail: keyof typeof wheelDetails = 'full'): THREE.BufferGeometry {
  const cached = wheelGeometries.get(detail);
  if (cached) return cached;
  const segments = wheelDetails[detail];
  const bin = new PartBin();

  const profile = detail === 'truckFar' ? [
    [0.70, -0.50], [0.90, -0.50], [1.00, -0.38], [1.00, 0.38], [0.90, 0.50], [0.70, 0.50], [0.70, -0.50],
  ] : [
    [0.70, -0.50], [0.90, -0.50], [0.98, -0.46], [1.00, -0.38],
    [1.00, 0.38], [0.98, 0.46], [0.90, 0.50], [0.70, 0.50], [0.70, -0.50],
  ];
  const tire = new THREE.LatheGeometry(
    profile.map(([r, a]) => new THREE.Vector2(r, a)),
    segments.tire,
  ).rotateZ(-Math.PI / 2);
  bin.add(tire, C.tire);

  bin.add(new THREE.CylinderGeometry(0.63, 0.63, 0.86, segments.rim, 1, true).rotateZ(Math.PI / 2), C.rim);

  for (const side of SIDES) {
    bin.add(new THREE.CylinderGeometry(0.60, 0.52, 0.20, segments.rim, 1, true).rotateZ(Math.PI / 2).translate(side * 0.30, 0, 0), C.rim);
    bin.add(sideDisc(0.52, segments.face, side, 0.392, 0, 0), C.chrome);
    bin.add(new THREE.TorusGeometry(0.655, 0.022, segments.trimTube, segments.trim).rotateY(Math.PI / 2).translate(side * 0.435, 0, 0), C.trimRing);
    if (segments.ring) bin.add(new THREE.TorusGeometry(0.545, 0.014, 3, segments.ring).rotateY(Math.PI / 2).translate(side * 0.375, 0, 0), C.chrome);
    bin.add(sideDisc(0.20, segments.hub, side, 0.412, 0, 0), C.chrome);
    bin.add(sideDisc(0.095, segments.cap, side, 0.421, 0, 0), C.lug);
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      bin.add(sideDisc(0.048, segments.hole, side, 0.396, 0.44 * Math.cos(angle), 0.44 * Math.sin(angle)), C.lug);
      if (segments.bolt) bin.add(sideDisc(0.019, segments.bolt, side, 0.419, 0.15 * Math.cos(angle), 0.15 * Math.sin(angle)), C.hub);
    }
  }

  const geometry = bin.build();
  wheelGeometries.set(detail, geometry);
  return geometry;
}

export function disposeBusMaterials(): void {
  for (const geo of wheelGeometries.values()) geo.dispose();
  wheelGeometries.clear();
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
