import * as THREE from 'three';
import { Pt } from '../types';

export const ATLAS = 256;
export const END = 2.7;

const STRIP_H = 72;
const TOP_Y = 144;
const FACE_Y = 216;
const FACE_W = 72;
const FACE_H = 36;
const WHEEL_X = 144;
const PALETTE_X = 184;
const SWATCH = 6;
const Y_MAX = 1.5;
const HALF = 1.2;
const FACE_FLOOR = 0.25;
const FACE_TOP = 1.1;
const DITHER_STEP = 14;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

export const WHEEL_RECT = { x: WHEEL_X, y: FACE_Y, size: FACE_H };

export const PAINT = {
  cobaltHi: '#3f86ff',
  cobalt: '#1c49d8',
  cobaltLo: '#0a1a66',
  white: '#f6f7fb',
  black: '#07080d',
  red: '#e8182c',
  yellow: '#ffd21f',
  orange: '#ff7a12',
  magenta: '#ff4f9a',
  violet: '#34157a',
  silver: '#aab4c6',
} as const;

export type PaintName = keyof typeof PAINT;
const NAMES = Object.keys(PAINT) as PaintName[];

const GLYPHS: Record<string, readonly string[]> = {
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '10101', '11001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
};

export const sideU = (z: number, side: number): number => (side > 0 ? END - z : z + END) / (2 * END) * ATLAS;
export const sideV = (y: number, side: number): number => (side > 0 ? 0 : STRIP_H) + ((Y_MAX - y) / Y_MAX) * STRIP_H;
export const topU = (z: number): number => (END - z) / (2 * END) * ATLAS;
export const topV = (x: number): number => TOP_Y + ((HALF + x) / (2 * HALF)) * STRIP_H;
export const frontU = (x: number): number => ((HALF + x) / (2 * HALF)) * FACE_W;
export const rearU = (x: number): number => FACE_W + ((HALF - x) / (2 * HALF)) * FACE_W;
export const faceV = (y: number): number => FACE_Y + ((FACE_TOP - y) / (FACE_TOP - FACE_FLOOR)) * FACE_H;

export function paletteUv(name: PaintName): Pt {
  const i = NAMES.indexOf(name);
  const col = i % 8;
  const row = (i - col) / 8;
  return [PALETTE_X + (col + 0.5) * SWATCH, FACE_Y + (row + 0.5) * SWATCH];
}

type Ctx = CanvasRenderingContext2D;
type RowPaint = (row: number) => string;

function poly(ctx: Ctx, points: readonly Pt[], fill: string | CanvasGradient): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
}

function ramp(ctx: Ctx, y0: number, y1: number, stops: readonly string[]): CanvasGradient {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
  return g;
}

function text(ctx: Ctx, label: string, cx: number, cy: number, scale: number, paint: RowPaint): void {
  const width = label.length * 6 * scale - scale;
  const left = Math.round(cx - width / 2);
  const top = Math.round(cy - (7 * scale) / 2);
  for (const shadow of [true, false]) {
    [...label].forEach((ch, n) => GLYPHS[ch].forEach((row, r) => [...row].forEach((bit, c) => {
      if (bit !== '1') return;
      ctx.fillStyle = shadow ? PAINT.black : paint(r);
      const offset = shadow ? Math.max(1, scale - 1) : 0;
      ctx.fillRect(left + (n * 6 + c) * scale + offset, top + r * scale + offset, scale, scale);
    })));
  }
}

/** Texto deitado no teto, com o topo para o nariz: lê da câmera de perseguição. */
function roofText(ctx: Ctx, label: string, cu: number, cv: number, along: number, across: number): void {
  const cells = label.length * 6 - 1;
  ctx.fillStyle = PAINT.black;
  [...label].forEach((ch, n) => GLYPHS[ch].forEach((row, r) => [...row].forEach((bit, c) => {
    if (bit !== '1') return;
    ctx.fillRect(Math.round(cu + (r - 3.5) * along), Math.round(cv + (cells / 2 - (n * 6 + c) - 1) * across), along, across);
  })));
}

