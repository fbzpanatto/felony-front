import * as THREE from 'three';
import { SEMI_LIVERIES } from '../../models/vehicle-liveries';
import { SERVICES_LOGOS } from '../vehicles/liveries/semi-logos/services';
import { TRUCK_BRAND_LOGOS } from '../vehicles/liveries/semi-logos/truck-brands';
import { FAMILY, poly } from '../vehicles/liveries/semi-logos/draw';
import { makeCanvas, toTex } from './canvas-texture';

export const VAULT_BANK_SIGNS = 'vaultBankSigns';
export const BANK_SIGN_ASPECT = 5;

const BANKS = [
  ...['bradescoisa', 'caixao', 'nudebank'].map(id => {
    const livery = SEMI_LIVERIES.find(brand => brand.id === id)!;
    return { name: livery.name, bg: livery.bg, fg: livery.fg, font: livery.font, logo: SERVICES_LOGOS[id] ?? TRUCK_BRAND_LOGOS[id], livery };
  }),
  { name: 'BANCO DO BRAZUCA', bg: '#ffdf22', fg: '#183986', font: 'sans' as const },
];
const TILE_H = 128;
const TILE_W = TILE_H * BANK_SIGN_ASPECT;
export const VAULT_BANK_COLORS = Object.fromEntries(BANKS.map(({ bg }, index) => [`vaultBankFascia${index}`, parseInt(bg.slice(1), 16)]));

export function vaultBankSignUv(geo: THREE.PlaneGeometry, brand: number): THREE.BufferGeometry {
  const uv = geo.getAttribute('uv');
  const height = TILE_H * BANKS.length;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (2 + uv.getX(i) * (TILE_W - 4)) / TILE_W,
      1 - (brand * TILE_H + 2 + (1 - uv.getY(i)) * (TILE_H - 4)) / height);
  }
  return geo;
}

export function vaultBankSignMaterial(): THREE.MeshBasicMaterial {
  const canvas = makeCanvas(TILE_W, TILE_H * BANKS.length);
  const ctx = canvas.getContext('2d')!;
  BANKS.forEach((bank, index) => {
    const y = index * TILE_H;
    ctx.fillStyle = bank.bg;
    ctx.fillRect(0, y, TILE_W, TILE_H);
    const mid = y + TILE_H / 2;
    if ('livery' in bank && bank.logo) {
      bank.logo(ctx, bank.livery, 76, mid, 43);
    } else {
      poly(ctx, [39, mid - 19, 70, mid - 40, 106, mid - 18, 106, mid + 1, 70, mid - 22, 39, mid - 1], bank.fg);
      poly(ctx, [39, mid + 8, 73, mid + 31, 106, mid + 8, 106, mid + 27, 73, mid + 49, 39, mid + 26], bank.fg);
    }
    ctx.fillStyle = bank.fg;
    ctx.font = `900 ${bank.name.length > 15 ? 43 : 54}px ${FAMILY[bank.font ?? 'sans']}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(bank.name, 144, mid + 2, TILE_W - 166);
  });
  return new THREE.MeshBasicMaterial({ map: toTex(canvas), toneMapped: false });
}
