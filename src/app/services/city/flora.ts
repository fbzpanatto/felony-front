import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { hash2 } from '../../models/utils';
import { ensureIndexed } from '../graphics/corner-awning-geometry';

export type TreeShape = 'broad' | 'round' | 'column' | 'pine' | 'palm' | 'weeping';

export interface TreeKind {
  readonly shape: TreeShape;
  readonly leaves: readonly string[];
  readonly bark: string;
}

const CROWN_LOOKS = 3;
const SHRUB_LOOKS = 3;

export const OAK: TreeKind = { shape: 'broad', leaves: ['treeGreen', 'treeDeep', 'treeSage'], bark: 'treeBark' };
export const FICUS: TreeKind = { shape: 'round', leaves: ['treeDeep', 'treeGreen'], bark: 'treeBark' };
export const CHERRY: TreeKind = { shape: 'broad', leaves: ['treePink', 'treeBlush'], bark: 'treeBarkDark' };
export const MAPLE: TreeKind = { shape: 'round', leaves: ['treeAmber', 'treeRust', 'treeGreen'], bark: 'treeBark' };
export const IPE: TreeKind = { shape: 'broad', leaves: ['treeYellow', 'treeGreen', 'treeDeep'], bark: 'treeBarkDark' };
export const JACARANDA: TreeKind = { shape: 'round', leaves: ['treeViolet', 'treeGreen'], bark: 'treeBarkDark' };
export const PINE: TreeKind = { shape: 'pine', leaves: ['treePine', 'treeDeep'], bark: 'treeBarkDark' };
export const CYPRESS: TreeKind = { shape: 'column', leaves: ['treePine', 'treeDeep'], bark: 'treeBarkDark' };
export const POPLAR: TreeKind = { shape: 'column', leaves: ['treeGreen', 'treeSage'], bark: 'treeBark' };
export const PALM: TreeKind = { shape: 'palm', leaves: ['treePalm', 'treeGreen'], bark: 'treeBarkPale' };
export const WILLOW: TreeKind = { shape: 'weeping', leaves: ['treeSage', 'treeGreen'], bark: 'treeBark' };

interface ShapeFit {
  readonly width: number;
  readonly height: number;
  readonly trunk: number;
}

const SHAPE_FIT: Readonly<Record<TreeShape, ShapeFit>> = {
  broad: { width: 1.35, height: 1.25, trunk: 1 },
  round: { width: 1.22, height: 1.18, trunk: 1 },
  column: { width: 0.62, height: 2.1, trunk: 0.5 },
  pine: { width: 0.95, height: 1.9, trunk: 0.55 },
  palm: { width: 1.15, height: 0.8, trunk: 1.7 },
  weeping: { width: 1.3, height: 1.15, trunk: 0.95 },
};

export function shapeFit(shape: TreeShape): ShapeFit {
  return SHAPE_FIT[shape];
}

const geoCache = new Map<string, THREE.BufferGeometry>();

function cached(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = ensureIndexed(build());
    geoCache.set(key, g);
  }
  return g;
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const indexed = parts.some((g) => g.index);
  const out = mergeGeometries(indexed ? parts.map(ensureIndexed) : parts);
  if (!out) throw new Error('flora geometry merge failed');
  return out;
}

/** Shared vertices give each leaf ball smooth shading; the old non-indexed balls read as faceted gems. */
function smoothBall(detail: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  return mergeVertices(g);
}

function withUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes['position'].count * 2), 2));
  return g;
}

function lobe(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, seed: number, detail: number = 1): THREE.BufferGeometry {
  const g = smoothBall(detail);
  const p = g.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 0.5 * Math.sin(x * 6.1 + y * 3.7 + z * 2.9 + seed) + 0.5 * Math.sin(x * 2.3 - z * 5.7 + y * 4.3 - seed * 1.7);
    const d = 1 + 0.1 * n;
    p.setXYZ(i, cx + x * rx * d, cy + y * ry * d * (y < 0 ? 0.7 : 1), cz + z * rz * d);
  }
  g.computeVertexNormals();
  return withUv(g);
}

/** Leaf balls spread over an ellipsoid shell: many small clusters make the cauliflower silhouette. */
function cluster(look: number, rx: number, ry: number, cy: number, count: number, size: number): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [lobe(0, cy, 0, rx * 0.82, ry * 0.8, rx * 0.82, look * 2.3)];
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const y = 1 - t * 1.55;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * golden + look * 1.7;
    const k = 0.85 + 0.3 * hash2(i + 13, look * 7);
    const r = size * (0.8 + 0.4 * hash2(i, look + 3)) * (y < -0.2 ? 0.85 : 1);
    parts.push(lobe(Math.cos(a) * ring * rx * k, cy + y * ry * k, Math.sin(a) * ring * rx * k, r, r * 0.9, r, look * 3.1 + i));
  }
  return parts;
}

