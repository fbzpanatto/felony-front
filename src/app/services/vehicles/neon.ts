import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import { GlowRings, UNDERGLOW_NAME, underglowGeometry } from './stylized/loft/glow';

export type NeonMode = 'off' | 'fixed' | 'pulse';

const NEXT: Record<NeonMode, NeonMode> = { off: 'fixed', fixed: 'pulse', pulse: 'off' };
const BOOST = 1.3;
// Rings only shape the mesh for draping; the light profile lives in a smooth 1D texture so no ring edges show.
const RINGS: GlowRings = [[0, 1], [0.6, 1], [0.85, 1], [0.95, 1], [1, 1], [1.05, 1], [1.1, 1], [1.18, 1], [1.26, 1]];
const K_MAX = 1.26;
const PEAK = 0.95;
const INNER_WIDTH = 0.1;
const OUTER_WIDTH = 0.045;
const MIN_SATURATION = 0.85;
const PULSE_RATE = Math.PI * 2 * 0.9;
const MIN_LIGHTNESS = 0.5;

interface NeonState {
  mode: NeonMode;
  phase: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  base: THREE.Color;
  rest: Float32Array;
  pose: [number, number, number];
}

const geoCache = new Map<string, THREE.BufferGeometry>();
const states = new WeakMap<Vehicle, NeonState>();

function geometryFor(v: Vehicle): THREE.BufferGeometry {
  const key = `${v.spec.len}|${v.spec.wid}`;
  let geo = geoCache.get(key);
  if (!geo) {
    geo = underglowGeometry({ len: v.spec.len, wid: v.spec.wid, hgt: v.spec.hgt }, 0xffffff, RINGS);
    geo.setAttribute('uv', radialUv(geo, v.spec.wid * 0.5, v.spec.len * 0.48));
    geoCache.set(key, geo);
  }
  return geo;
}

// Matches underglowGeometry's superellipse (x/a)^4 + (z/b)^4 = k^4.
function radialUv(geo: THREE.BufferGeometry, a: number, b: number): THREE.BufferAttribute {
  const pos = geo.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const k = Math.pow((pos.getX(i) / a) ** 4 + (pos.getZ(i) / b) ** 4, 0.25);
    uv[i * 2] = Math.min(1, k / K_MAX);
    uv[i * 2 + 1] = 0.5;
  }
  return new THREE.BufferAttribute(uv, 2);
}

let profile: THREE.DataTexture | null = null;

function profileTexture(): THREE.DataTexture {
  if (profile) return profile;
  const n = 512;
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const k = (i / (n - 1)) * K_MAX;
    const w = k < PEAK ? INNER_WIDTH : OUTER_WIDTH;
    const f = Math.exp(-(((k - PEAK) / w) ** 2)) * (i === n - 1 ? 0 : 1);
    const c = Math.round(255 * f);
    data.set([c, c, c, 255], i * 4);
  }
  profile = new THREE.DataTexture(data, n, 1);
  profile.magFilter = THREE.LinearFilter;
  profile.minFilter = THREE.LinearFilter;
  profile.wrapS = THREE.ClampToEdgeWrapping;
  profile.colorSpace = THREE.NoColorSpace;
  profile.needsUpdate = true;
  return profile;
}

function neonColor(paint: number): THREE.Color {
  const c = new THREE.Color(paint);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  // Dark or dull paint barely shows in additive blending: lift lightness and saturation, keep the hue; greys stay white.
  const sat = hsl.s < 0.1 ? hsl.s : Math.max(hsl.s, MIN_SATURATION);
  return c.setHSL(hsl.h, sat, Math.max(hsl.l, MIN_LIGHTNESS));
}

function stateFor(v: Vehicle): NeonState {
  let s = states.get(v);
  if (s && s.mesh.parent === v.mesh) return s;
  s?.mesh.geometry.dispose();
  s?.mat.dispose();
  const geo = geometryFor(v).clone();
  // fog: false — fog colour added through an additive plane shows as a pale slab out to the mesh edge.
  const mat = new THREE.MeshBasicMaterial({ map: profileTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, dithering: true, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = UNDERGLOW_NAME;
  mesh.visible = false;
  mesh.frustumCulled = false;
  v.mesh.add(mesh);
  const rest = (geo.getAttribute('position').array as Float32Array).slice();
  s = { mode: 'off', phase: 0, mesh, mat, base: neonColor(v.color), rest, pose: [NaN, NaN, NaN] };
  states.set(v, s);
  return s;
}

export function cycleNeon(v: Vehicle): NeonMode {
  const s = stateFor(v);
  s.mode = NEXT[s.mode];
  s.phase = 0;
  s.base = neonColor(v.color);
  s.mesh.visible = s.mode !== 'off';
  return s.mode;
}

export function updateNeon(v: Vehicle, dt: number): void {
  const s = states.get(v);
  if (!s || s.mode === 'off' || !v.mesh) return;
  let k = 1;
  if (s.mode === 'pulse') {
    s.phase = (s.phase + dt * PULSE_RATE) % (Math.PI * 2);
    k = 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(s.phase));
  }
  s.mat.color.copy(s.base).multiplyScalar(BOOST * k);
  drape(v, s);
}

// Curbs sit above the road plane: each vertex follows the ground under it so the glow lies on road and sidewalk alike.
function drape(v: Vehicle, s: NeonState): void {
  const ground = v.groundAt;
  if (!ground) return;
  const [px, pz, pa] = s.pose;
  if (px === v.pos.x && pz === v.pos.y && pa === v.angle) return;
  s.pose = [v.pos.x, v.pos.y, v.angle];
  const sin = Math.sin(v.angle), cos = Math.cos(v.angle);
  const attr = s.mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const out = attr.array as Float32Array;
  for (let i = 0; i < out.length; i += 3) {
    const x = s.rest[i], z = s.rest[i + 2];
    out[i + 1] = s.rest[i + 1] + ground(v.pos.x + cos * x + sin * z, v.pos.y - sin * x + cos * z);
  }
  attr.needsUpdate = true;
}
