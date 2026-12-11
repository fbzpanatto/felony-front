import * as THREE from 'three';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { Carve, PartBin, bezierArchProfiles, cubicSamples, extrudeProfile, quadSamples, sideShape } from '../kit';
import { C } from '../passenger/materials';

export const WHEEL_TUCK = 0.2;
export const STEER_MAX = 0.54;

export const HALF = 2.25;
export const ROCKER_Y = 0.205;
export const ROOF_Y = 1.505;
export const COWL: Pt = [1.08, 0.97];
export const ROOF_FRONT: Pt = [0.33, 1.475];
export const ROOF_REAR: Pt = [-0.95, 1.475];
export const REAR_GLASS_TOP: Pt = [-1.2, 1.44];
export const REAR_GLASS_BASE: Pt = [-2.06, 1.06];
export const NOSE_Z = 2.235;
export const TAIL_Z = -2.24;
export const FACE_FRONT_Z = 2.182;
export const FACE_REAR_Z = -2.195;

export const LOWER_X = 1.07;
export const UPPER_X = 1.07;
export const CABIN_X = 1.0;

const LOWER_BEVEL = 0.02;
const UPPER_BEVEL = 0.035;
const CABIN_BEVEL = 0.06;
const SMOOTH_DEG = 32;

const SILL_SCALE = 0.99;
const ROOF_SCALE = 0.83;
const FRONT_TAPER_Z = 1.6;
const FRONT_TAPER = 0.22;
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
  return COWL[1] + 0.013 * (COWL[0] - z);
}

export function shoulderY(z: number): number {
  return z > 1.3 ? 0.78 - (z - 1.3) * 0.16 : 0.78 + (1.3 - z) * 0.015;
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
  return section * planScale(z);
}

const EPS = 1e-3;
const STRETCH = 0.15;
const SQUASH_FROM = 0.9;
const SQUASH = (1.365 - SQUASH_FROM) / (ROOF_Y - SQUASH_FROM);

function warpZ(z: number): number {
  return z + Math.sign(z) * STRETCH * THREE.MathUtils.smoothstep(Math.abs(z), 1.85, 2.25);
}

function warpY(y: number): number {
  return y > SQUASH_FROM ? SQUASH_FROM + (y - SQUASH_FROM) * SQUASH : y;
}

export const sculpt: Carve = (geo) => {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const f = widthScale(y, z);
    pos.setX(i, x * f);
    if (!nor) continue;
    const fy = (widthScale(y + EPS, z) - widthScale(y - EPS, z)) / (2 * EPS);
    const fz = (widthScale(y, z + EPS) - widthScale(y, z - EPS)) / (2 * EPS);
    const nx = nor.getX(i);
    const ax = nx / f, ay = nor.getY(i) - (nx * x * fy) / f, az = nor.getZ(i) - (nx * x * fz) / f;
    const len = Math.hypot(ax, ay, az) || 1;
    const dz = (warpZ(z + EPS) - warpZ(z - EPS)) / (2 * EPS);
    const dy = y > SQUASH_FROM ? SQUASH : 1;
    const bx = ax / len, by = ay / len / dy, bz = az / len / dz;
    const bl = Math.hypot(bx, by, bz) || 1;
    nor.setXYZ(i, bx / bl, by / bl, bz / bl);
    pos.setY(i, warpY(y));
    pos.setZ(i, warpZ(z));
  }
  pos.needsUpdate = true;
  return geo;
};

/** The triangulator drops collinear outline points, and the flank would lose the vertices the taper bends on: stations alternate a hair off the line. */
function stations(line: (z: number) => number, zs: readonly number[], off: number): Pt[] {
  return zs.map((z, i): Pt => [z, line(z) + off + (i % 2 === 0 ? 0.002 : 0)]);
}

export interface RoninArch {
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

export function archesFor(slots: readonly StylizedWheelSlot[]): RoninArch[] {
  const wall = wallX(slots);
  return slots.map((slot): RoninArch => {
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
  const chin: Pt = [2.16, 0.25];
  return [
    [-2.17, 0.24],
    [-1.95, ROCKER_Y],
    ...notches,
    sill,
    ...quadSamples(sill, [2.0, ROCKER_Y], chin, 3),
    [NOSE_Z - BUMPER_INSET, 0.33],
    [NOSE_Z - BUMPER_INSET, 0.62],
    [2.185, shoulderY(2.185) + 0.01],
    ...stations(shoulderY, [...FRONT_STATIONS].reverse(), 0.01),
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
    const chin: Pt = [2.165, 0.246];
    return [
      sill,
      ...quadSamples(sill, [2.0, ROCKER_Y - 0.004], chin, 3),
      [NOSE_Z, 0.33],
      [NOSE_Z, 0.62],
      ...[2.19, 2.05, 1.85, 1.8].map(top),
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

export function hoodLine(): Pt[] {
  const lip: Pt = [2.15, 0.78];
  return [lip, ...cubicSamples(lip, [1.85, 0.845], [1.45, 0.93], COWL, 6)];
}

function upperProfile(): Pt[] {
  return [
    [-2.2, shoulderY(-2.2) - 0.005],
    ...stations(shoulderY, [...REAR_STATIONS].reverse(), -0.005),
    ...stations(shoulderY, FRONT_STATIONS, -0.005),
    [2.19, shoulderY(2.19) - 0.005],
    [2.175, 0.76],
    ...hoodLine(),
    ...stations(beltY, REAR_STATIONS.slice(0, 2), 0),
    [-2.14, beltY(-2.14)],
    [-2.185, 0.99],
    [-2.2, 0.9],
  ];
}

export function cabinProfile(): Pt[] {
  const peak: Pt = [-0.35, ROOF_Y];
  return [
    [-2.07, 1.03],
    ...stations(beltY, [...REAR_STATIONS.slice(0, 2)].reverse(), -0.012),
    [COWL[0] - 0.01, COWL[1] - 0.01],
    ROOF_FRONT,
    ...quadSamples(ROOF_FRONT, [0.1, ROOF_Y + 0.005], peak, 4),
    ...quadSamples(peak, [-1.0, ROOF_Y + 0.007], ROOF_REAR, 4),
    REAR_GLASS_TOP,
    REAR_GLASS_BASE,
  ];
}

export function addArchHardware(body: PartBin, trim: PartBin, arches: readonly RoninArch[], lowerX: number): void {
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
  body.add(extrudeProfile(upperProfile(), 2 * UPPER_X, UPPER_BEVEL, 2, SMOOTH_DEG), C.paint);
  body.add(extrudeProfile(cabinProfile(), 2 * CABIN_X, CABIN_BEVEL, 2, SMOOTH_DEG), C.paint);

  addArchHardware(body, trim, arches, LOWER_X);
}
