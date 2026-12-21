import { pixelAsphaltSurface, pixelFoliageSurface } from './pixel-surface';
import { cityLandCover } from './land-cover';
import * as THREE from 'three';
import { makeCanvas } from './canvas-texture';
import { CONFIG } from '../../models/constants';

/**
 * Porto Norte pilot art direction (distrito-cosworth-porto-norte.html): canvas painters and
 * materials ported from the pilot's `@cosworth/city` module. Built once, shared by every pilot chunk.
 */

type Painter = (c: CanvasRenderingContext2D, w: number, h: number) => void;

let seed = 71129;
function random(): number {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const range = (a: number, b: number): number => a + (b - a) * random();
const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)];

function canvas(w: number, h: number, paint?: Painter): HTMLCanvasElement {
  const cv = makeCanvas(w, h);
  paint?.(cv.getContext('2d')!, w, h);
  return cv;
}

function texture(w: number, h: number, paint?: Painter, repeat = true, srgb = true): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas(w, h, paint));
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function grit(c: CanvasRenderingContext2D, w: number, h: number, count: number, alpha: number): void {
  for (let i = 0; i < count; i++) {
    c.fillStyle = random() < 0.53 ? `rgba(232,222,194,${range(0, alpha)})` : `rgba(21,25,23,${range(0, alpha)})`;
    c.fillRect(range(0, w), range(0, h), range(1, 4), range(1, 3));
  }
}

const groundPaint = (base: string): Painter => (c, w, h) => {
  c.fillStyle = base;
  c.fillRect(0, 0, w, h);
  grit(c, w, h, 7900, 0.15);
};

const ASPHALT = '#454950';
const asphaltPaint: Painter = (c, w, h) => {
  c.fillStyle = ASPHALT;
  c.fillRect(0, 0, w, h);
  for (let i = 0; i < 310; i++) {
    const x = range(-40, w + 40), y = range(-40, h + 40), r = range(8, 82);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 2 ? '#929aa005' : '#202a3208');
    g.addColorStop(1, '#74675700');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  grit(c, w, h, 27000, 0.04);
  for (let i = 0; i < 23; i++) {
    let x = range(4, w - 55), y = range(4, h - 55);
    const size = range(13, 76), angle = range(0, 7);
    c.beginPath();
    c.moveTo(x, y);
    for (let j = 0; j < 5; j++) {
      x += Math.cos(angle + j * 0.22) * size / 5 + range(-4, 4);
      y += Math.sin(angle + j * 0.22) * size / 5 + range(-4, 4);
      c.lineTo(x, y);
    }
    c.strokeStyle = i % 3 ? '#211d1b58' : '#c1aea13a';
    c.lineWidth = i % 4 === 0 ? 2.1 : 1.2;
    c.stroke();
  }
  for (let i = 0; i < 11; i++) {
    const x = range(0, w - 70), y = range(0, h - 55), ww = range(23, 68), hh = range(8, 48);
    c.fillStyle = '#1c293119';
    c.fillRect(x, y, ww, hh);
    c.strokeStyle = '#262d3444';
    c.lineWidth = 1.4;
    c.strokeRect(x, y, ww, hh);
  }
};

const pavingPaint: Painter = (c, w, h) => {
  c.fillStyle = '#ab9d86';
  c.fillRect(0, 0, w, h);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) {
    const y = j * 64, x = i * 64 - (j % 2) * 32;
    c.fillStyle = pick(['#c4b296', '#bfae98', '#c9b59a', '#b9a890', '#b5a28a', '#cdb99c']);
    c.fillRect(x + 1, y + 1, 62, 62);
    c.fillStyle = '#f5e4c141';
    c.fillRect(x + 1, y + 1, 61, 1);
    if (random() < 0.14) {
      c.strokeStyle = '#4e443757';
      c.beginPath();
      c.moveTo(x + 9, y + 2); c.lineTo(x + 17, y + 24); c.lineTo(x + 30, y + 30); c.lineTo(x + 32, y + 61);
      c.stroke();
    }
  }
  grit(c, w, h, 29000, 0.16);
};

const gravelPaint: Painter = (c, w, h) => {
  c.fillStyle = '#77726b';
  c.fillRect(0, 0, w, h);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    c.fillStyle = pick(['#827c70', '#736e66', '#78736e', '#817971', '#716f6e']);
    c.fillRect(i * 128 + 2, j * 128 + 2, 125, 125);
  }
  grit(c, w, h, 26000, 0.13);
  c.fillStyle = '#494b475f';
  for (let i = 0; i < h; i += 64) { c.fillRect(0, i, w, 2); for (let j = (i % 128 ? 48 : 0); j < w; j += 160) c.fillRect(j, i, 2, 64); }
  c.fillStyle = '#c3c2b320';
  for (let i = 0; i < h; i += 64) c.fillRect(0, i + 2, w, 2);
  c.fillStyle = '#544e455e';
  for (let i = 0; i < 120; i++) c.fillRect(range(0, w), range(0, h), range(4, 34), range(2, 7));
};

