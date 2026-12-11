import * as THREE from 'three';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { Carve, PartBin, addBox, addChamfer, cubicSamples, extrudeProfile, mergeAll, quad, quadSamples, rakedPane, sideShape } from '../kit';
import { BACKING, C, GLASS_TINT } from '../passenger/materials';
import { HatchArch, addArchHardware, archesFor } from '../hatch/shell';

export const WHEEL_TUCK = 0.235;
export const ROCKER_Y = 0.205;

const HALF = 2.475;
const NOSE_Z = 2.465;
const TAIL_Z = -2.455;
const FACE_FRONT_Z = 2.412;
const FACE_REAR_Z = -2.43;
const LOWER_X = 1.055;
const UPPER_X = 1.07;
const CABIN_X = 1.03;
const ROOF_Y = 1.46;
const COWL: Pt = [1.15, 1.0];
const ROOF_FRONT: Pt = [0.42, 1.43];
const ROOF_REAR: Pt = [-0.95, 1.43];
const REAR_GLASS_TOP: Pt = [-1.2, 1.41];
const REAR_GLASS_BASE: Pt = [-1.65, 1.04];

const LOWER_BEVEL = 0.02;
const UPPER_BEVEL = 0.035;
const CABIN_BEVEL = 0.06;
const SMOOTH_DEG = 32;
const CORE_OVERLAP = 0.004;
const BUMPER_INSET = 0.007;
const BUMPER_PROUD = 0.005;
const SEAM_W = 0.012;
const PROUD = 0.003;
const GLASS_TOP = 1.372;
const FRAME_TOP = 1.394;
const SILL_SCALE = 0.972;
const ROOF_SCALE = 0.84;
const FRONT_TAPER_Z = 1.8;
const REAR_TAPER_Z = 1.95;
const FRONT_STATIONS: readonly number[] = [1.8, 2.05, 2.3];
const REAR_STATIONS: readonly number[] = [-1.95, -2.15, -2.35];
const HEAD_Y = 0.77;
const HEAD_LENS: readonly (readonly [number, number, number])[] = [[0.86, 0.22, 0.062], [0.63, 0.16, 0.05]];
const HEAD_AMBER_X = 1.0;
const TAIL_X = 0.78;
const TAIL_Y = 0.94;
const TAIL_W = 0.5;
const TAIL_H = 0.125;
const MIRROR: readonly [number, number, number] = [1.085, 1.085, 0.95];

const beltY = (z: number): number => COWL[1] + 0.013 * (COWL[0] - z);
const shoulderY = (z: number): number => (z > 1.4 ? 0.8 - (z - 1.4) * 0.11 : 0.8 + (1.4 - z) * 0.015);
const lerpPt = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function planScale(z: number): number {
  const front = THREE.MathUtils.clamp((z - FRONT_TAPER_Z) / (HALF - FRONT_TAPER_Z), 0, 1);
  const rear = THREE.MathUtils.clamp((-z - REAR_TAPER_Z) / (HALF - REAR_TAPER_Z), 0, 1);
  return 1 - 0.2 * front * front - 0.1 * rear * rear;
}

/** Half-width scale of the section: widest on the shoulder line, tucked at the sill, leaning in to the roof, narrowed at both ends. */
function widthScale(y: number, z: number): number {
  const ys = shoulderY(z);
  const section = y <= ys
    ? SILL_SCALE + (1 - SILL_SCALE) * THREE.MathUtils.clamp((y - ROCKER_Y) / (ys - ROCKER_Y), 0, 1)
    : 1 - (1 - ROOF_SCALE) * THREE.MathUtils.clamp((y - ys) / (ROOF_Y - ys), 0, 1);
  return section * planScale(z);
}

const EPS = 1e-3;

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
    nor.setXYZ(i, ax / len, ay / len, az / len);
  }
  pos.needsUpdate = true;
  return geo;
};

/** The triangulator drops collinear outline points: stations alternate a hair off the line so the taper can bend there. */
function stations(line: (z: number) => number, zs: readonly number[], off: number): Pt[] {
  return zs.map((z, i): Pt => [z, line(z) + off + (i % 2 === 0 ? 0.002 : 0)]);
}

