import * as THREE from 'three';
import { GLASS_FINISH, PAINT_CHANNEL_CAP, PAINT_FINISH, RIM_FINISH, TIRE_FINISH, TRIM_FINISH, paintFinish } from '../finish';
import { SIDES } from '../types';
import { PartBin, createReverseMaterial } from '../kit';
import { LoftWheelBins, addWheelBarrel, mergeWheelBins } from './wheels';

const PAINT_DESATURATE = 0.14;

export const GLASS_TINT = {
  screen: 0x26303e,
  side: 0x2a3442,
  rear: 0x1c222c,
};

export const C = {
  paint: 0xffffff,
  frame: 0x0b0d11,
  skirt: 0x15171c,
  arch: 0x040405,
  splitter: 0x0c0d10,
  mirror: 0x14161a,
  mirrorFace: 0x6b7c92,
  lens: 0xf0f4fb,
  lensBack: 0x20252e,
  lampHousing: 0x4a515c,
  amber: 0xff9a18,
  tailRed: 0xc81818,
  tailDeep: 0x5a0b0b,
  ringChrome: 0xc4cad4,
  reverse: 0xf4f6ff,
  grilleBack: 0x08090c,
  slat: 0x3b3f48,
  intercooler: 0x9aa3b0,
  plate: 0xd7dce4,
  badge: 0xc81818,
  stripe: 0x1b55cc,
  graphic: 0xc0c8d4,
  fog: 0xffdd66,
  wiper: 0x0a0b0d,
  exhaust: 0xa8aeb8,
  pipeMouth: 0x050506,
  wing: 0x121418,
  handle: 0x101216,
  tire: 0x101114,
  rim: 0xc8ced8,
  rimDark: 0x24272e,
  brake: 0x7c828c,
  hub: 0x2a2e36,
  spoke: 0xc8ced8,
  chromeSpoke: 0xe6eaf0,
  gunmetal: 0x3a3f47,
  pandaWhite: 0xe9ecf0,
  smokedAmber: 0x7a4a12,
  smokedRed: 0x8a1212,
  lug: 0x08090b,
};

export interface LoftPaint {
  roughness: number;
  metalness: number;
  rimColor?: number;
  rimShare?: number;
}

export interface LoftSharedMaterials {
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  tire: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
  glow: THREE.MeshBasicMaterial;
  popupClosed: THREE.MeshStandardMaterial;
  popupOpen: THREE.MeshStandardMaterial;
  popupLens: THREE.MeshBasicMaterial;
}

export interface LoftMaterials {
  body(color: number): THREE.MeshPhysicalMaterial;
  shared(): LoftSharedMaterials;
  wheel(): THREE.BufferGeometry;
  setPopups(open: boolean): void;
  dispose(): void;
}

function capChannels(hex: number): number {
  const channels = [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff];
  const luma = 0.299 * channels[0] + 0.587 * channels[1] + 0.114 * channels[2];
  const muted = channels.map((c) => c + (luma - c) * PAINT_DESATURATE);
  const peak = Math.max(...muted);
  const scale = peak > PAINT_CHANNEL_CAP ? PAINT_CHANNEL_CAP / peak : 1;
  const [r, g, b] = muted.map((c) => Math.floor(c * scale));
  return (r << 16) | (g << 8) | b;
}

/** Materiais de um carro em loft: `drawFace` desenha os raios de um lado da roda. */
export function loftMaterials(name: string, paint: LoftPaint, drawFace: (bin: PartBin, side: number) => void): LoftMaterials {
  const bodies = new Map<number, THREE.MeshPhysicalMaterial>();
  let shared: LoftSharedMaterials | null = null;
  let wheelGeo: THREE.BufferGeometry | null = null;
  let popupsOpen = false;
  let popupTint = 0xffffff;
  const applyPopups = (): void => {
    if (!shared) return;
    shared.popupClosed.color.setHex(popupTint);
    shared.popupOpen.color.setHex(popupTint);
    shared.popupClosed.visible = !popupsOpen;
    shared.popupOpen.visible = popupsOpen;
    shared.popupLens.visible = popupsOpen;
  };
  return {
    body(color) {
      popupTint = capChannels(color);
      applyPopups();
      const cached = bodies.get(color);
      if (cached) return cached;
      const mat = new THREE.MeshPhysicalMaterial({
        name: `stylized_${name}_body_${color.toString(16)}`,
        color: new THREE.Color(capChannels(color)),
        vertexColors: true,
        ...paintFinish(paint.roughness, paint.metalness),
      });
      bodies.set(color, mat);
      return mat;
    },
    shared() {
      shared ??= {
        trim: new THREE.MeshStandardMaterial({ name: `stylized_${name}_trim`, vertexColors: true, ...TRIM_FINISH }),
        glass: new THREE.MeshStandardMaterial({ name: `stylized_${name}_glass`, vertexColors: true, ...GLASS_FINISH }),
        tire: new THREE.MeshStandardMaterial({ name: `stylized_${name}_tire`, vertexColors: true, ...TIRE_FINISH }),
        wheel: new THREE.MeshStandardMaterial({ name: `stylized_${name}_wheel`, vertexColors: true, ...RIM_FINISH, side: THREE.DoubleSide }),
        reverse: createReverseMaterial(`stylized_${name}_reverse`),
        glow: new THREE.MeshBasicMaterial({ name: `stylized_${name}_glow`, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
        popupClosed: new THREE.MeshStandardMaterial({ name: `stylized_${name}_popup_closed`, vertexColors: true, ...PAINT_FINISH }),
        popupOpen: new THREE.MeshStandardMaterial({ name: `stylized_${name}_popup_open`, vertexColors: true, ...PAINT_FINISH }),
        popupLens: new THREE.MeshBasicMaterial({ name: `stylized_${name}_popup_lens`, color: 0xfff6d8 }),
      };
      applyPopups();
      return shared;
    },
    setPopups(open) {
      popupsOpen = open;
      applyPopups();
    },
    wheel() {
      if (wheelGeo) return wheelGeo;
      const bins: LoftWheelBins = { tire: new PartBin(), metal: new PartBin() };
      addWheelBarrel(bins, paint.rimColor, paint.rimShare);
      for (const side of SIDES) drawFace(bins.metal, side);
      wheelGeo = mergeWheelBins(bins);
      return wheelGeo;
    },
    dispose() {
      wheelGeo?.dispose();
      wheelGeo = null;
      if (shared) {
        shared.trim.dispose();
        shared.glass.dispose();
        shared.tire.dispose();
        shared.wheel.dispose();
        shared.reverse.dispose();
        shared.glow.dispose();
        shared.popupClosed.dispose();
        shared.popupOpen.dispose();
        shared.popupLens.dispose();
        shared = null;
      }
      for (const mat of bodies.values()) mat.dispose();
      bodies.clear();
    },
  };
}
