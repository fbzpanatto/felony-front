import * as THREE from 'three';
import { Pt, Pt3 } from '../types';
import { loftSurface, orientLoft } from '../kit';

const CAP_ARC = 2;
const CAP_OVERLAP = 0.08;
const CAP_SKIN = 0.0015;
const CAP_SKIN_FADE = 0.06;
const CAP_TOP_SPANS = 8;
const CAP_STATIONS = [0, 0.06, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.78, 0.85, 0.91, 0.95, 0.98, 0.995, 1];

export interface EndCap {
  dir: 1 | -1;
  power: number;
  startZ: number;
  tipZ: number;
  topY: number;
  topSlope: number;
  topDrop: number;
  botRise: number;
}

export interface CapFrame {
  shellX: number;
  bottom: number;
  bevel: number;
}

export function capSeamPoint(cap: EndCap): Pt {
  return [cap.dir * (cap.startZ - CAP_OVERLAP), cap.topY - cap.topSlope * CAP_OVERLAP];
}

export function capPlanZ(frame: CapFrame, cap: EndCap, ax: number): number {
  const u = Math.min(ax / frame.shellX, 0.9999);
  const s = Math.pow(1 - Math.pow(u, cap.power), 1 / cap.power);
  return cap.dir * (cap.startZ + (cap.tipZ - cap.startZ) * s);
}

function capTopY(cap: EndCap, s: number, skin: number): number {
  const length = cap.tipZ - cap.startZ;
  return cap.topY + cap.topSlope * length * s - cap.topDrop * Math.pow(Math.max(0, s), 3.5) + skin;
}

/** Height of the cap's top surface at station z, for grooves that run over the nose or tail. */
export function capTopAt(cap: EndCap, z: number): number {
  const s = (cap.dir * z - cap.startZ) / (cap.tipZ - cap.startZ);
  return capTopY(cap, s, CAP_SKIN * Math.max(0, 1 - Math.max(0, s) / CAP_SKIN_FADE));
}

function capRing(frame: CapFrame, cap: EndCap, s: number): Pt3[] {
  const length = cap.tipZ - cap.startZ;
  const sp = Math.max(0, s);
  const skin = CAP_SKIN * Math.max(0, 1 - sp / CAP_SKIN_FADE);
  const hx = frame.shellX * Math.pow(1 - Math.pow(sp, cap.power), 1 / cap.power) + skin;
  const z = cap.dir * (cap.startZ + length * s);
  const top = capTopY(cap, s, skin);
  const bot = frame.bottom + cap.botRise * Math.pow(sp, 2.2) - skin;
  const r = Math.max(0.004, Math.min(frame.bevel, hx * 0.95, (top - bot) / 2.2));
  const right: Pt[] = [];
  for (let i = 0; i <= CAP_ARC; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / CAP_ARC);
    right.push([hx - r + r * Math.cos(a), bot + r + r * Math.sin(a)]);
  }
  for (let i = 0; i <= CAP_ARC; i++) {
    const a = (Math.PI / 2) * (i / CAP_ARC);
    right.push([hx - r + r * Math.cos(a), top - r + r * Math.sin(a)]);
  }
  const left = right.map(([x, y]): Pt => [-x, y]).reverse();
  const topY = right[right.length - 1][1];
  const span = right[right.length - 1][0];
  const across: Pt[] = [];
  for (let i = 1; i < CAP_TOP_SPANS; i++) across.push([span - (2 * span * i) / CAP_TOP_SPANS, topY]);
  const ring = [...right, ...across, ...left];
  ring.push(ring[0]);
  return ring.map(([x, y]): Pt3 => [x, y, z]);
}

/** `inner` is the profile point next to the seam point, on the body side. */
function seamSlope(cap: EndCap, inner: Pt): number {
  const seam = capSeamPoint(cap);
  const g0 = cap.topSlope * cap.dir;
  const g1 = (inner[1] - seam[1]) / (inner[0] - seam[0]);
  const n0 = Math.hypot(1, g0);
  const n1 = Math.hypot(1, g1);
  return (-g0 / n0 - g1 / n1) / (1 / n0 + 1 / n1);
}

function matchSlabNormals(geo: THREE.BufferGeometry, columns: number, slope: number): void {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  const unique = columns - 1;
  let maxX = 0;
  for (let j = 0; j < unique; j++) maxX = Math.max(maxX, Math.abs(pos.getX(j)));
  const perp = (j: number, k: number): Pt => {
    const tx = pos.getX(k) - pos.getX(j);
    const ty = pos.getY(k) - pos.getY(j);
    const len = Math.hypot(tx, ty) || 1;
    return [ty / len, -tx / len];
  };
  for (let j = 0; j < columns; j++) {
    const x = pos.getX(j);
    if (Math.abs(x) >= maxX - 1e-6) {
      nor.setXYZ(j, Math.sign(x), 0, 0);
      continue;
    }
    const prev = (j - 1 + unique) % unique;
    const next = (j + 1) % unique;
    const [ax, ay] = perp(prev, j);
    const [bx, by] = perp(j, next);
    const nx = ax + bx;
    const ny = ay + by;
    const nz = slope * Math.max(0, ny);
    const norm = Math.hypot(nx, ny, nz) || 1;
    nor.setXYZ(j, nx / norm, ny / norm, nz / norm);
  }
}

export function capGeometry(frame: CapFrame, cap: EndCap, inner: Pt): THREE.BufferGeometry {
  const rows = [-CAP_OVERLAP / (cap.tipZ - cap.startZ), ...CAP_STATIONS].map((s) => capRing(frame, cap, s));
  const geo = orientLoft(loftSurface(rows), [0, 0.7, cap.dir * 50], 1);
  matchSlabNormals(geo, rows[0].length, seamSlope(cap, inner));
  return geo;
}
