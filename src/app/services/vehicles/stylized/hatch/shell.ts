import * as THREE from 'three';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { Carve, PartBin, bezierArchProfiles, extrudeProfile, quadSamples, sideShape } from '../kit';
import { C } from '../passenger/materials';

export const WHEEL_TUCK = 0.235;
export const STEER_MAX = 0.54;

export const HALF = 2.25;
export const ROCKER_Y = 0.205;
export const ROOF_Y = 1.505;
export const COWL: Pt = [1.075, 0.993];
export const ROOF_FRONT: Pt = [0.33, 1.475];
export const ROOF_REAR: Pt = [-1.5, 1.475];
export const REAR_GLASS_TOP: Pt = [-1.68, 1.425];
export const REAR_GLASS_BASE: Pt = [-2.06, 1.018];
const NOSE_Z = 2.102;
export const TAIL_Z = -2.24;
export const FACE_REAR_Z = -2.195;

export const LOWER_X = 0.975;
export const UPPER_X = 0.99;
export const CABIN_X = 0.95;

const LOWER_BEVEL = 0.02;
const UPPER_BEVEL = 0.035;
const CABIN_BEVEL = 0.06;
const SMOOTH_DEG = 32;

const SILL_SCALE = 0.972;
const ROOF_SCALE = 0.77;
const UPPER_BODY_BASE = 0.78;
const UPPER_BODY_STRETCH = 1.3;
const FRONT_TAPER_Z = 1.6;
const FRONT_TAPER = 0.062;
const REAR_TAPER_Z = 1.75;
const REAR_TAPER = 0.1;
const FRONT_STATIONS: readonly number[] = [1.6, 1.85, 2.05];
const REAR_STATIONS: readonly number[] = [-1.75, -1.95, -2.1];

const ARCH_RX = 1.16;
const ARCH_RY = 1.12;
const ARCH_CLEAR = 0.045;
const ARCH_LIP = 0.028;
const ARCH_LIP_BOTTOM = 0.05;
const CORE_OVERLAP = 0.004;
const BUMPER_INSET = 0.007;
const BUMPER_PROUD = 0.005;
const ARCH_HOLE_INSET = 0.012;
const ARCH_DIVISIONS = 8;
const RIM_WIDTH = 0.035;
const RIM_PROUD = 0.012;
const LINER_INSET = 0.004;
const LINER_THICK = 0.02;
const WHEEL_HALF = 0.5;

export function beltY(z: number): number {
  return COWL[1] + 0.003 * (z - COWL[0]);
}

export function shoulderY(z: number): number {
  return z > 1.3 ? 0.8 - (z - 1.3) * 0.11 : 0.8 + (1.3 - z) * 0.015;
}

function planScale(z: number): number {
  const front = THREE.MathUtils.clamp((z - FRONT_TAPER_Z) / (HALF - FRONT_TAPER_Z), 0, 1);
  const rear = THREE.MathUtils.clamp((-z - REAR_TAPER_Z) / (HALF - REAR_TAPER_Z), 0, 1);
  return 1 - FRONT_TAPER * front * front - REAR_TAPER * rear * rear;
}

/** Half-width scale of the body section: widest on the shoulder line, tucked at the sill, leaning in to the roof, narrowed at both ends. */
export function widthScale(y: number, z: number): number {
  const ys = shoulderY(z);
  const section = y <= ys
    ? SILL_SCALE + (1 - SILL_SCALE) * THREE.MathUtils.clamp((y - ROCKER_Y) / (ys - ROCKER_Y), 0, 1)
    : 1 - (1 - ROOF_SCALE) * THREE.MathUtils.clamp((y - ys) / (ROOF_Y - ys), 0, 1);
  const axle = z >= 0 ? 1.294 : -1.485;
  const fender = 1 - THREE.MathUtils.smoothstep(Math.abs(z - axle), 0, 0.72);
  const flank = Math.exp(-(((y - ys) / 0.24) ** 2));
  return (section + (axle < 0 ? 0.028 : 0.018) * fender * flank) * planScale(z);
}

