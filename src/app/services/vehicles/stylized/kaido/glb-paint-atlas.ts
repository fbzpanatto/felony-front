import * as THREE from 'three';

const linear = Float32Array.from({ length: 256 }, (_, i) => {
  const value = i / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
});

const retained = Uint8Array.from({ length: 256 * 256 }, (_, i) => {
  const value = linear[i & 255] * (1 - (i >> 8) / 255);
  const srgb = value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
  return Math.round(srgb * 255);
});

export function packPaintAtlas(base: Uint8ClampedArray, weights: Uint8ClampedArray): Uint8Array {
  const pixels = new Uint8Array(base.length);
  for (let i = 0; i < pixels.length; i += 4) {
    const mask = weights[i];
    const row = mask << 8;
    const r = base[i], g = base[i + 1], b = base[i + 2];
    pixels[i] = retained[row | r];
    pixels[i + 1] = retained[row | g];
    pixels[i + 2] = retained[row | b];
    pixels[i + 3] = Math.round((linear[r] + linear[g] + linear[b]) * mask / 3);
  }
  return pixels;
}

export function factoryTint(pixels: Uint8ClampedArray, weights: Uint8ClampedArray): THREE.Color | null {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < pixels.length; i += 4 * 61) {
    if (weights[i] < 245) continue;
    r += linear[pixels[i]];
    g += linear[pixels[i + 1]];
    b += linear[pixels[i + 2]];
  }
  const sum = r + g + b;
  return sum > 0 ? new THREE.Color(r / sum, g / sum, b / sum) : null;
}

export const factoryTints = new WeakMap<THREE.Texture, THREE.Color>();
const atlases = new WeakMap<THREE.Texture, THREE.DataTexture>();

export function decodeLivery(source: THREE.Texture): THREE.Texture {
  const image = source.image as HTMLImageElement;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return source;
  try {
    ctx.drawImage(image, 0, 0);
    const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
    const map = new THREE.DataTexture(new Uint8Array(pixels.buffer), image.width, image.height);
    map.magFilter = source.magFilter;
    map.minFilter = source.minFilter;
    map.generateMipmaps = source.generateMipmaps;
    map.needsUpdate = true;
    return map;
  } catch {
    return source;
  }
}

// Graphic liveries need independent shading. Zero preserves trim, other values carry linear paint brightness.
function packShadedAtlas(base: Uint8ClampedArray, mask: Uint8ClampedArray): Uint8Array {
  const pixels = new Uint8Array(base.buffer);
  for (let i = 0; i < pixels.length; i += 4) {
    if (mask[i]) pixels[i] = pixels[i + 1] = pixels[i + 2] = 0;
    pixels[i + 3] = mask[i];
  }
  return pixels;
}

export function paintAtlas(map: THREE.Texture, mask: THREE.Texture, shaded = false, baked?: ImageData): THREE.DataTexture {
  const cached = atlases.get(map);
  if (cached) return cached;
  const base = map.image as CanvasImageSource & { width: number; height: number };
  const weight = mask.image as CanvasImageSource & { width: number; height: number };
  const width = Math.min(base.width, 2048);
  const height = Math.min(base.height, 2048);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const reuse = baked?.width === width && baked.height === height;
  if (!reuse) ctx.drawImage(base, 0, 0, width, height);
  const pixels = reuse ? baked.data : ctx.getImageData(0, 0, width, height).data;
  if (mask instanceof THREE.DataTexture) {
    const { data, width: w, height: h } = mask.image;
    if (!data) throw new Error('GLB paint mask has no pixels');
    const atlas = new ImageData(w, h);
    for (let i = 0; i < data.length; i++) {
      atlas.data[i * 4] = data[i];
      atlas.data[i * 4 + 3] = 255;
    }
    const source = document.createElement('canvas');
    source.width = w;
    source.height = h;
    source.getContext('2d')!.putImageData(atlas, 0, 0);
    ctx.drawImage(source, 0, 0, width, height);
  } else {
    ctx.drawImage(weight, 0, 0, width, height);
  }
  // Pack the retained colour and paint luminance before filtering so a lens cannot pick up the old paint.
  const weights = ctx.getImageData(0, 0, width, height).data;
  const tex = new THREE.DataTexture(shaded ? packShadedAtlas(pixels, weights) : packPaintAtlas(pixels, weights), width, height);
  const tint = shaded ? null : factoryTint(pixels, weights);
  if (tint) factoryTints.set(tex, tint);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = map.wrapS;
  tex.wrapT = map.wrapT;
  tex.flipY = map.flipY;
  tex.anisotropy = map.anisotropy;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  atlases.set(map, tex);
  return tex;
}
