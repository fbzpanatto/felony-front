import * as THREE from 'three';

const SIZE = 256;
export const TIRE_COLOR = 0x30302f;

function tread(x: number, y: number): number {
  const channel = Math.min(Math.abs(y - 17), Math.abs(y - 50));
  if (channel < 3) return 12;
  if (channel < 4) return 244;

  const offset = y < 17 ? 0 : y < 50 ? 8 : 16;
  const cut = (x + offset + y * 0.32) % 32;
  if (y > 6 && cut < (y > 50 ? 6 : 4)) return 18;
  if (y > 6 && cut < (y > 50 ? 7 : 5)) return 245;
  return 180;
}

function sidewall(y: number): number {
  const ring = Math.min(Math.abs(y - 91), Math.abs(y - 97), Math.abs(y - 121));
  if (ring < 1) return 35;
  if (ring < 2) return 235;
  return y > 124 ? 76 : 146;
}

function tireTexture(): THREE.DataTexture {
  const pixels = new Uint8Array(SIZE * SIZE * 4);
  let seed = 31;
  for (let row = 0; row < SIZE; row++) {
    const y = Math.abs(row + 0.5 - SIZE / 2);
    for (let x = 0; x < SIZE; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const value = (y < 84 ? tread(x, y) : sidewall(y)) + (seed >>> 28) - 8;
      const i = (row * SIZE + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = value;
      pixels[i + 3] = 255;
    }
  }
  pixels.fill(255, 0, 4);
  const map = new THREE.DataTexture(pixels, SIZE, SIZE);
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.x = 4;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export const TIRE_TEXTURE = tireTexture();

export function mapNeutralMetal(geometry: THREE.BufferGeometry): void {
  // Constant UVs sample the white texel without tinting metal in the tire group.
  const uv = geometry.getAttribute('uv');
  const u = 0.5 / (SIZE * TIRE_TEXTURE.repeat.x);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, 0.5 / SIZE);
}

export function mapTireProfile(geometry: THREE.LatheGeometry, rows: readonly number[]): THREE.LatheGeometry {
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setY(i, Math.max(1.5, rows[i % rows.length]) / SIZE);
  return geometry;
}
