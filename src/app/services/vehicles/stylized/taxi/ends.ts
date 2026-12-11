import * as THREE from 'three';
import { Pt } from '../types';
import { PartBin, mergeAll, roundCorners } from '../kit';
import { C } from '../passenger/materials';
import { addCentre, addPatch, overlayOf, patchSide, rounded } from '../passenger/patch';
import { Dims } from './dims';
import { capFrame, frontCap, rearCap } from './body';

const COLS = 28;

const LIFT = {
  frame: 0.003,
  housing: 0.004,
  grille: 0.005,
  lens: 0.008,
  slat: 0.008,
  base: 0.010,
  overlay: 0.014,
  plate: 0.012,
  reverse: 0.016,
  blinker: 0.018,
};

/** Outlines are [y, x], like `rounded`. */
function poly(points: readonly Pt[], radius: number): Pt[] {
  return roundCorners(points, radius, 3);
}

const BROW_BAND = rounded(0.628, 0.705, -0.50, 0.50, 0.02);
const BROW_CHROME = rounded(0.705, 0.714, -0.44, 0.44, 0.004);
const HEAD_HOUSING = poly([[0.688, 0.43], [0.655, 0.95], [0.785, 0.95], [0.716, 0.43]], 0.012);
const HEAD_LENS = poly([[0.700, 0.46], [0.667, 0.925], [0.771, 0.925], [0.704, 0.46]], 0.01);
const HEAD_OVERLAY = poly([[0.704, 0.49], [0.676, 0.90], [0.760, 0.90], [0.710, 0.49]], 0.008);
const HEAD_PROJECTOR = poly([[0.692, 0.64], [0.683, 0.84], [0.748, 0.84], [0.722, 0.64]], 0.008);
const FRONT_BLINKER = rounded(0.676, 0.704, 0.86, 0.915, 0.008);
const INTAKE_FRAME = poly([[0.285, -0.62], [0.285, 0.62], [0.590, 0.82], [0.590, -0.82]], 0.035);
const INTAKE = poly([[0.297, -0.595], [0.297, 0.595], [0.578, 0.785], [0.578, -0.785]], 0.03);
const PLATE_SEAT = rounded(0.37, 0.52, -0.31, 0.31, 0.02);
const PLATE_SEAT_INNER = rounded(0.38, 0.51, -0.295, 0.295, 0.015);
const VENT_FRAME = poly([[0.265, 0.725], [0.265, 0.815], [0.555, 0.925], [0.555, 0.835]], 0.025);
const VENT = poly([[0.278, 0.74], [0.278, 0.80], [0.535, 0.905], [0.535, 0.848]], 0.02);
const FOG = rounded(0.31, 0.38, 0.755, 0.825, 0.03);

const TAIL_HOUSING = poly([[0.795, 0.38], [0.675, 0.94], [0.865, 0.94], [0.835, 0.38]], 0.012);
const TAIL_LENS = poly([[0.804, 0.40], [0.692, 0.92], [0.852, 0.92], [0.826, 0.40]], 0.01);
const TAIL_OVERLAY = poly([[0.810, 0.62], [0.704, 0.90], [0.842, 0.90], [0.822, 0.62]], 0.008);
const REAR_BLINKER_BASE = poly([[0.700, 0.78], [0.700, 0.90], [0.745, 0.90], [0.745, 0.78]], 0.01);
const REAR_BLINKER = poly([[0.706, 0.79], [0.706, 0.89], [0.739, 0.89], [0.739, 0.79]], 0.008);
const REVERSE_BASE = rounded(0.808, 0.832, 0.40, 0.56, 0.006);
const REVERSE_OVERLAY = rounded(0.812, 0.828, 0.41, 0.55, 0.004);
const TAIL_CHROME = rounded(0.806, 0.822, -0.40, 0.40, 0.005);
const PLATE_POCKET = rounded(0.575, 0.745, -0.31, 0.31, 0.025);
const PLATE_FRAME = rounded(0.588, 0.732, -0.295, 0.295, 0.018);
const PLATE = rounded(0.600, 0.720, -0.275, 0.275, 0.012);
const DIFFUSER = poly([[0.27, -0.70], [0.27, 0.70], [0.44, 0.86], [0.44, -0.86]], 0.03);
const REFLECTOR = rounded(0.335, 0.385, 0.50, 0.80, 0.012);

