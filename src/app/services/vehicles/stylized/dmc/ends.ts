import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, mergeAll } from '../kit';
import { C } from '../passenger/materials';
import { CapFrame } from '../passenger/cap';
import { addCentre, addPatch, overlayOf } from '../passenger/patch';
import { FACE, faceCircle, faceRect } from '../classic/faces';
import { classicFrame } from '../classic/shell';
import { BODY_BEVEL, Dims } from './dims';
import { FRONT_BUMPER, FRONT_CAP, REAR_BUMPER, REAR_CAP } from './body';
import { bumperSurface } from '../passenger/bumper';

function frame(d: Dims): CapFrame {
  return classicFrame(d, BODY_BEVEL);
}

const HEAD_BEZEL = faceRect(0.505, 0.665, -0.83, 0.83, 0.03);
const HEAD_A = faceRect(0.535, 0.640, 0.30, 0.47, 0.018);
const HEAD_B = faceRect(0.535, 0.640, 0.49, 0.66, 0.018);
const HEAD_INDICATOR = faceRect(0.535, 0.640, 0.69, 0.80, 0.014);
const FRONT_SLOT = faceRect(0.365, 0.455, -0.62, 0.62, 0.025);

const TAIL_BEZEL = faceRect(0.555, 0.725, -0.86, 0.86, 0.028);
const TAIL_RED = faceRect(0.585, 0.700, 0.42, 0.645, 0.014);
const TAIL_AMBER = faceRect(0.585, 0.700, 0.665, 0.805, 0.012);
const TAIL_REVERSE = faceRect(0.600, 0.685, 0.20, 0.29, 0.010);
const PLATE_POCKET = faceRect(0.365, 0.505, -0.245, 0.245, 0.020);
const PLATE = faceRect(0.382, 0.490, -0.215, 0.215, 0.014);

export function addNose(trim: PartBin, d: Dims): void {
  const f = frame(d);
  const front = FRONT_CAP(d);
  addCentre(trim, f, front, HEAD_BEZEL, FACE.housing, C.lampHousing);
  for (const side of SIDES) {
    addCentre(trim, f, front, HEAD_A.map(([y, x]): Pt => [y, side * x]), FACE.lens, C.lens);
    addCentre(trim, f, front, HEAD_B.map(([y, x]): Pt => [y, side * x]), FACE.lens, C.lens);
    addCentre(trim, f, front, HEAD_INDICATOR.map(([y, x]): Pt => [y, side * x]), FACE.lens, C.amber);
  }
  addCentre(trim, f, front, FRONT_SLOT, FACE.grille, C.grille);
  for (const [i, y] of [0.385, 0.410, 0.435].entries()) {
    addCentre(trim, f, front, faceRect(y, y + 0.008, -0.58, 0.58, 0.004), FACE.slat, C.slat);
    void i;
  }
  const bumper = bumperSurface(f, front, FRONT_BUMPER);
  for (const side of SIDES) {
    addPatch(trim, bumper.frame, bumper.cap, faceRect(0.20, 0.26, 0.30, 0.62, 0.02).map(([y, x]): Pt => [y, side * x]), FACE.slat, C.trimRing);
  }
}

export function addTail(trim: PartBin, d: Dims): void {
  const f = frame(d);
  const rear = REAR_CAP(d);
  addCentre(trim, f, rear, TAIL_BEZEL, FACE.housing, C.lampHousing);
  for (const side of SIDES) {
    addCentre(trim, f, rear, TAIL_RED.map(([y, x]): Pt => [y, side * x]), FACE.lens, C.tailRed);
    addCentre(trim, f, rear, TAIL_AMBER.map(([y, x]): Pt => [y, side * x]), FACE.lens, C.amber);
    addCentre(trim, f, rear, TAIL_REVERSE.map(([y, x]): Pt => [y, side * x]), FACE.lens, C.lens);
    for (const rib of [0.612, 0.645, 0.678]) {
      addCentre(trim, f, rear, faceRect(rib, rib + 0.006, 0.43, 0.635, 0.004).map(([y, x]): Pt => [y, side * x]), FACE.slat, C.trimRing);
    }
  }
  addCentre(trim, f, rear, PLATE_POCKET, FACE.housing, C.platePocket);
  addCentre(trim, f, rear, PLATE, FACE.plate, C.plate);
  const bumper = bumperSurface(f, rear, REAR_BUMPER);
  for (const x of [0.30, 0.44]) {
    for (const side of SIDES) {
      addCentre(trim, bumper.frame, bumper.cap, faceCircle(0.215, side * x, 0.045), FACE.frame, C.chrome);
      addCentre(trim, bumper.frame, bumper.cap, faceCircle(0.215, side * x, 0.036), FACE.lens, C.arch);
    }
  }
}

export function headOverlay(d: Dims): THREE.BufferGeometry {
  const f = frame(d);
  const front = FRONT_CAP(d);
  return mergeAll(SIDES.flatMap((side) => [
    overlayOf(f, front, HEAD_A.map(([y, x]): Pt => [y, side * x]), FACE.overlay),
    overlayOf(f, front, HEAD_B.map(([y, x]): Pt => [y, side * x]), FACE.overlay),
  ]));
}

export function tailOverlay(d: Dims): THREE.BufferGeometry {
  const f = frame(d);
  const rear = REAR_CAP(d);
  return mergeAll(SIDES.map((side) => overlayOf(f, rear, TAIL_RED.map(([y, x]): Pt => [y, side * x]), FACE.overlay)));
}

export function reverseOverlay(d: Dims): THREE.BufferGeometry {
  const f = frame(d);
  const rear = REAR_CAP(d);
  return mergeAll(SIDES.map((side) => overlayOf(f, rear, TAIL_REVERSE.map(([y, x]): Pt => [y, side * x]), FACE.reverse)));
}

export function blinkerGeometry(d: Dims, side: number): THREE.BufferGeometry {
  const f = frame(d);
  return mergeAll([
    overlayOf(f, FRONT_CAP(d), HEAD_INDICATOR.map(([y, x]): Pt => [y, side * x]), FACE.blinker),
    overlayOf(f, REAR_CAP(d), TAIL_AMBER.map(([y, x]): Pt => [y, side * x]), FACE.blinker),
  ]);
}
