import { TIRE_COLOR } from '../kaido/tire-texture';
import { TreadWheelBin } from '../kaido/merged-wheel-tread';
import * as THREE from 'three';
import { PAINT_CHANNEL_CAP, PAINT_FINISH, TIRE_FINISH, TRIM_FINISH } from '../finish';
import { PartBin, createReverseMaterial, createTintedGlassMaterial } from '../kit';

const PAINT_DESATURATE = 0.14;

export const BACKING = {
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
  pillar: 0x0e1013,
  seam: 0x0b0c0e,
  skirt: 0x1a1c21,
  skirtStrip: 0x2b2f37,
  bumper: 0x1e2128,
  arch: 0x040405,
  grille: 0x0b0c0f,
  slat: 0x606874,
  chrome: 0xb9c0c9,
  lampHousing: 0x14161a,
  lens: 0xf4f6fb,
  drl: 0xf2f6ff,
  amber: 0xff9a18,
  tailRed: 0xd01c1c,
  plate: 0xc2cad4,
  platePocket: 0x15181d,
  plateFrame: 0x3c424b,
  handle: 0x22262c,
  handleBar: 0xa8b0ba,
  mirrorFace: 0x6f8199,
  towHook: 0x4a5058,
  tire: TIRE_COLOR,
  rim: 0x2c3038,
  steel: 0x8f97a1,
  hub: 0x9ba3ad,
  brakeDrum: 0x33373e,
  trimRing: 0x555b64,
  cup: 0xa9b1bb,
  bulb: 0xfff6d6,
};

export interface PassengerSharedMaterials {
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
  /** Tampas dos faróis escamoteáveis fechadas (pintadas com a cor do carro). */
  popupClosed: THREE.MeshStandardMaterial;
  /** Conjunto do farol exposto quando as tampas sobem. */
  popupOpen: THREE.MeshStandardMaterial;
  popupLens: THREE.MeshBasicMaterial;
}

export interface PassengerMaterials {
  body(color: number): THREE.MeshStandardMaterial;
  shared(): PassengerSharedMaterials;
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

/** `drawWheel` draws at unit radius and unit width; the rig scales it per slot. */
export function passengerMaterials(name: string, drawWheel: (bin: PartBin) => void, exactPaint: boolean = false, finish = PAINT_FINISH, createGlass = createTintedGlassMaterial): PassengerMaterials {
  const bodyCache = new Map<number, THREE.MeshStandardMaterial>();
  let shared: PassengerSharedMaterials | null = null;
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
      const cached = bodyCache.get(color);
      if (cached) return cached;
      const mat = new THREE.MeshStandardMaterial({
        name: `stylized_${name}_body_${color.toString(16)}`,
        color: new THREE.Color(exactPaint ? color : capChannels(color)),
        vertexColors: true,
        ...finish,
      });
      bodyCache.set(color, mat);
      return mat;
    },
    shared() {
      shared ??= {
        trim: new THREE.MeshStandardMaterial({ name: `stylized_${name}_trim`, vertexColors: true, ...TRIM_FINISH }),
        glass: createGlass(`stylized_${name}_glass`),
        wheel: new THREE.MeshStandardMaterial({ name: `stylized_${name}_wheel`, vertexColors: true, ...TIRE_FINISH }),
        reverse: createReverseMaterial(`stylized_${name}_reverse`),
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
      const bin = name === 'dmc' ? new TreadWheelBin() : new PartBin();
      drawWheel(bin);
      wheelGeo = bin.build();
      return wheelGeo;
    },
    dispose() {
      wheelGeo?.dispose();
      wheelGeo = null;
      if (shared) {
        shared.trim.dispose();
        shared.glass.dispose();
        shared.wheel.dispose();
        shared.reverse.dispose();
        shared.popupClosed.dispose();
        shared.popupOpen.dispose();
        shared.popupLens.dispose();
        shared = null;
      }
      for (const mat of bodyCache.values()) mat.dispose();
      bodyCache.clear();
    },
  };
}
