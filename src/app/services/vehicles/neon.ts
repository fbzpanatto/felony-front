import { renderedYaw } from '../graphics/render-interpolator';
import { ROAD_DEPTH } from '../graphics/road-depth';
import * as THREE from 'three';
import { Vehicle } from '../../models/vehicle';
import type { WheelSurfaceAt } from '../graphics/particle-fx';
import { UNDERGLOW_NAME } from './stylized/loft/glow';

export type NeonMode = 'off' | 'fixed' | 'pulse';

const NEXT: Record<NeonMode, NeonMode> = { off: 'fixed', fixed: 'pulse', pulse: 'off' };
const BOOST = 1.05;
const COLUMNS = 7;
const AXES = [1, COLUMNS - 1, COLUMNS, COLUMNS + 1];
const SPREAD = 1.65;
const CLEARANCE = 0.035;
const up = new THREE.Vector3(0, 1, 0);
const heading = new THREE.Quaternion();
const MIN_SATURATION = 0.85;
const PULSE_RATE = Math.PI * 2 * 0.9;
const MIN_LIGHTNESS = 0.5;

interface NeonState {
  mode: NeonMode;
  phase: number;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  base: THREE.Color;
  position: THREE.Vector3;
  rotation: THREE.Quaternion;
  level: number;
  heights: Float32Array;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
const states = new WeakMap<Vehicle, NeonState>();

function geometryFor(v: Vehicle): THREE.BufferGeometry {
  const key = `${v.spec.len}|${v.spec.wid}`;
  let geo = geoCache.get(key);
  if (!geo) {
    geo = new THREE.PlaneGeometry(v.spec.wid * SPREAD, v.spec.len * SPREAD, COLUMNS - 1, Math.max(12, Math.ceil(v.spec.len * 2)));
    geo.rotateX(-Math.PI / 2);
    geoCache.set(key, geo);
  }
  return geo;
}

let profile: THREE.DataTexture | null = null;

function profileTexture(): THREE.DataTexture {
  if (profile) return profile;
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = Math.abs((2 * i / (n - 1) - 1) * SPREAD);
    const z = Math.abs((2 * j / (n - 1) - 1) * SPREAD);
    const radius = Math.pow(x ** 4 + z ** 4, .25);
    const edge = radius - .94;
    const wash = Math.exp(-edge * edge / .13);
    const strip = Math.exp(-edge * edge / .009);
    const side = 1 - .35 * THREE.MathUtils.smoothstep(z, .55, 1.1);
    const c = Math.round(255 * (.45 * strip + .55 * wash) * side);
    data.set([c, c, c, 255], (j * n + i) * 4);
  }
  profile = new THREE.DataTexture(data, n, n);
  profile.magFilter = THREE.LinearFilter;
  profile.minFilter = THREE.LinearFilter;
  profile.wrapS = THREE.ClampToEdgeWrapping;
  profile.colorSpace = THREE.SRGBColorSpace;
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
  const mat = new THREE.MeshBasicMaterial({ ...ROAD_DEPTH, map: profileTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, dithering: true, fog: false });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = UNDERGLOW_NAME;
  mesh.visible = false;
  mesh.frustumCulled = false;
  v.mesh.add(mesh);
  s = { mode: 'off', phase: 0, mesh, mat, base: neonColor(v.color),
    position: new THREE.Vector3(NaN, NaN, NaN), rotation: new THREE.Quaternion(), level: -1, heights: new Float32Array(geo.getAttribute('position').count) };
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

/** The ground of the mode being played, which hands it over in every frame. */
export const drivenGround: { at?: WheelSurfaceAt } = {};

export function updateNeon(v: Vehicle, dt: number, surfaceAt: WheelSurfaceAt): void {
  drivenGround.at = surfaceAt;
  const s = states.get(v);
  if (!s || s.mode === 'off' || !v.mesh) return;
  let k = 1;
  if (s.mode === 'pulse') {
    s.phase = (s.phase + dt * PULSE_RATE) % (Math.PI * 2);
    k = 0.15 + 0.85 * (0.5 + 0.5 * Math.sin(s.phase));
  }
  s.mat.color.copy(s.base).multiplyScalar(BOOST * k);

  const { position, quaternion } = v.mesh;
  const level = v.roadSegS >= 0 ? 2 : v.deckLevel;
  if (s.level === level && s.position.equals(position) && s.rotation.equals(quaternion)) return;
  s.level = level;
  s.position.copy(position);
  s.rotation.copy(quaternion);

  // Cancel body pitch before projecting onto the road, including cross-slope during a drift.
  const yaw = renderedYaw(v.mesh);
  s.mesh.quaternion.copy(quaternion).invert().multiply(heading.setFromAxisAngle(up, yaw));
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const attr = s.mesh.geometry.getAttribute('position');
  for (let i = 0; i < attr.count; i++) {
    const x = attr.getX(i), z = attr.getZ(i);
    const ground = surfaceAt(position.x + cos * x + sin * z, position.z - sin * x + cos * z);
    s.heights[i] = ground.y - position.y;
  }
  // Cover the high edge of a step even when it falls between samples.
  const heights = s.heights;
  for (let i = 0; i < attr.count; i++) {
    let y = heights[i];
    const column = i % COLUMNS;
    if (column > 0 && column < COLUMNS - 1 && i >= COLUMNS && i < attr.count - COLUMNS) {
      for (const axis of AXES) {
        const a = heights[i-axis], b = heights[i+axis];
        if (a + b - 2*heights[i] > CLEARANCE) y = Math.max(y,a,b);
      }
    } else {
      const inner = i + (column === 0 ? 1 : column === COLUMNS - 1 ? -1 : 0)
        + (i < COLUMNS ? COLUMNS : i >= attr.count - COLUMNS ? -COLUMNS : 0);
      const next = heights[2*inner-i];
      if (2*heights[inner] - next - y > CLEARANCE) y = heights[inner];
    }
    attr.setY(i, y + CLEARANCE);
  }
  attr.needsUpdate = true;
}