function paintSide(ctx: Ctx, side: number, arches: readonly { z: number; r: number }[]): void {
  const pt = ([z, y]: Pt): Pt => [sideU(z, side), sideV(y, side)];
  const shape = (points: readonly Pt[], fill: string | CanvasGradient): void => poly(ctx, points.map(pt), fill);
  const top = sideV(Y_MAX, side);
  ctx.fillStyle = ramp(ctx, sideV(1.05, side), sideV(0.32, side), [PAINT.cobaltHi, PAINT.cobalt, PAINT.cobaltLo]);
  ctx.fillRect(0, top, ATLAS, STRIP_H);

  shape([[2.7, 0.46], [2.7, 0.41], [-2.7, 0.41], [-2.7, 0.62]], PAINT.white);
  shape([[2.7, 0.48], [2.7, 0.46], [-2.7, 0.62], [-2.7, 0.67]], PAINT.red);

  shape([[0.95, 0.97], [0.14, 1.31], [-0.98, 1.33], [-1.82, 1.01]], PAINT.black);
  shape([[0.84, 1.0], [0.16, 1.28], [-0.96, 1.30], [-1.68, 1.03]], ramp(ctx, sideV(1.3, side), sideV(1.0, side), ['#ffe39a', PAINT.orange, PAINT.magenta, PAINT.violet]));
  shape([[-0.30, 1.34], [-0.36, 1.34], [-0.42, 0.98], [-0.34, 0.98]], PAINT.black);

  for (const z of [0.86, -0.38, -1.12]) shape([[z, 0.96], [z - 0.02, 0.96], [z - 0.02, 0.4], [z, 0.4]], PAINT.cobaltLo);


  ctx.fillStyle = PAINT.black;
  ctx.fillRect(0, sideV(0.40, side), ATLAS, sideV(0.28, side) - sideV(0.40, side));
  const check = 3;
  for (let u = 0; u < ATLAS; u += check) {
    for (let row = 0; row < 2; row++) {
      if ((u / check + row) % 2) continue;
      ctx.fillStyle = PAINT.yellow;
      ctx.fillRect(u, sideV(0.40, side) + row * check, check, check);
    }
  }
  ctx.lineWidth = 2;
  ctx.strokeStyle = PAINT.black;
  for (const arch of arches) {
    ctx.beginPath();
    ctx.arc(sideU(arch.z, side), sideV(arch.r, side), (arch.r + 0.08) * (ATLAS / (2 * END)), 0, Math.PI * 2);
    ctx.stroke();
  }

  const heat = [PAINT.yellow, PAINT.yellow, '#ffb31a', '#ffb31a', PAINT.orange, PAINT.orange, PAINT.red];
  text(ctx, 'POLICE', sideU(0.05, side), sideV(0.71, side), 3, (row) => heat[row]);
}

function paintTop(ctx: Ctx): void {
  const shape = (points: readonly Pt[], fill: string | CanvasGradient): void => poly(ctx, points.map(([z, x]) => [topU(z), topV(x)]), fill);
  ctx.fillStyle = PAINT.cobalt;
  ctx.fillRect(0, TOP_Y, ATLAS, STRIP_H);
  ctx.fillStyle = ramp(ctx, topV(-HALF), topV(HALF), [PAINT.cobaltLo, PAINT.cobalt, PAINT.cobaltHi, PAINT.cobaltHi, PAINT.cobalt, PAINT.cobaltLo]);
  ctx.fillRect(0, TOP_Y, ATLAS, STRIP_H);

  for (const s of [1, -1]) {
    shape([[2.72, s * 0.15], [2.72, s * 0.42], [-2.72, s * 0.42], [-2.72, s * 0.15]], PAINT.white);
    shape([[2.72, s * 0.08], [2.72, s * 0.15], [-2.72, s * 0.15], [-2.72, s * 0.08]], PAINT.red);
    shape([[1.9, s * 0.56], [1.9, s * 0.72], [1.4, s * 0.72], [1.4, s * 0.56]], PAINT.black);
  }

  const glass = (z: number): CanvasGradient => {
    const g = ctx.createLinearGradient(topU(z), 0, topU(z - 0.9), 0);
    ['#ffe39a', PAINT.orange, PAINT.magenta, PAINT.violet].forEach((c, i) => g.addColorStop(i / 3, c));
    return g;
  };
  shape([[0.98, 0.96], [0.08, 0.78], [0.08, -0.78], [0.98, -0.96]], PAINT.black);
  shape([[0.92, 0.9], [0.13, 0.72], [0.13, -0.72], [0.92, -0.9]], glass(0.95));

  shape([[0.05, 0.8], [-0.95, 0.8], [-0.95, -0.8], [0.05, -0.8]], PAINT.white);
  roofText(ctx, '07', topU(-0.6), topV(0), 5, 4);

  shape([[-0.98, 0.8], [-1.82, 0.98], [-1.82, -0.98], [-0.98, -0.8]], PAINT.black);
  shape([[-1.02, 0.74], [-1.76, 0.9], [-1.76, -0.9], [-1.02, -0.74]], glass(-1.0));
  for (let z = -1.1; z > -1.76; z -= 0.13) shape([[z, 0.96], [z - 0.05, 0.96], [z - 0.05, -0.96], [z, -0.96]], PAINT.black);
}

