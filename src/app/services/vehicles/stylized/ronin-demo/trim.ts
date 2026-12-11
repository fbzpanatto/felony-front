import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, addBox, addChamfer, mergeAll, quad, rakedPane, sideShape } from '../kit';
import { BACKING, C, GLASS_TINT } from '../passenger/materials';
import {
  CABIN_X,
  COWL,
  FACE_FRONT_Z,
  LOWER_X,
  NOSE_Z,
  REAR_GLASS_BASE,
  REAR_GLASS_TOP,
  ROCKER_Y,
  ROOF_FRONT,
  TAIL_Z,
  UPPER_X,
  beltY,
  hoodLine,
  sculpt,
  shoulderY,
} from './shell';

const SEAM_W = 0.012;
const PROUD = 0.003;
const FRONT_CUT_Z = 0.72;
const MID_CUT_Z = -0.45;
const REAR_CUT_Z = -0.95;
const GLASS_TOP = 1.393;
const FRAME_TOP = 1.415;

const HEAD_Y = 0.772;
const HEAD_LENS: readonly (readonly [number, number, number])[] = [[0.79, 0.2, 0.062], [0.585, 0.15, 0.05]];
const HEAD_AMBER_X = 0.925;
const TAIL_X = 0.7;
const TAIL_Y = 0.945;
const TAIL_W = 0.46;
const TAIL_H = 0.125;
const REVERSE_X = 0.53;
const REVERSE_Y = 0.91;
const MIRROR: readonly [number, number, number] = [1.08, 1.085, 0.88];