export function addNose(trim: PartBin, d: Dims): void {
  const cap = frontCap(d);
  const frame = capFrame(d);
  addCentre(trim, frame, cap, BROW_BAND, LIFT.frame, C.grille, COLS);
  addCentre(trim, frame, cap, BROW_CHROME, LIFT.grille, C.chrome, COLS);
  addPatch(trim, frame, cap, HEAD_HOUSING, LIFT.housing, C.lampHousing, COLS);
  addPatch(trim, frame, cap, HEAD_LENS, LIFT.lens, C.lens, COLS);
  addPatch(trim, frame, cap, HEAD_PROJECTOR, LIFT.base, C.grille, COLS);
  addPatch(trim, frame, cap, FRONT_BLINKER, LIFT.base, C.amber, COLS);
  addCentre(trim, frame, cap, INTAKE_FRAME, LIFT.frame, C.skirtStrip, COLS);
  addCentre(trim, frame, cap, INTAKE, LIFT.grille, C.grille, COLS);
  for (let i = 0; i < 4; i++) {
    const y = 0.33 + i * 0.062;
    const w = 0.56 + ((y - 0.297) / 0.281) * 0.19;
    addCentre(trim, frame, cap, rounded(y, y + 0.012, -w, w, 0.004), LIFT.slat, C.slat, COLS);
  }
  addCentre(trim, frame, cap, PLATE_SEAT, LIFT.base, C.platePocket, COLS);
  addCentre(trim, frame, cap, PLATE_SEAT_INNER, LIFT.plate, C.plateFrame, COLS);
  addPatch(trim, frame, cap, VENT_FRAME, LIFT.frame, C.slat, COLS);
  addPatch(trim, frame, cap, VENT, LIFT.grille, C.grille, COLS);
  addPatch(trim, frame, cap, FOG, LIFT.slat, C.lens, COLS);
}

export function addTail(trim: PartBin, d: Dims): void {
  const cap = rearCap(d);
  const frame = capFrame(d);
  addCentre(trim, frame, cap, DIFFUSER, LIFT.frame, C.bumper, COLS);
  addPatch(trim, frame, cap, REFLECTOR, LIFT.housing, C.tailRed, COLS);
  addPatch(trim, frame, cap, TAIL_HOUSING, LIFT.housing, C.lampHousing, COLS);
  addPatch(trim, frame, cap, TAIL_LENS, LIFT.lens, C.tailRed, COLS);
  addPatch(trim, frame, cap, REAR_BLINKER_BASE, LIFT.base, C.amber, COLS);
  addPatch(trim, frame, cap, REVERSE_BASE, LIFT.base, C.lens, COLS);
  addCentre(trim, frame, cap, TAIL_CHROME, LIFT.grille, C.chrome, COLS);
  addCentre(trim, frame, cap, PLATE_POCKET, LIFT.housing, C.platePocket, COLS);
  addCentre(trim, frame, cap, PLATE_FRAME, LIFT.grille, C.plateFrame, COLS);
  addCentre(trim, frame, cap, PLATE, LIFT.lens, C.plate, COLS);
}

export function headOverlay(d: Dims): THREE.BufferGeometry {
  return overlayOf(capFrame(d), frontCap(d), HEAD_OVERLAY, LIFT.overlay, COLS);
}

export function tailOverlay(d: Dims): THREE.BufferGeometry {
  return overlayOf(capFrame(d), rearCap(d), TAIL_OVERLAY, LIFT.overlay, COLS);
}

export function reverseOverlay(d: Dims): THREE.BufferGeometry {
  return overlayOf(capFrame(d), rearCap(d), REVERSE_OVERLAY, LIFT.reverse, COLS);
}

export function blinkerGeometry(d: Dims, side: number): THREE.BufferGeometry {
  return mergeAll([
    patchSide(capFrame(d), frontCap(d), FRONT_BLINKER, LIFT.blinker, side, COLS),
    patchSide(capFrame(d), rearCap(d), REAR_BLINKER, LIFT.blinker, side, COLS),
  ]);
}