function fluffy(g: THREE.BufferGeometry, cy: number, squash: number): THREE.BufferGeometry {
  const p = g.attributes['position'];
  const n = g.attributes['normal'];
  const v = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    d.set(p.getX(i), (p.getY(i) - cy) * squash, p.getZ(i)).normalize();
    v.set(n.getX(i), n.getY(i), n.getZ(i)).lerp(d, 0.4).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function broadCrown(look: number): THREE.BufferGeometry {
  return fluffy(merged(cluster(look, 0.33, 0.27, 0.02, 11, 0.16)), 0.02, 1.15);
}

function roundCrown(look: number): THREE.BufferGeometry {
  return fluffy(merged(cluster(look + 5, 0.3, 0.3, 0, 10, 0.17)), 0, 1);
}

function columnCrown(look: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tiers: readonly (readonly [number, number])[] = [[-0.24, 0.4], [-0.04, 0.38], [0.15, 0.31], [0.31, 0.2]];
  tiers.forEach(([y, r], i) => {
    const a = hash2(i, look + 11) * Math.PI * 2;
    parts.push(lobe(Math.cos(a) * 0.03, y, Math.sin(a) * 0.03, r, 0.2, r, look * 2.1 + i));
  });
  return fluffy(merged(parts), 0, 0.45);
}

function pineTier(y: number, r: number, h: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, 9, 1, true).toNonIndexed();
  const p = g.attributes['position'];
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), yy = p.getY(i), z = p.getZ(i);
    const skirt = yy < 0 ? 1 + 0.16 * Math.sin(Math.atan2(z, x) * 4 + seed) : 1;
    p.setXYZ(i, x * skirt, y + yy - (yy < 0 ? 0.03 * Math.sin(Math.atan2(z, x) * 3) : 0), z * skirt);
  }
  g.computeVertexNormals();
  return g;
}

function pineCrown(look: number): THREE.BufferGeometry {
  return merged([pineTier(-0.26, 0.5, 0.42, look), pineTier(-0.02, 0.4, 0.4, look + 2), pineTier(0.22, 0.28, 0.42, look + 4)]);
}

function frond(angle: number, droop: number, length: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const point = (t: number, side: number): readonly [number, number, number] => {
    const r = t * length;
    const w = 0.13 * Math.sin(Math.min(1, t * 1.3) * Math.PI * 0.9 + 0.2) * side;
    const y = 0.16 * t - droop * t * t + (side === 0 ? 0.02 : -0.03);
    return [Math.cos(angle) * r - Math.sin(angle) * w, y, Math.sin(angle) * r + Math.cos(angle) * w];
  };
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const a = i / steps, b = (i + 1) / steps;
    for (const s of [-1, 1]) {
      const quad = [point(a, 0), point(b, 0), point(b, s), point(a, s)];
      const order = s > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
      for (const k of order) pos.push(...quad[k]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

function palmCrown(look: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [lobe(0, 0, 0, 0.09, 0.09, 0.09, look, 0)];
  const count = 9;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + hash2(i, look) * 0.32;
    parts.push(frond(a, 0.42 + 0.16 * hash2(look + 2, i), 0.5 + 0.08 * hash2(i + 3, look)));
  }
  return merged(parts);
}

function weepingCrown(look: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [lobe(0, 0.2, 0, 0.36, 0.22, 0.36, look * 2)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + look;
    parts.push(lobe(Math.cos(a) * 0.3, -0.12, Math.sin(a) * 0.3, 0.16, 0.36, 0.16, look + i, 0));
  }
  return fluffy(merged(parts), 0.05, 0.8);
}

export function crownGeo(shape: TreeShape, look: number): THREE.BufferGeometry {
  const v = look % CROWN_LOOKS;
  return cached(`crown-${shape}-${v}`, () => {
    switch (shape) {
      case 'broad': return broadCrown(v);
      case 'round': return roundCrown(v);
      case 'column': return columnCrown(v);
      case 'pine': return pineCrown(v);
      case 'palm': return palmCrown(v);
      case 'weeping': return weepingCrown(v);
    }
  });
}

function limb(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, 1, 5, 1, true).translate(0, 0.5, 0);
  const from = new THREE.Vector3(x0, y0, z0), to = new THREE.Vector3(x1, y1, z1);
  const dir = to.clone().sub(from);
  g.scale(1, dir.length(), 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate(x0, y0, z0);
  return g;
}

function palmTrunk(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.075, 0.12, 1, 5, 3, true).translate(0, 0.5, 0);
  const position = trunk.getAttribute('position'), normal = trunk.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    const t = position.getY(i);
    position.setX(i, position.getX(i) + 0.3 * t * t);
    position.setZ(i, position.getZ(i) + 0.1 * t);
    n.fromBufferAttribute(normal, i);
    n.y -= 0.6 * t * n.x + 0.1 * n.z;
    n.normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return trunk;
}

/** Tronco sobe até dentro da copa e abre em galhos: é o que tira a árvore da cara de pirulito. */
export function trunkGeo(shape: TreeShape): THREE.BufferGeometry {
  return cached(`trunk-${shape}`, () => {
    if (shape === 'palm') return palmTrunk();
    const main = limb(0, 0, 0, 0, 1.08, 0, 0.11, 0.05);
    if (shape === 'column' || shape === 'pine') return main;
    return merged([
      main,
      limb(0, 0.62, 0, 0.3, 1.16, 0.1, 0.05, 0.02),
      limb(0, 0.7, 0, -0.26, 1.2, 0.14, 0.05, 0.02),
      limb(0, 0.76, 0, 0.02, 1.2, -0.28, 0.045, 0.02),
    ]);
  });
}

export function shrubGeo(look: number): THREE.BufferGeometry {
  const v = look % SHRUB_LOOKS;
  return cached(`shrub-${v}`, () => {
    const parts: THREE.BufferGeometry[] = [lobe(0, 0.3, 0, 0.42, 0.34, 0.42, v * 1.7)];
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + v * 1.3;
      parts.push(lobe(Math.cos(a) * 0.3, 0.2, Math.sin(a) * 0.3, 0.25, 0.22, 0.25, v + i * 2.1, 0));
    }
    return fluffy(merged(parts), 0.12, 1);
  });
}
