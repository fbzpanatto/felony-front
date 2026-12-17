import * as THREE from 'three';

export const TAU = Math.PI * 2;

export function clamp(v: number, a: number, b: number): number { 
  return v < a ? a : (v > b ? b : v); 
}

export function lerp(a: number, b: number, t: number): number { 
  return a + (b - a) * t; 
}

export function damp(a: number, b: number, lambda: number, dt: number): number { 
  return lerp(a, b, 1 - Math.exp(-lambda * dt)); 
}

export function wrapAngle(a: number): number {
  while (a < -Math.PI) a += TAU;
  while (a > Math.PI) a -= TAU;
  return a;
}

export function angleDamp(cur: number, target: number, lambda: number, dt: number): number {
  return cur + wrapAngle(target - cur) * (1 - Math.exp(-lambda * dt));
}

export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function hash3(x: number, y: number, z: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 2246822519)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function mulberry32(seed: number): () => number {
  let a = seed | 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _v = /* @__PURE__ */ new THREE.Vector3();
const _nm = /* @__PURE__ */ new THREE.Matrix3();
const _nonIndexedCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

export function toNonIndexed(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!geo.index) return geo;
  let cached = _nonIndexedCache.get(geo);
  if (!cached) { 
    cached = geo.toNonIndexed(); 
    _nonIndexedCache.set(geo, cached); 
  }
  return cached;
}

const _col = /* @__PURE__ */ new THREE.Color();

export interface MergeEntry {
  geo: THREE.BufferGeometry;
  matrix: THREE.Matrix4;
  layer?: number;
  color?: number;
  surface?: number;
  uvRect?: [number, number, number, number];
  uvRectTop?: [number, number, number, number];
  uvScale?: [number, number];
  autoUV?: [number, number, number];
  tag?: number;
}

export function mergeGeos(entries: MergeEntry[]): THREE.BufferGeometry {
  let total = 0;
  let anyColor = false;
  for (const e of entries) {
    total += toNonIndexed(e.geo).attributes['position'].count;
    if (e.color !== undefined) anyColor = true;
  }

  const pos = new Float32Array(total * 3);
  const nor = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  const col = anyColor ? new Float32Array(total * 3) : null;
  let o = 0;

  for (const e of entries) {
    const g = toNonIndexed(e.geo);
    const p = g.attributes['position'].array as Float32Array;
    const n = g.attributes['normal'] ? g.attributes['normal'].array as Float32Array : null;
    const t = g.attributes['uv'] ? g.attributes['uv'].array as Float32Array : null;
    const count = g.attributes['position'].count;
    const m = e.matrix;
    
    _nm.getNormalMatrix(m);
    if (col) _col.set(e.color !== undefined ? e.color : 0xffffff);

    for (let i = 0; i < count; i++) {
      if (col) {
        col[(o + i) * 3] = _col.r; col[(o + i) * 3 + 1] = _col.g; col[(o + i) * 3 + 2] = _col.b;
      }
      _v.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]).applyMatrix4(m);
      pos[(o + i) * 3] = _v.x; pos[(o + i) * 3 + 1] = _v.y; pos[(o + i) * 3 + 2] = _v.z;

      if (n) {
        _v.set(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]).applyMatrix3(_nm).normalize();
        nor[(o + i) * 3] = _v.x; nor[(o + i) * 3 + 1] = _v.y; nor[(o + i) * 3 + 2] = _v.z;
      } else { 
        nor[(o + i) * 3 + 1] = 1; 
      }

      let u = t ? t[i * 2] : 0;
      let w = t ? t[i * 2 + 1] : 0;
      const isTopFace = (i >= 12 && i < 18);
      const rect = (isTopFace && e.uvRectTop) ? e.uvRectTop : e.uvRect;
      if (rect) { 
        u = rect[0] + u * rect[2]; w = rect[1] + w * rect[3]; 
      }
      else if (e.autoUV) {
        const nx = n ? n[i * 3] : 0;
        const ny = n ? n[i * 3 + 1] : 0;
        const texScale = 14.0;
        if (Math.abs(nx) > 0.5) { 
          u *= e.autoUV[2] / texScale; w *= e.autoUV[1] / texScale;
        } else if (Math.abs(ny) > 0.5) {
          u *= e.autoUV[0] / texScale; w *= e.autoUV[2] / texScale;
        } else {
          u *= e.autoUV[0] / texScale; w *= e.autoUV[1] / texScale;
        }
      }
      else if (e.uvScale) { 
        u *= e.uvScale[0]; w *= e.uvScale[1]; 
      }
      uv[(o + i) * 2] = u; uv[(o + i) * 2 + 1] = w;
    }
    o += count;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

export class SpatialGrid<T> {
  private readonly cell: number;
  private readonly map = new Map<number, T[]>();
  private readonly _bucketPool: T[][] = [];
  private readonly _activeBuckets: T[][] = [];