export function sedanArches(slots: readonly StylizedWheelSlot[]): HatchArch[] {
  return archesFor(slots);
}

function lowerProfile(notches: readonly Pt[]): Pt[] {
  const sill: Pt = [1.97, ROCKER_Y];
  return [
    [-2.46, 0.24],
    [-2.15, ROCKER_Y],
    ...notches,
    sill,
    ...quadSamples(sill, [2.2, ROCKER_Y], [2.42, 0.25], 3),
    [NOSE_Z - BUMPER_INSET, 0.33],
    [NOSE_Z - BUMPER_INSET, 0.62],
    [2.44, shoulderY(2.44) + 0.01],
    ...stations(shoulderY, [...FRONT_STATIONS].reverse(), 0.01),
    ...stations(shoulderY, REAR_STATIONS, 0.01),
    [-2.45, shoulderY(-2.45) + 0.01],
    [-2.46, 0.8],
    [TAIL_Z + BUMPER_INSET, 0.66],
    [TAIL_Z + BUMPER_INSET, 0.36],
  ];
}

/** One skin across each end: the core and the flank slabs meet on a line there, which would show as a seam. */
function bumperProfile(front: boolean): Pt[] {
  const top = (z: number, i: number): Pt => [z, shoulderY(z) + 0.012 + (i % 2 === 0 ? 0.002 : 0)];
  if (front) {
    const sill: Pt = [2.0, ROCKER_Y - 0.004];
    return [
      sill,
      ...quadSamples(sill, [2.2, ROCKER_Y - 0.004], [2.42, 0.246], 3),
      [NOSE_Z, 0.33],
      [NOSE_Z, 0.62],
      ...[2.44, 2.3, 2.05, 2.0].map(top),
    ];
  }
  return [
    ...[-2.2, -2.35, -2.45].map(top),
    [-2.46, 0.8],
    [TAIL_Z, 0.66],
    [TAIL_Z, 0.36],
    [-2.43, 0.236],
    [-2.2, ROCKER_Y - 0.004],
  ];
}

function hoodLine(): Pt[] {
  const lip: Pt = [2.4, 0.865];
  return [lip, ...cubicSamples(lip, [2.05, 0.935], [1.6, 0.99], COWL, 6)];
}

function upperProfile(): Pt[] {
  return [
    [-2.45, shoulderY(-2.45) - 0.005],
    ...stations(shoulderY, [...REAR_STATIONS].reverse(), -0.005),
    ...stations(shoulderY, FRONT_STATIONS, -0.005),
    [2.44, shoulderY(2.44) - 0.005],
    [2.425, 0.845],
    ...hoodLine(),
    [-1.9, beltY(-1.9)],
    [-2.15, beltY(-2.15)],
    [-2.4, beltY(-2.4)],
    [-2.44, 1.0],
    [-2.45, 0.9],
  ];
}

function cabinProfile(): Pt[] {
  const peak: Pt = [-0.25, ROOF_Y];
  return [
    [-1.72, 1.03],
    [COWL[0] - 0.01, COWL[1] - 0.01],
    ROOF_FRONT,
    ...quadSamples(ROOF_FRONT, [0.1, ROOF_Y + 0.005], peak, 4),
    ...quadSamples(peak, [-0.7, ROOF_Y + 0.007], ROOF_REAR, 4),
    REAR_GLASS_TOP,
    REAR_GLASS_BASE,
  ];
}