const foliagePaint: Painter = (c) => {
  const clusters: [number, number, number][] = [];
  for (let i = 0; i < 140; i++) {
    const a = i * 2.39996, r = Math.sqrt((i + 0.3) / 140) * 71;
    clusters.push([96 + Math.cos(a) * r + range(-7, 7), 96 + Math.sin(a) * r + range(-7, 7), range(5, 12)]);
  }
  clusters.sort((a, b) => b[1] - a[1]);
  for (const [x, y, r] of clusters) {
    const value = Math.round(154 + (125 - y) * 0.61 + range(-17, 24));
    for (let k = 0; k < 29; k++) {
      const a = range(0, 6.283), rad = Math.sqrt(random()) * r;
      const n = Math.round(Math.max(51, Math.min(246, value + range(-30, 58))));
      c.fillStyle = `rgb(${n},${n},${Math.round(n * 0.92)})`;
      c.beginPath();
      c.ellipse(x + Math.cos(a) * rad, y + Math.sin(a) * rad, range(1.6, 4), range(1.1, 2.7), a, 0, Math.PI * 2);
      c.fill();
    }
  }
};

/** Tire polish along the game's wide lanes: two darker tracks per lane, fading along the street. */
const wearPaint: Painter = (c, w, h) => {
  asphaltPaint(c, w, h);
  const across = CONFIG.ROAD_W + 0.2;
  const tracks: number[] = [];
  for (const lane of [CONFIG.LANE_INNER, CONFIG.LANE_OUTER]) for (const side of [-1, 1]) for (const wheel of [-0.9, 0.9]) tracks.push(side * lane + wheel);
  for (const t of tracks) {
    const x = (t / across + 0.5) * w;
    const g = c.createLinearGradient(x - 9, 0, x + 9, 0);
    g.addColorStop(0, '#171e2600'); g.addColorStop(0.5, '#18212a49'); g.addColorStop(1, '#171e2600');
    c.fillStyle = g;
    for (let y = 0; y < h; y += 4) {
      c.globalAlpha = 0.12 + 0.35 * (0.5 + 0.5 * Math.cos(y / h * Math.PI * 2 + x * 1.3));
      c.fillRect(x - 9, y, 18, 4);
    }
    c.globalAlpha = 1;
  }
};

/** Pilot road paint: white with grit and chipped long edges. */
const markPaint: Painter = (c, w, h) => {
  c.fillStyle = '#f5f4ef'; c.fillRect(0, 0, w, h);
  grit(c, w, h, 2600, 0.32);
  for (let i = 0; i < 190; i++) { c.fillStyle = '#827e72'; c.fillRect(range(0, w), pick([range(0, 5), range(h - 5, h)]), range(1, 5), range(1, 3)); }
};

const curbPaint: Painter = (c, w, h) => {
  c.fillStyle = '#f5f4ef'; c.fillRect(0, 0, w, h);
  grit(c, w, h, 2600, 0.32);
  for (let i = 0; i < 190; i++) { c.fillStyle = '#827e72'; c.fillRect(range(0, w), pick([range(0, 5), range(h - 5, h)]), range(1, 5), range(1, 3)); }
  for (let x = 0; x < w; x += 48) { c.fillStyle = '#6e685c66'; c.fillRect(x, 0, 1, h); }
};

const tactilePaint: Painter = (c, w, h) => {
  c.fillStyle = '#bf9757'; c.fillRect(0, 0, w, h);
  grit(c, w, h, 280, 0.15);
  for (let x = 5; x < w; x += 9) for (let y = 5; y < h; y += 9) {
    c.fillStyle = '#927147'; c.fillRect(x, y, 3, 3);
    c.fillStyle = '#e2bf7a'; c.fillRect(x, y, 2, 1);
  }
};

const contactPaint: Painter = (c) => {
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, '#25252560'); g.addColorStop(0.55, '#30291f22'); g.addColorStop(1, '#30291f00');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
};

/** White paint with worn gaps: the alpha mask the road painter clips markings with. */
const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.83, ...extra });

/** Pilot road paint: white bars, worn lane dashes, ochre centre line. */
export const PILOT_PAINT: readonly (readonly [string, number])[] = [
  ['pilotPaintWhite', 0xdddaca], ['pilotPaintLane', 0xc5c4bf], ['pilotPaintYellow', 0xbda155],
];

// Sample texel centers so each edge fades across the full half-width.
export const STRIPE_SPAN = 2.8;