  constructor(cell: number) { this.cell = cell; }

  private _key(x: number, z: number): number {
    const i = Math.floor(x / this.cell);
    const j = Math.floor(z / this.cell);
    return (i * 73856093) ^ (j * 19349663);
  }

  clear(): void {
    for (let i = 0; i < this._activeBuckets.length; i++) {
      this._activeBuckets[i].length = 0;
      this._bucketPool.push(this._activeBuckets[i]);
    }
    this._activeBuckets.length = 0;
    this.map.clear();
  }

  insert(obj: T, x: number, z: number): void {
    const k = this._key(x, z);
    let b = this.map.get(k);
    if (!b) {
      b = this._bucketPool.pop() ?? [];
      this.map.set(k, b);
      this._activeBuckets.push(b);
    }
    b.push(obj);
  }

  query(x: number, z: number, fn: (obj: T) => void, radius: number = this.cell): void {
    const c = this.cell;
    const r = Math.max(1, Math.ceil(radius / c));
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const b = this.map.get(this._key(x + dx * c, z + dz * c));
        if (b) for (let i = 0; i < b.length; i++) fn(b[i]);
      }
    }
  }
}

export function nearestRoad(v: number, chunk: number): number { 
  return Math.round(v / chunk) * chunk; 
}

const _axes = [
  { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }
];
const _corners = [
  { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }
];
const _obbOut = { collide: false, nx: 0, nz: 0, overlap: 0 };
const _projOut = { min: 0, max: 0 };
const _collisionNormal = { x: 0, y: 0 };

export function checkOBBCollision(
  posA: { x: number, y: number }, halfLenA: number, halfWidA: number, angleA: number,
  posB: { x: number, y: number }, halfLenB: number, halfWidB: number, angleB: number
): { collide: boolean, nx: number, nz: number, overlap: number } {
  
  const sinA = Math.sin(angleA), cosA = Math.cos(angleA);
  const sinB = Math.sin(angleB), cosB = Math.cos(angleB);
  
  _axes[0].x = sinA; _axes[0].y = cosA;
  _axes[1].x = cosA; _axes[1].y = -sinA;
  _axes[2].x = sinB; _axes[2].y = cosB;
  _axes[3].x = cosB; _axes[3].y = -sinB;

  let minOverlap = Infinity;
  _collisionNormal.x = 0; _collisionNormal.y = 0;

  for (let i = 0; i < 4; i++) {
    const axis = _axes[i];
    
    projectOBB(posA, halfLenA, halfWidA, sinA, cosA, axis, _projOut);
    const minA = _projOut.min, maxA = _projOut.max;
    
    projectOBB(posB, halfLenB, halfWidB, sinB, cosB, axis, _projOut);
    const minB = _projOut.min, maxB = _projOut.max;

    const overlap = Math.min(maxA - minB, maxB - minA);
    if (overlap <= 0) {
      _obbOut.collide = false;
      _obbOut.nx = 0;
      _obbOut.nz = 0;
      _obbOut.overlap = 0;
      return _obbOut;
    }

    if (overlap < minOverlap) {
      minOverlap = overlap;
      _collisionNormal.x = axis.x;
      _collisionNormal.y = axis.y;
    }
  }

  // Ensure normal points from B to A
  const dx = posA.x - posB.x;
  const dy = posA.y - posB.y;
  if (dx * _collisionNormal.x + dy * _collisionNormal.y < 0) {
    _collisionNormal.x = -_collisionNormal.x;
    _collisionNormal.y = -_collisionNormal.y;
  }

  _obbOut.collide = true;
  _obbOut.nx = _collisionNormal.x;
  _obbOut.nz = _collisionNormal.y;
  _obbOut.overlap = minOverlap;
  
  return _obbOut;
}

function projectOBB(
  pos: { x: number, y: number }, halfLen: number, halfWid: number, 
  fwX: number, fwY: number, axis: { x: number, y: number }, 
  out: { min: number, max: number }
) {
  const rtX = fwY;
  const rtY = -fwX;

  const flX = fwX * halfLen; const flY = fwY * halfLen;
  const rwX = rtX * halfWid; const rwY = rtY * halfWid;

  _corners[0].x = pos.x + flX + rwX; _corners[0].y = pos.y + flY + rwY;
  _corners[1].x = pos.x + flX - rwX; _corners[1].y = pos.y + flY - rwY;
  _corners[2].x = pos.x - flX + rwX; _corners[2].y = pos.y - flY + rwY;
  _corners[3].x = pos.x - flX - rwX; _corners[3].y = pos.y - flY - rwY;

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < 4; i++) {
    const c = _corners[i];
    const p = c.x * axis.x + c.y * axis.y;
    if (p < min) min = p;
    if (p > max) max = p;
  }
  
  out.min = min;
  out.max = max;
}