const EPS = 1e-3;

export const sculpt: Carve = (geo) => {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const f = widthScale(y, z);
    const heightScale = y > UPPER_BODY_BASE ? UPPER_BODY_STRETCH : 1;
    pos.setXYZ(i, x * f, UPPER_BODY_BASE + (y - UPPER_BODY_BASE) * heightScale, z);
    if (!nor) continue;
    const fy = (widthScale(y + EPS, z) - widthScale(y - EPS, z)) / (2 * EPS);
    const fz = (widthScale(y, z + EPS) - widthScale(y, z - EPS)) / (2 * EPS);
    const nx = nor.getX(i);
    const ax = nx / f, ay = (nor.getY(i) - ax * x * fy) / heightScale, az = nor.getZ(i) - ax * x * fz;
    const len = Math.hypot(ax, ay, az) || 1;
    nor.setXYZ(i, ax / len, ay / len, az / len);
  }
  pos.needsUpdate = true;
  return geo;
};

/** The triangulator drops collinear outline points, and the flank would lose the vertices the taper bends on: stations alternate a hair off the line. */
function stations(line: (z: number) => number, zs: readonly number[], off: number): Pt[] {
  return zs.map((z, i): Pt => [z, line(z) + off + (i % 2 === 0 ? 0.002 : 0)]);
}

export interface HatchArch {
  side: 1 | -1;
  z: number;
  cy: number;
  rx: number;
  ry: number;
  crownY: number;
  wallX: number;
  hole: Pt[];
  rim: Pt[];
}

function wheelReach(slot: StylizedWheelSlot): { z: number; x: number } {
  const steer = slot.front ? STEER_MAX : 0;
  const half = slot.w * WHEEL_HALF;
  return {
    z: slot.r * Math.cos(steer) + half * Math.sin(steer),
    x: half * Math.cos(steer) + slot.r * Math.sin(steer),
  };
}

export function wallX(slots: readonly StylizedWheelSlot[]): number {
  return Math.min(...slots.map((slot) => Math.abs(slot.x) - WHEEL_TUCK - wheelReach(slot).x - ARCH_CLEAR));
}

export function archesFor(slots: readonly StylizedWheelSlot[]): HatchArch[] {
  const wall = wallX(slots);
  return slots.map((slot): HatchArch => {
    const reach = LINER_INSET + LINER_THICK + ARCH_CLEAR;
    const rx = Math.max(ARCH_RX * slot.r, wheelReach(slot).z + reach);
    const ry = Math.max(ARCH_RY * slot.r, slot.r + reach + 0.01);
    const { hole, rim } = bezierArchProfiles({
      z: slot.z, cy: slot.y, rx, ry,
      lipCrown: ARCH_LIP, lipBottom: ARCH_LIP_BOTTOM, bottomY: ROCKER_Y, holeInset: ARCH_HOLE_INSET, divisions: ARCH_DIVISIONS,
    });
    return { side: slot.x < 0 ? -1 : 1, z: slot.z, cy: slot.y, rx, ry, crownY: slot.y + ry, wallX: wall, hole, rim };
  });
}

function lowerProfile(notches: readonly Pt[]): Pt[] {
  const sill: Pt = [1.76, ROCKER_Y];
  const chin: Pt = [2.085, 0.25];
  return [
    [-2.17, 0.24],
    [-1.95, ROCKER_Y],
    ...notches,
    sill,
    ...quadSamples(sill, [2.0, ROCKER_Y], chin, 3),
    [NOSE_Z - BUMPER_INSET, 0.33],
    [NOSE_Z - BUMPER_INSET, 0.62],
    [2.102, shoulderY(2.102) + 0.01],
    ...stations(shoulderY, [...FRONT_STATIONS].reverse(), 0.01),
    ...stations(shoulderY, [1.294, 0.85, 0, -0.95, -1.485], 0.01),
    ...stations(shoulderY, REAR_STATIONS, 0.01),
    [-2.195, shoulderY(-2.195) + 0.01],
    [-2.21, 0.8],
    [TAIL_Z + BUMPER_INSET, 0.66],
    [TAIL_Z + BUMPER_INSET, 0.36],
  ];
}