function lerpPt(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function onSide(bin: PartBin, color: number, side: number, x: number, proud: number, z0: number, z1: number, y0: number, y1: number): void {
  const thick = proud + 0.01;
  addBox(bin, color, [side * (x + proud - thick / 2), (y0 + y1) / 2, (z0 + z1) / 2], [thick, y1 - y0, z1 - z0]);
}

function seam(bin: PartBin, side: number, x: number, a: Pt, b: Pt): void {
  const h = SEAM_W / 2;
  bin.add(sideShape([[a[0] - h, a[1]], [a[0] + h, a[1]], [b[0] + h, b[1]], [b[0] - h, b[1]]], side * (x + PROUD), side), C.seam);
}

function addSideGlass(trim: PartBin, glass: PartBin): void {
  const sill = (z: number): number => beltY(z) + 0.074;
  const frame: Pt[] = [[0.88, beltY(0.88) + 0.054], [0.33, FRAME_TOP], [-1.0, FRAME_TOP - 0.003], [-1.45, beltY(-1.45) + 0.054]];
  const panes: Pt[][] = [
    [[0.835, sill(0.835)], [0.31, GLASS_TOP], [-0.4, GLASS_TOP], [-0.4, sill(-0.4)]],
    [[-0.5, sill(-0.5)], [-0.5, GLASS_TOP], [-0.88, GLASS_TOP], [-0.88, sill(-0.88)]],
    [[-0.96, sill(-0.96)], [-0.96, GLASS_TOP], [-1.0, GLASS_TOP - 0.003], [-1.42, sill(-1.42)]],
  ];
  for (const side of SIDES) {
    trim.add(sideShape(frame, side * (CABIN_X + PROUD), side), C.pillar);
    for (const pane of panes) glass.add(sideShape(pane, side * (CABIN_X + 2 * PROUD), side), GLASS_TINT.side);
  }
}

function addScreens(trim: PartBin, glass: PartBin): void {
  const base: Pt = [COWL[0] - 0.01, COWL[1] - 0.01];
  const front: readonly [Pt, Pt] = [lerpPt(base, ROOF_FRONT, 0.1), lerpPt(base, ROOF_FRONT, 0.93)];
  trim.add(rakedPane(front[0], front[1], 2 * (CABIN_X - 0.075), 0.02, 0.002), C.rubber);
  glass.add(rakedPane(lerpPt(front[0], front[1], 0.04), lerpPt(front[0], front[1], 0.96), 2 * (CABIN_X - 0.1), 0.012, 0.012), GLASS_TINT.screen);
  trim.add(rakedPane([COWL[0] + 0.05, COWL[1] - 0.008], [COWL[0] - 0.04, COWL[1] + 0.012], 2 * (UPPER_X - 0.12), 0.03, 0.006), C.rubber);

  const rear: readonly [Pt, Pt] = [lerpPt(REAR_GLASS_TOP, REAR_GLASS_BASE, 0.1), lerpPt(REAR_GLASS_TOP, REAR_GLASS_BASE, 0.9)];
  trim.add(rakedPane(rear[0], rear[1], 2 * (CABIN_X - 0.09), 0.02, 0.002), C.rubber);
  glass.add(rakedPane(lerpPt(rear[0], rear[1], 0.05), lerpPt(rear[0], rear[1], 0.95), 2 * (CABIN_X - 0.115), 0.012, 0.012), GLASS_TINT.rear);
  addBox(trim, C.tailRed, [0, 1.425, -1.3], [0.4, 0.012, 0.012]);
  addChamfer(trim, BACKING.interior, [0, 1.497, -0.8], [0.04, 0.04, 0.14], 0.012);
}

function addFlanks(body: PartBin, trim: PartBin): void {
  for (const side of SIDES) {
    for (const z of [FRONT_CUT_Z, MID_CUT_Z, REAR_CUT_Z]) {
      seam(trim, side, UPPER_X, [z, shoulderY(z) + 0.04], [z, beltY(z) - 0.04]);
    }
    seam(trim, side, LOWER_X, [FRONT_CUT_Z, ROCKER_Y + 0.025], [FRONT_CUT_Z, shoulderY(FRONT_CUT_Z) - 0.025]);
    seam(trim, side, LOWER_X, [MID_CUT_Z, ROCKER_Y + 0.025], [MID_CUT_Z, shoulderY(MID_CUT_Z) - 0.025]);
    seam(trim, side, LOWER_X, [-0.97, 0.45], [REAR_CUT_Z, shoulderY(REAR_CUT_Z) - 0.025]);
    seam(trim, side, LOWER_X, [-0.97, ROCKER_Y + 0.025], [-0.97, 0.45]);
    onSide(trim, C.skirt, side, LOWER_X, 0.006, -0.95, 0.75, ROCKER_Y, 0.285);

    for (const z of [-0.3, -1.05]) {
      const y = shoulderY(z) + 0.085;
      onSide(trim, C.handle, side, UPPER_X, 0.002, z - 0.1, z + 0.1, y - 0.026, y + 0.026);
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
  addBox(trim, C.grille, [0, HEAD_Y + 0.012, z - 0.01], [0.92, 0.075, 0.05]);
  for (const y of [HEAD_Y + 0.03, HEAD_Y + 0.004]) addBox(trim, C.chrome, [0, y, z + 0.008], [0.88, 0.007, 0.02]);
  addBox(trim, C.drl, [0, HEAD_Y - 0.036, z + 0.008], [0.9, 0.01, 0.02]);
  for (const side of SIDES) {
    addBox(trim, C.lampHousing, [side * 0.7, HEAD_Y, z - 0.007], [0.5, 0.11, 0.05]);
    for (const [x, w, h] of HEAD_LENS) addBox(trim, C.lens, [side * x, HEAD_Y + 0.012, z + 0.008], [w, h, 0.03]);
    addBox(trim, C.drl, [side * 0.7, HEAD_Y - 0.04, z + 0.011], [0.46, 0.012, 0.03]);
    addBox(trim, C.amber, [side * HEAD_AMBER_X, HEAD_Y + 0.012, z + 0.008], [0.035, 0.062, 0.03]);
    addBox(trim, C.grille, [side * 0.8, 0.4, NOSE_Z - 0.007], [0.2, 0.1, 0.025]);
    addBox(trim, C.lens, [side * 0.8, 0.4, NOSE_Z + 0.001], [0.08, 0.035, 0.015]);
  }
  addBox(trim, C.grille, [0, 0.4, NOSE_Z - 0.009], [1.1, 0.12, 0.03]);
  for (const y of [0.375, 0.425]) addBox(trim, C.slat, [0, y, NOSE_Z + 0.003], [1.02, 0.012, 0.012]);
  addBox(trim, C.platePocket, [0, 0.535, NOSE_Z - 0.003], [0.5, 0.13, 0.02]);
  addBox(trim, C.plate, [0, 0.535, NOSE_Z + 0.005], [0.44, 0.095, 0.012]);
  addChamfer(trim, C.bumper, [0, 0.235, 2.13], [1.7, 0.05, 0.16], 0.015);
}

function addRear(trim: PartBin): void {
  for (const side of SIDES) {
    addBox(trim, C.lampHousing, [side * TAIL_X, TAIL_Y, -2.185], [0.5, 0.16, 0.04]);
    addBox(trim, C.tailRed, [side * TAIL_X, TAIL_Y, -2.206], [TAIL_W, TAIL_H, 0.012]);
    addBox(trim, C.lampHousing, [side * TAIL_X, TAIL_Y - 0.005, -2.209], [TAIL_W, 0.012, 0.012]);
    addBox(trim, C.lens, [side * REVERSE_X, REVERSE_Y, -2.21], [0.09, 0.04, 0.012]);
    addBox(trim, C.tailRed, [side * 0.78, 0.43, TAIL_Z - 0.001], [0.16, 0.03, 0.01]);
  }
  addBox(trim, C.platePocket, [0, 0.56, TAIL_Z + 0.004], [0.54, 0.15, 0.02]);
  addBox(trim, C.plate, [0, 0.56, TAIL_Z - 0.003], [0.44, 0.1, 0.01]);
  addChamfer(trim, C.bumper, [0, 0.27, -2.15], [1.6, 0.1, 0.16], 0.02);
}

function addWing(body: PartBin, trim: PartBin): void {
  for (const side of SIDES) addBox(trim, C.pillar, [side * 0.7, 1.12, -2.04], [0.04, 0.2, 0.1]);
  addChamfer(body, C.paint, [0, 1.235, -2.04], [1.85, 0.035, 0.3], 0.012);
}

export function addTrim(body: PartBin, trim: PartBin, glass: PartBin): void {
  addWing(body, trim);
  addSideGlass(trim, glass);
  addScreens(trim, glass);
  addFlanks(body, trim);
  addFront(trim);
  addRear(trim);
}

export function headOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.flatMap((side) => HEAD_LENS.map(([x, w, h]) => quad(w, h, side * x, HEAD_Y + 0.012, FACE_FRONT_Z + 0.026, 1)))));
}

export function tailOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.map((side) => quad(TAIL_W, TAIL_H * 0.42, side * TAIL_X, TAIL_Y + TAIL_H * 0.27, -2.215, -1))));
}

export function reverseOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.map((side) => quad(0.09, 0.04, side * REVERSE_X, REVERSE_Y, -2.219, -1))));
}

export function blinkerGeometry(side: number): THREE.BufferGeometry {
  return sculpt(mergeAll([
    quad(0.035, 0.062, side * HEAD_AMBER_X, HEAD_Y + 0.012, FACE_FRONT_Z + 0.026, 1),
    quad(0.07, TAIL_H * 0.42, side * (TAIL_X + TAIL_W / 2 - 0.035), TAIL_Y - TAIL_H * 0.27, -2.217, -1),
    new THREE.PlaneGeometry(0.05, 0.014).toNonIndexed().rotateY((side * Math.PI) / 2).translate(side * (MIRROR[0] + 0.057), MIRROR[1], MIRROR[2]),
  ]));
}
