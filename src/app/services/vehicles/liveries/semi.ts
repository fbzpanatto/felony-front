import * as THREE from 'three';
import { SEMI_LIVERIES, SemiLivery, TRUCK_BRANDS } from '../../../models/vehicle-liveries';
import { FAMILY, SEMI_LOGOS } from './semi-logos';

/** Carreta: faixa ~5,7:1. Baú do caminhão pequeno: ~3,35:1. */
type Layout = { w: number; h: number };
const SEMI_LAYOUT: Layout = { w: 768, h: 135 };
const TRUCK_LAYOUT: Layout = { w: 512, h: 153 };
const HEADER_HEIGHT = 0.6;

function fitFont(ctx: CanvasRenderingContext2D, text: string, style: string, family: string, size: number, maxW: number): void {
  ctx.font = `${style} ${size}px ${family}`;
  const w = ctx.measureText(text).width;
  if (w > maxW) ctx.font = `${style} ${Math.floor((size * maxW) / w)}px ${family}`;
}

function readableInk(brand: SemiLivery): string {
  const luminance = (value: string) => {
    const { r, g, b } = new THREE.Color(value);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const bg = luminance(brand.bg);
  const fg = luminance(brand.fg);
  const contrast = (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05);
  if (contrast >= 4.5) return brand.fg;
  return bg > 0.179 ? '#080808' : '#ffffff';
}

function drawSlogan(ctx: CanvasRenderingContext2D, text: string, w: number, h: number): void {
  const maxW = w - 48;
  const center = h * (HEADER_HEIGHT + 1) / 2;
  const oneLineSize = Math.round(h * 0.31);
  const twoLineSize = Math.round(h * 0.18);
  const family = 'Arial, sans-serif';
  fitFont(ctx, text, '900', family, oneLineSize, maxW);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const words = text.split(' ');
  const singleLineFont = ctx.font;
  ctx.font = `900 ${twoLineSize}px ${family}`;
  let pair: [string, string] | undefined;
  let width = maxW;
  if (ctx.measureText(text).width > maxW) {
    for (let i = 1; i < words.length; i++) {
      const left = words.slice(0, i).join(' ');
      const right = words.slice(i).join(' ');
      const widest = Math.max(ctx.measureText(left).width, ctx.measureText(right).width);
      if (widest >= width) continue;
      width = widest;
      pair = [left, right];
    }
  }
  if (pair) {
    ctx.fillText(pair[0], w / 2, center - twoLineSize * 0.48);
    ctx.fillText(pair[1], w / 2, center + twoLineSize * 0.57);
    return;
  }
  ctx.font = singleLineFont;
  ctx.fillText(text, w / 2, center + h * 0.01);
}

export function drawSemiLivery(l: SemiLivery, k: Layout = SEMI_LAYOUT): HTMLCanvasElement {
  const W = k.w;
  const H = k.h;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = l.bg;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = l.accent;
  ctx.fillRect(0, 0, W, 4);
  ctx.fillRect(0, H - 4, W, 4);
  const header = Math.floor(H * HEADER_HEIGHT);
  ctx.fillRect(0, header, W, 2);

  const textX = H * 0.71;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = readableInk(l);
  fitFont(ctx, l.name, l.italic ? 'italic 900' : '900', FAMILY[l.font ?? 'sans'], H * 0.34, W - textX - 18);
  const start = (W - textX - ctx.measureText(l.name).width) / 2;
  ctx.save();
  SEMI_LOGOS[l.id]?.(ctx, l, start + H * 0.36, header * 0.52, H * 0.24);
  ctx.restore();
  ctx.fillText(l.name, start + textX, header * 0.52);
  drawSlogan(ctx, l.slogan, W, H);
  return canvas;
}

const cache = new Map<string, THREE.MeshStandardMaterial>();

function wrap(id: number, n: number): number {
  return ((id % n) + n) % n;
}

/** Material da marca `id`, criado só no primeiro uso: 100+ canvases de uma vez custariam centenas de MB. */
export function semiLiveryMaterial(id: number): THREE.MeshStandardMaterial {
  return brandMaterial(wrap(id, SEMI_LIVERIES.length), SEMI_LAYOUT, 's');
}

/** O `liveryId` do caminhão pequeno indexa `TRUCK_BRANDS` (só marcas que cabem no baú). */
export function truckLiveryMaterial(id: number): THREE.MeshStandardMaterial {
  return brandMaterial(TRUCK_BRANDS[wrap(id, TRUCK_BRANDS.length)], TRUCK_LAYOUT, 't');
}

function brandMaterial(index: number, layout: Layout, prefix: string): THREE.MeshStandardMaterial {
  const key = `${prefix}${index}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const brand = SEMI_LIVERIES[index];
  const canvas = drawSemiLivery(brand, layout);
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1 });
  cache.set(key, mat);
  return mat;
}

export function disposeSemiLiveryMaterials(): void {
  for (const mat of cache.values()) {
    mat.map?.dispose();
    mat.dispose();
  }
  cache.clear();
}

const CAB_W = 768;
const CAB_H = 116;

/** Faixa das portas: logo no centro e faixas simétricas (o logo lê certo dos dois lados). */
export function drawCabStripe(l: SemiLivery): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CAB_W;
  canvas.height = CAB_H;
  const ctx = canvas.getContext('2d')!;
  const cx = CAB_W / 2;
  const gap = CAB_H * 0.62;
  for (const dir of [-1, 1]) {
    const a = cx + dir * gap;
    const b = cx + dir * (CAB_W / 2 - 6);
    ctx.fillStyle = l.accent;
    ctx.beginPath();
    ctx.moveTo(a, CAB_H * 0.16);
    ctx.lineTo(b, CAB_H * 0.16);
    ctx.lineTo(b - dir * CAB_H * 0.25, CAB_H * 0.56);
    ctx.lineTo(a + dir * CAB_H * 0.25, CAB_H * 0.56);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = l.fg;
    ctx.beginPath();
    ctx.moveTo(a + dir * CAB_H * 0.32, CAB_H * 0.67);
    ctx.lineTo(b - dir * CAB_H * 0.32, CAB_H * 0.67);
    ctx.lineTo(b - dir * CAB_H * 0.4, CAB_H * 0.8);
    ctx.lineTo(a + dir * CAB_H * 0.4, CAB_H * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = l.bg;
  ctx.beginPath();
  ctx.arc(cx, CAB_H / 2, CAB_H * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = l.accent;
  ctx.lineWidth = 4;
  ctx.stroke();
  SEMI_LOGOS[l.id]?.(ctx, l, cx, CAB_H / 2, CAB_H * 0.38);
  return canvas;
}

/** Faixa da cabine da marca `index` em `SEMI_LIVERIES`; transparente fora do desenho. */
export function cabStripeMaterial(index: number): THREE.MeshStandardMaterial {
  const key = `c${wrap(index, SEMI_LIVERIES.length)}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const tex = new THREE.CanvasTexture(drawCabStripe(SEMI_LIVERIES[wrap(index, SEMI_LIVERIES.length)]));
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1, alphaTest: 0.5 });
  cache.set(key, mat);
  return mat;
}

export function truckBrandIndex(id: number): number {
  return TRUCK_BRANDS[wrap(id, TRUCK_BRANDS.length)];
}