function paintFront(ctx: Ctx): void {
  const box = (x0: number, x1: number, y0: number, y1: number, fill: string): void => poly(ctx, [[frontU(x0), faceV(y1)], [frontU(x1), faceV(y1)], [frontU(x1), faceV(y0)], [frontU(x0), faceV(y0)]], fill);
  box(-HALF, HALF, FACE_FLOOR, FACE_TOP, PAINT.cobalt);
  box(-HALF, HALF, FACE_FLOOR, 0.44, PAINT.black);
  box(-0.72, 0.72, 0.36, 0.53, PAINT.black);
  for (let x = -0.66; x < 0.7; x += 0.18) box(x, x + 0.06, 0.38, 0.51, PAINT.silver);
  box(-0.26, 0.26, 0.40, 0.49, PAINT.yellow);
  for (const s of [1, -1]) box(Math.min(s * 0.5, s * 1.02), Math.max(s * 0.5, s * 1.02), 0.54, 0.64, PAINT.black);
}

function paintRear(ctx: Ctx): void {
  const box = (x0: number, x1: number, y0: number, y1: number, fill: string): void => poly(ctx, [[rearU(x1), faceV(y1)], [rearU(x0), faceV(y1)], [rearU(x0), faceV(y0)], [rearU(x1), faceV(y0)]], fill);
  box(-HALF, HALF, FACE_FLOOR, FACE_TOP, PAINT.cobaltLo);
  box(-1.0, 1.0, 0.70, 0.92, PAINT.black);
  box(-HALF, HALF, FACE_FLOOR, 0.5, PAINT.black);
  for (const s of [1, -1]) {
    box(Math.min(s * 0.5, s * 0.82), Math.max(s * 0.5, s * 0.82), 0.33, 0.43, PAINT.silver);
    box(Math.min(s * 0.56, s * 0.76), Math.max(s * 0.56, s * 0.76), 0.35, 0.41, PAINT.black);
  }
  text(ctx, 'POLICE', rearU(0), faceV(0.6), 1, () => PAINT.yellow);
}

function paintWheel(ctx: Ctx): void {
  const cx = WHEEL_RECT.x + WHEEL_RECT.size / 2;
  const cy = WHEEL_RECT.y + WHEEL_RECT.size / 2;
  const r = WHEEL_RECT.size / 2;
  ctx.fillStyle = PAINT.black;
  ctx.fillRect(WHEEL_RECT.x, WHEEL_RECT.y, WHEEL_RECT.size, WHEEL_RECT.size);
  ctx.fillStyle = '#23262e';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAINT.yellow;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.72, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PAINT.black;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PAINT.yellow;
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64);
    ctx.stroke();
  }
  ctx.fillStyle = PAINT.white;
  ctx.fillRect(cx - 2, cy - 2, 4, 4);
}

function dither(ctx: Ctx): void {
  const image = ctx.getImageData(0, 0, ATLAS, ATLAS);
  const d = image.data;
  for (let y = 0; y < ATLAS; y++) {
    for (let x = 0; x < ATLAS; x++) {
      const i = (y * ATLAS + x) * 4;
      const bias = (BAYER[(y % 4) * 4 + (x % 4)] / 16 - 0.5) * DITHER_STEP;
      for (let c = 0; c < 3; c++) d[i + c] = THREE.MathUtils.clamp(Math.round((d[i + c] + bias) / DITHER_STEP) * DITHER_STEP, 0, 255);
    }
  }
  ctx.putImageData(image, 0, 0);
}

function paintPalette(ctx: Ctx): void {
  NAMES.forEach((name, i) => {
    const [u, v] = paletteUv(name);
    ctx.fillStyle = PAINT[name];
    ctx.fillRect(u - SWATCH / 2, v - SWATCH / 2, SWATCH, SWATCH);
  });
}

export function paintAtlas(arches: readonly { z: number; r: number }[]): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  paintSide(ctx, 1, arches);
  paintSide(ctx, -1, arches);
  paintTop(ctx);
  paintFront(ctx);
  paintRear(ctx);
  paintWheel(ctx);
  dither(ctx);
  paintPalette(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 2;
  return tex;
}

export function paintReflection(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = ramp(ctx, 0, 64, ['#c8d4f0', '#ffffff', '#ffffff', '#ffe6c8', '#b4b8c8', '#e4e7ef', '#a8adc0']);
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}
