import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, addBox, addChamfer, mergeAll, quad, rakedPane, sideShape } from '../kit';
import { BACKING, C, GLASS_TINT } from '../passenger/materials';
import {
  CABIN_X,
  COWL,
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
const FRONT_CUT_Z = 0.56;
const REAR_CUT_Z = -0.74;

const HEAD_Y = 0.46;
const HEAD_X = 0.74;
const HEAD_W = 0.3;
const HEAD_H = 0.06;
const TAIL_X = 0.66;
const TAIL_Y = 0.6;
const TAIL_W = 0.34;
const TAIL_H = 0.11;
const MIRROR: readonly [number, number, number] = [1.02, 1.03, 0.5];

function lerpPt(a: Pt, b: Pt, t: number): Pt {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

function seam(bin: PartBin, side: number, x: number, a: Pt, b: Pt): void {
  const h = SEAM_W / 2;
  bin.add(sideShape([[a[0] - h, a[1]], [a[0] + h, a[1]], [b[0] + h, b[1]], [b[0] - h, b[1]]], side * (x + PROUD), side), C.seam);
}

function addSideGlass(trim: PartBin, glass: PartBin): void {
  const sill = (z: number): number => beltY(z) + 0.074;
  const frame: Pt[] = [[0.58, beltY(0.58) + 0.05], [0.06, 1.245], [-0.9, 1.258], [-1.08, 1.215], [-1.12, beltY(-1.12) + 0.05]];
  const panes: Pt[][] = [
    [[0.55, sill(0.55)], [0.12, 1.2], [-0.38, 1.245], [-0.38, sill(-0.38)]],
    [[-0.46, sill(-0.46)], [-0.46, 1.25], [-0.92, 1.235], [-1.04, sill(-1.04)]],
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

  const rear: readonly [Pt, Pt] = [lerpPt(REAR_GLASS_TOP, REAR_GLASS_BASE, 0.08), lerpPt(REAR_GLASS_TOP, REAR_GLASS_BASE, 0.92)];
  trim.add(rakedPane(rear[0], rear[1], 2 * (CABIN_X - 0.09), 0.02, 0.002), C.rubber);
  glass.add(rakedPane(lerpPt(rear[0], rear[1], 0.05), lerpPt(rear[0], rear[1], 0.95), 2 * (CABIN_X - 0.115), 0.012, 0.012), GLASS_TINT.rear);
}

function addFlanks(body: PartBin, trim: PartBin): void {
  for (const side of SIDES) {
    for (const z of [FRONT_CUT_Z, REAR_CUT_Z]) {
      seam(trim, side, UPPER_X, [z, shoulderY(z) + 0.04], [z, beltY(z) - 0.04]);
      seam(trim, side, LOWER_X, [z, ROCKER_Y + 0.025], [z, shoulderY(z) - 0.025]);
    }
    addBox(trim, C.skirt, [side * (LOWER_X + 0.006), (ROCKER_Y + 0.285) / 2, -0.02], [0.02, 0.095, 1.62]);

    const y = shoulderY(-0.6) + 0.09;
    addBox(trim, C.handle, [side * (UPPER_X + 0.002), y, -0.6], [0.012, 0.05, 0.18]);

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
  const z = NOSE_Z;
  for (const side of SIDES) {
    addBox(trim, C.lampHousing, [side * HEAD_X, HEAD_Y, z - 0.017], [HEAD_W + 0.05, HEAD_H + 0.05, 0.03]);
    addBox(trim, C.lens, [side * HEAD_X, HEAD_Y, z - 0.006], [HEAD_W, HEAD_H, 0.02]);
    addBox(trim, C.amber, [side * 0.96, HEAD_Y - 0.01, z - 0.04], [0.04, 0.05, 0.03]);
    addBox(trim, C.grille, [side * 0.8, 0.34, z - 0.007], [0.16, 0.08, 0.025]);
  }
  addBox(trim, C.grille, [0, 0.335, z - 0.009], [0.9, 0.095, 0.03]);
  addBox(trim, C.platePocket, [0, 0.4, z - 0.003], [0.3, 0.09, 0.02]);
  addBox(trim, C.plate, [0, 0.4, z - 0.003], [0.26, 0.065, 0.01]);
  addChamfer(trim, C.bumper, [0, 0.235, 2.2], [1.8, 0.05, 0.16], 0.015);
}

function addRear(body: PartBin, trim: PartBin): void {
  const z = TAIL_Z + 0.01;
  addBox(trim, C.lampHousing, [0, TAIL_Y, z + 0.02], [1.88, TAIL_H + 0.04, 0.04]);
  for (const side of SIDES) {
    addBox(trim, C.tailRed, [side * TAIL_X, TAIL_Y, z - 0.002], [TAIL_W, TAIL_H, 0.012]);
    addBox(trim, C.tailRed, [side * 0.28, TAIL_Y, z - 0.002], [0.2, TAIL_H * 0.7, 0.012]);
    addBox(trim, C.lens, [side * 0.86, 0.44, z - 0.002], [0.12, 0.04, 0.012]);
  }
  addBox(trim, C.platePocket, [0, 0.46, z + 0.004], [0.5, 0.13, 0.02]);
  addBox(trim, C.plate, [0, 0.46, z - 0.003], [0.44, 0.1, 0.01]);
  for (const x of [0.5, 0.64]) addBox(trim, C.steel, [x, 0.3, z + 0.04], [0.08, 0.08, 0.08]);
  addChamfer(trim, C.bumper, [0, 0.27, -2.2], [1.7, 0.1, 0.16], 0.02);
  addChamfer(body, C.paint, [0, 1.06, -2.14], [1.3, 0.03, 0.22], 0.01);
  for (const side of SIDES) addChamfer(body, C.paint, [side * 0.66, 1.0, -2.14], [0.03, 0.14, 0.2], 0.008);
}

export function addTrim(body: PartBin, trim: PartBin, glass: PartBin): void {
  addSideGlass(trim, glass);
  addScreens(trim, glass);
  addFlanks(body, trim);
  addFront(trim);
  addRear(body, trim);
}

export function headOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.map((side) => quad(HEAD_W, HEAD_H, side * HEAD_X, HEAD_Y, NOSE_Z + 0.002, 1))));
}

export function tailOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.map((side) => quad(TAIL_W, TAIL_H, side * TAIL_X, TAIL_Y, TAIL_Z - 0.002, -1))));
}

export function reverseOverlay(): THREE.BufferGeometry {
  return sculpt(mergeAll(SIDES.map((side) => quad(0.12, 0.04, side * 0.86, 0.44, TAIL_Z - 0.002, -1))));
}

export function blinkerGeometry(side: number): THREE.BufferGeometry {
  return sculpt(mergeAll([
    quad(0.04, 0.05, side * 0.96, HEAD_Y - 0.01, NOSE_Z - 0.024, 1),
    quad(0.2, TAIL_H * 0.7, side * 0.28, TAIL_Y, TAIL_Z - 0.002, -1),
    new THREE.PlaneGeometry(0.05, 0.014).toNonIndexed().rotateY((side * Math.PI) / 2).translate(side * (MIRROR[0] + 0.057), MIRROR[1], MIRROR[2]),
  ]));
}