function addShell(body: PartBin, trim: PartBin, slots: readonly StylizedWheelSlot[]): void {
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

function seam(bin: PartBin, side: number, x: number, a: Pt, b: Pt): void {
  const h = SEAM_W / 2;
  bin.add(sideShape([[a[0] - h, a[1]], [a[0] + h, a[1]], [b[0] + h, b[1]], [b[0] - h, b[1]]], side * (x + PROUD), side), C.seam);
}

function addGreenhouse(trim: PartBin, glass: PartBin): void {
  const sill = (z: number): number => beltY(z) + 0.074;
  const frame: Pt[] = [[1.0, beltY(1.0) + 0.054], [0.42, FRAME_TOP], [-1.0, FRAME_TOP - 0.003], [-1.6, beltY(-1.6) + 0.054]];
  const panes: Pt[][] = [
    [[0.96, sill(0.96)], [0.4, GLASS_TOP], [-0.3, GLASS_TOP], [-0.3, sill(-0.3)]],
    [[-0.4, sill(-0.4)], [-0.4, GLASS_TOP], [-1.0, GLASS_TOP - 0.003], [-1.55, sill(-1.55)]],
  ];
  for (const side of SIDES) {
    trim.add(sideShape(frame, side * (CABIN_X + PROUD), side), C.pillar);
    for (const pane of panes) glass.add(sideShape(pane, side * (CABIN_X + 2 * PROUD), side), GLASS_TINT.side);
  }

  const base: Pt = [COWL[0] - 0.01, COWL[1] - 0.01];
  const front: readonly [Pt, Pt] = [lerpPt(base, ROOF_FRONT, 0.1), lerpPt(base, ROOF_FRONT, 0.93)];
  trim.add(rakedPane(front[0], front[1], 2 * (CABIN_X - 0.075), 0.02, 0.002), C.rubber);
  glass.add(rakedPane(lerpPt(front[0], front[1], 0.04), lerpPt(front[0], front[1], 0.96), 2 * (CABIN_X - 0.1), 0.012, 0.012), GLASS_TINT.screen);
  trim.add(rakedPane([COWL[0] + 0.05, COWL[1] - 0.008], [COWL[0] - 0.04, COWL[1] + 0.012], 2 * (UPPER_X - 0.12), 0.03, 0.006), C.rubber);

  const rear: readonly [Pt, Pt] = [lerpPt(REAR_GLASS_TOP, REAR_GLASS_BASE, 0.1), lerpPt(REAR_GLASS_TOP, REAR_GLASS_BASE, 0.9)];
  trim.add(rakedPane(rear[0], rear[1], 2 * (CABIN_X - 0.09), 0.02, 0.002), C.rubber);
  glass.add(rakedPane(lerpPt(rear[0], rear[1], 0.05), lerpPt(rear[0], rear[1], 0.95), 2 * (CABIN_X - 0.115), 0.012, 0.012), GLASS_TINT.rear);
  addChamfer(trim, BACKING.interior, [0, 1.455, -0.5], [0.04, 0.04, 0.14], 0.012);
}

function addFlanks(body: PartBin, trim: PartBin): void {
  for (const side of SIDES) {
    for (const z of [0.95, -0.25, -1.3]) seam(trim, side, UPPER_X, [z, shoulderY(z) + 0.04], [z, beltY(z) - 0.04]);
    for (const z of [0.95, -0.25]) seam(trim, side, LOWER_X, [z, ROCKER_Y + 0.025], [z, shoulderY(z) - 0.025]);
    addBox(trim, C.skirt, [side * (LOWER_X + 0.003), (ROCKER_Y + 0.285) / 2, -0.15], [0.026, 0.08, 1.7]);
    for (const z of [-0.05, -1.15]) {
      const y = shoulderY(z) + 0.085;
      addBox(trim, C.handle, [side * (UPPER_X + 0.001), y, z], [0.014, 0.052, 0.2]);
      addChamfer(body, C.paint, [side * (UPPER_X + 0.012), y, z], [0.028, 0.028, 0.16], 0.008);
    }
    const hood = hoodLine();
    for (let i = 1; i < hood.length; i++) {
      trim.add(rakedPane(hood[i], hood[i - 1], SEAM_W, 0.01, 0.001).translate(side * (UPPER_X - 0.11), 0, 0), C.seam);
    }
    addChamfer(body, C.paint, [side * MIRROR[0], MIRROR[1], MIRROR[2]], [0.11, 0.075, 0.07], 0.02);
    addBox(trim, C.pillar, [side * (MIRROR[0] - 0.05), MIRROR[1] - 0.025, MIRROR[2]], [0.05, 0.03, 0.05]);
    addBox(trim, C.mirrorFace, [side * MIRROR[0], MIRROR[1], MIRROR[2] - 0.038], [0.085, 0.05, 0.008]);
  }
}

function addFront(trim: PartBin): void {
  const z = FACE_FRONT_Z;
  addBox(trim, C.grille, [0, HEAD_Y + 0.012, z - 0.01], [0.9, 0.09, 0.05]);
  for (const y of [HEAD_Y + 0.03, HEAD_Y + 0.004]) addBox(trim, C.chrome, [0, y, z + 0.008], [0.86, 0.007, 0.02]);
  for (const side of SIDES) {
    addBox(trim, C.lampHousing, [side * 0.76, HEAD_Y, z - 0.007], [0.54, 0.11, 0.05]);
    for (const [x, w, h] of HEAD_LENS) addBox(trim, C.lens, [side * x, HEAD_Y + 0.012, z + 0.008], [w, h, 0.03]);
    addBox(trim, C.drl, [side * 0.76, HEAD_Y - 0.04, z + 0.011], [0.5, 0.012, 0.03]);
    addBox(trim, C.amber, [side * HEAD_AMBER_X, HEAD_Y + 0.012, z + 0.008], [0.035, 0.062, 0.03]);
  }
  addBox(trim, C.grille, [0, 0.4, NOSE_Z - 0.009], [1.3, 0.12, 0.03]);
  for (const y of [0.375, 0.425]) addBox(trim, C.slat, [0, y, NOSE_Z + 0.003], [1.2, 0.012, 0.012]);
  addBox(trim, C.platePocket, [0, 0.535, NOSE_Z - 0.003], [0.5, 0.13, 0.02]);
  addBox(trim, C.plate, [0, 0.535, NOSE_Z - 0.003], [0.44, 0.095, 0.012]);
  addChamfer(trim, C.bumper, [0, 0.235, 2.38], [1.9, 0.05, 0.16], 0.015);
}

function addRear(trim: PartBin): void {
  for (const side of SIDES) {
    addBox(trim, C.lampHousing, [side * TAIL_X, TAIL_Y, FACE_REAR_Z + 0.006], [0.54, 0.16, 0.04]);
    addBox(trim, C.tailRed, [side * TAIL_X, TAIL_Y, FACE_REAR_Z - 0.015], [TAIL_W, TAIL_H, 0.012]);
  }
  addBox(trim, C.platePocket, [0, 0.56, TAIL_Z + 0.004], [0.54, 0.15, 0.02]);
  addBox(trim, C.plate, [0, 0.56, TAIL_Z - 0.003], [0.44, 0.1, 0.01]);
  addChamfer(trim, C.bumper, [0, 0.27, -2.39], [1.8, 0.1, 0.16], 0.02);
}

export function addSedan(body: PartBin, trim: PartBin, glass: PartBin, slots: readonly StylizedWheelSlot[]): void {
  addShell(body, trim, slots);
  addGreenhouse(trim, glass);
  addFlanks(body, trim);
  addFront(trim);
  addRear(trim);
}

export function headOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.flatMap((side) => HEAD_LENS.map(([x, w, h]) => quad(w, h, side * x, HEAD_Y + 0.012, FACE_FRONT_Z + 0.026, 1)))));
}

export function tailOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.map((side) => quad(TAIL_W, TAIL_H * 0.42, side * TAIL_X, TAIL_Y + TAIL_H * 0.27, FACE_REAR_Z - 0.022, -1))));
}

export function reverseOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.map((side) => quad(0.09, 0.04, side * 0.58, 0.91, FACE_REAR_Z - 0.024, -1))));
}

export function blinkerGeometry(side: number): THREE.BufferGeometry {
  return sculpt(mergeAll([
    quad(0.035, 0.062, side * HEAD_AMBER_X, HEAD_Y + 0.012, FACE_FRONT_Z + 0.026, 1),
    quad(0.07, TAIL_H * 0.42, side * (TAIL_X + TAIL_W / 2 - 0.035), TAIL_Y - TAIL_H * 0.27, FACE_REAR_Z - 0.022, -1),
    new THREE.PlaneGeometry(0.05, 0.014).toNonIndexed().rotateY((side * Math.PI) / 2).translate(side * (MIRROR[0] + 0.057), MIRROR[1], MIRROR[2]),
  ]));
}