/** One skin across each end: the core and the flank slabs meet on a line there, which would show as a seam. */
function bumperProfile(front: boolean): Pt[] {
  const top = (z: number, i: number): Pt => [z, shoulderY(z) + 0.012 + (i % 2 === 0 ? 0.002 : 0)];
  if (front) {
    const sill: Pt = [1.8, ROCKER_Y - 0.004];
    const chin: Pt = [2.088, 0.246];
    return [
      sill,
      ...quadSamples(sill, [2.0, ROCKER_Y - 0.004], chin, 3),
      [NOSE_Z, 0.33],
      [NOSE_Z, 0.62],
      ...[2.102, 2.05, 1.85, 1.8].map(top),
    ];
  }
  return [
    ...[-1.975, -2.1, -2.2].map(top),
    [-2.215, 0.8],
    [TAIL_Z, 0.66],
    [TAIL_Z, 0.36],
    [-2.175, 0.236],
    [-1.975, ROCKER_Y - 0.004],
  ];
}

// Each station spans the hood, the stamped panel gap and the roll down to both wings.
function frontBody(): THREE.BufferGeometry {
  const rows: readonly Pt[] = [
    [2.197, 0.851], [2.191, 0.869], [2.158, 0.885], [2.03, 0.909],
    [1.82, 0.94], [1.57, 0.96], [1.294, 0.968], COWL, [0.84, beltY(0.84)],
  ];
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const [row, [z, top]] of rows.entries()) {
    const t = THREE.MathUtils.clamp((2.197 - z) / (2.197 - COWL[0]), 0, 1);
    const ridge = 0.49 + 0.2 * t;
    const seam = 0.848 + 0.029 * t;
    const relief = row === rows.length - 1 ? 0 : Math.min(1, (2.22 - z) / 0.13);
    const wing = Math.exp(-(((z - 1.37) / 0.46) ** 2)) * 0.027;
    const shoulder = shoulderY(z);
    // Unsculpted half-width, elevation and linear paint multiplier.
    const half = [
      [0, top + relief * 0.012, 1], [ridge - 0.06, top + relief * 0.01, 1],
      [ridge, top + relief * 0.014, 1], [ridge + 0.024, top + relief * 0.025, 0.94],
      [ridge + 0.073, top + relief * 0.03, 1], [seam - 0.006, top + relief * 0.014, 1],
      [seam, top + relief * 0.009, 0.28], [seam + 0.006, top + relief * 0.017, 1],
      [0.923, top + relief * 0.016 + wing, 1], [0.958, top - 0.002 + wing, 1],
      [0.983, top - 0.036 + wing, 1], [UPPER_X, shoulder + 0.036, 1],
      [UPPER_X, shoulder - 0.003, 1],
    ];
    const section = [...half.slice(1).reverse().map(([x, y, shade]) => [-x, y, shade]), ...half];
    for (const [column, [x, y, shade]] of section.entries()) {
      const corner = THREE.MathUtils.smoothstep(Math.abs(x), 0.84, UPPER_X);
      const sweep = THREE.MathUtils.smoothstep(z, 1.74, 2.19);
      positions.push(x, y, z - sweep * (0.012 * x * x + 0.097 * corner));
      colors.push(shade, shade, shade);
      if (!row || !column) continue;
      const i = row * section.length + column, prev = i - section.length;
      indices.push(prev - 1, prev, i, prev - 1, i, i - 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function upperProfile(): Pt[] {
  return [
    [-2.2, shoulderY(-2.2) - 0.005],
    ...stations(shoulderY, [...REAR_STATIONS].reverse(), -0.005),
    ...stations(shoulderY, [-1.485, -0.95, 0], -0.005),
    [0.89, shoulderY(0.89) - 0.005],
    [0.89, beltY(0.89)],
    ...stations(beltY, REAR_STATIONS.slice(0, 2), 0),
    [-2.14, beltY(-2.14)],
    [-2.185, 0.96],
    [-2.2, 0.9],
  ];
}

export function cabinProfile(): Pt[] {
  const peak: Pt = [-0.35, ROOF_Y];
  return [
    [-2.07, 0.99],
    ...stations(beltY, [...REAR_STATIONS.slice(0, 2)].reverse(), -0.012),
    [COWL[0] - 0.01, COWL[1] - 0.01],
    ROOF_FRONT,
    ...quadSamples(ROOF_FRONT, [0.1, ROOF_Y + 0.005], peak, 4),
    ...quadSamples(peak, [-1.0, ROOF_Y + 0.007], ROOF_REAR, 4),
    [-1.74, 1.455],
    [-1.76, 1.44],
    REAR_GLASS_TOP,
    REAR_GLASS_BASE,
  ];
}

export function addArchHardware(body: PartBin, trim: PartBin, arches: readonly HatchArch[], lowerX: number): void {
  const wall = arches[0].wallX;
  for (const arch of arches) {
    body.add(
      extrudeProfile(arch.rim, RIM_WIDTH, 0.008).translate(arch.side * (lowerX + RIM_PROUD - RIM_WIDTH / 2), 0, 0),
      C.paint,
    );
    const { hole: inner } = bezierArchProfiles({
      z: arch.z, cy: arch.cy, rx: arch.rx - LINER_INSET, ry: arch.ry - LINER_INSET,
      lipCrown: ARCH_LIP, lipBottom: ARCH_LIP_BOTTOM, bottomY: ROCKER_Y, holeInset: ARCH_HOLE_INSET, divisions: ARCH_DIVISIONS,
    });
    const { hole: outer } = bezierArchProfiles({
      z: arch.z, cy: arch.cy, rx: arch.rx - LINER_INSET - LINER_THICK, ry: arch.ry - LINER_INSET - LINER_THICK,
      lipCrown: ARCH_LIP, lipBottom: ARCH_LIP_BOTTOM, bottomY: ROCKER_Y, holeInset: ARCH_HOLE_INSET, divisions: ARCH_DIVISIONS,
    });
    const linerX = wall + 2 * CORE_OVERLAP;
    const depth = lowerX - 0.02 - linerX;
    trim.add(extrudeProfile([...inner, ...[...outer].reverse()], depth, 0).translate(arch.side * (linerX + depth / 2), 0, 0), C.arch);
    trim.add(sideShape(inner, arch.side * linerX, arch.side), C.arch);
  }
}

export function addShell(body: PartBin, trim: PartBin, slots: readonly StylizedWheelSlot[]): void {
  const arches = archesFor(slots);
  const wall = arches[0].wallX;
  const notches = arches.filter((a) => a.side === 1).sort((a, b) => a.z - b.z).flatMap((a) => a.hole);

  body.add(extrudeProfile(lowerProfile([]), 2 * (wall + CORE_OVERLAP), 0), C.paint);
  const width = LOWER_X - wall + LOWER_BEVEL;
  const center = (LOWER_X + wall - LOWER_BEVEL) / 2;
  for (const side of SIDES) {
    body.add(extrudeProfile(lowerProfile(notches), width, LOWER_BEVEL).translate(side * center, 0, 0), C.paint);
  }
  for (const front of [true, false]) {
    body.add(extrudeProfile(bumperProfile(front), 2 * (LOWER_X + BUMPER_PROUD), LOWER_BEVEL), C.paint);
  }
  body.add(frontBody(), 'vertex');
  body.add(extrudeProfile(upperProfile(), 2 * UPPER_X, UPPER_BEVEL, 2, SMOOTH_DEG), C.paint);
  body.add(extrudeProfile(cabinProfile(), 2 * CABIN_X, CABIN_BEVEL, 2, SMOOTH_DEG), C.paint);

  addArchHardware(body, trim, arches, LOWER_X);
}