function stripeTexture(tone: number): THREE.CanvasTexture {
  const map = texture(3, 1, c => {
    c.fillStyle = ASPHALT;
    c.fillRect(0, 0, 3, 1);
    c.fillStyle = '#' + new THREE.Color(tone).multiplyScalar(1.4 / STRIPE_SPAN).getHexString();
    c.fillRect(1, 0, 1, 1);
  }, false);
  map.offset.x = 1 / 6;
  map.repeat.x = 2 / 3;
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  map.anisotropy = 1;
  return map;
}

export const PILOT_LEAF_TONES: readonly number[] = [0x7fa23a, 0xa9bb3f, 0x5f9433, 0x3f7a35, 0xec92b4, 0xc874ac, 0xf0a8c2];

/** Materials keyed like the city batches; `cast` is whether the batch throws a sun shadow. */
export const PILOT_KEYS: Readonly<Record<string, boolean>> = {
  pilotPave: false, pilotGrass: false, pilotCurb: false, pilotRoof: false, pilotTactile: false,
  pilotContact: false,
  pilotLeaf0: true, pilotLeaf1: true, pilotLeaf2: true, pilotLeaf3: true, pilotLeaf4: true, pilotLeaf5: true, pilotLeaf6: true, pilotBark: true,
  pilotAsphaltTile: false, pilotWear: false, pilotPaintWhite: false, pilotPaintLane: false, pilotPaintYellow: false,
};

/** Metres covered by one texture repeat, for boxes and quads that carry no UV scale of their own. */
export const PILOT_TILE_M: Readonly<Record<string, number>> = {
  pilotPave: 6, pilotGrass: 10, pilotRoof: 5, pilotAsphaltTile: 20,
};

let built = false;

export function registerPilotMaterials(mat: Record<string, THREE.Material>): void {
  if (built) return;
  built = true;
  const saved = seed;
  seed = 71129;
  mat['pilotPave'] = std(0xffffff, { map: texture(512, 512, pavingPaint) });
  mat['pilotGrass'] = std(0xffffff, { map: texture(192, 192, groundPaint('#5f8a3c')), roughness: 0.95 });
  cityLandCover(mat['pilotGrass'], mat['water']);
  mat['pilotRoof'] = std(0xffffff, { map: texture(512, 512, gravelPaint) });
  mat['pilotCurb'] = std(0xd3c4ad, { map: texture(192, 96, curbPaint), roughness: 0.92 });
  mat['pilotTactile'] = std(0xffffff, { map: texture(128, 48, tactilePaint, false) });
  mat['pilotContact'] = new THREE.MeshBasicMaterial({ map: texture(64, 64, contactPaint, false), transparent: true, depthWrite: false });
  const foliage = texture(192, 192, foliagePaint, false);
  foliage.anisotropy = 1;
  PILOT_LEAF_TONES.forEach((tone, i) => {
    mat['pilotLeaf' + i] = std(tone, { map: foliage, alphaTest: 0.35, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
    mat['pilotLeaf' + i].onBeforeCompile = shader => pixelFoliageSurface(shader);
  });
  mat['pilotBark'] = std(0x6a5442, { flatShading: true });
  mat['pilotAsphaltTile'] = std(0xffffff, { map: texture(512, 512, asphaltPaint), roughness: 0.99 });
  mat['pilotAsphaltTile'].onBeforeCompile = shader => pixelAsphaltSurface(shader);
  mat['pilotWear'] = std(0xffffff, { map: texture(256, 512, wearPaint), roughness: 0.89 });
  const paint = texture(192, 96, markPaint, false);
  for (const [key, tone] of PILOT_PAINT) {
    mat[key] = key === 'pilotPaintWhite' ? std(tone, { map: paint, roughness: 0.92 })
      : std(0xffffff, { map: stripeTexture(tone), roughness: 0.92 });
  }
  seed = saved;
}

/** Pilot asphalt ground for every chunk: one repeating texture, 20 m per repeat over the 80 m chunk plane. */
export function pilotAsphaltKey(mat: Record<string, THREE.Material>): string {
  if (mat['pilotAsphalt']) return 'pilotAsphalt';
  const tex = texture(512, 512);
  tex.repeat.set(4, 4);
  tex.anisotropy = 8;
  mat['pilotAsphalt'] = std(0xffffff, { map: tex, roughness: 0.99 });
  // SP-070 sites carry a ground plane at world zero, far outside the road view.
  let painted = false;
  mat['pilotAsphalt'].onBeforeCompile = shader => {
    if (!painted) {
      const saved = seed;
      seed = 4211;
      try {
        asphaltPaint(tex.image.getContext('2d')!, 512, 512);
        tex.needsUpdate = true;
        painted = true;
      } finally {
        seed = saved;
      }
    }
    pixelAsphaltSurface(shader);
  };
  return 'pilotAsphalt';
}
