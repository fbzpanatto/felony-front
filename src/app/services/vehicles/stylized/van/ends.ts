import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, addBox, addChamfer, quad, rakedPane, sideDisc } from '../kit';
import { Dims } from './constants';
import { C, GLASS_TINT } from './materials';
import { cabLayout } from './sides';
import { onFront, onRear, sidePanel } from './draw';
import { flankEnd } from './surface';
import { addWindshield } from './glazing';
import { BUMPER_FACE, BUMPER_FACE_FROM, BUMPER_FACE_TO, rearBumperTop } from './bumper';
import { addFrontGrille, addFrontLamps } from './front-lamps';

const LAYER_EMBED = 0.01;
import { WINDOW_RUBBER } from './constants';


export interface RearLayout {
  lampX: number;
  lampW: number;
  lampY0: number;
  lampY1: number;
  lensZ: number;
}

export function rearLayout(d: Dims): RearLayout {
  return {
    lampX: d.shellX - 0.20,
    lampW: 0.24,
    lampY0: d.hgt * 0.40,
    lampY1: d.hgt * 0.70,
    lensZ: d.rearSurf - 0.030,
  };
}

export function addFrontEnd(trim: PartBin, glass: PartBin, d: Dims): void {
  addFrontBumper(trim, d);
  addFrontGrille(trim, d);
  addFrontLamps(trim, d);

  addHoodDetails(trim, d);
  addWindshield(trim, glass, d);
  addSideRepeaters(trim, d);
}

function layer(bin: PartBin, color: number, end: number, face: number, x: number, y: number, w: number, h: number, proud: number): void {
  addBox(bin, color, [x, y, face + (end * (proud - LAYER_EMBED)) / 2], [w, h, proud + LAYER_EMBED]);
}

function bumperFaceMid(d: Dims, top: number): number {
  return (d.bottom - 0.03 + BUMPER_FACE_FROM + top - BUMPER_FACE_TO) / 2;
}

function addPlate(trim: PartBin, end: number, face: number, y: number): void {
  layer(trim, C.platePocket, end, face, 0, y, 0.50, 0.16, 0.004);
  layer(trim, C.plateFrame, end, face, 0, y, 0.46, 0.14, 0.008);
  layer(trim, C.plate, end, face, 0, y, 0.42, 0.115, 0.011);
}

function addFrontBumper(trim: PartBin, d: Dims): void {
  const face = d.frontSurf + BUMPER_FACE;
  const y = bumperFaceMid(d, d.bumperTop);
  addPlate(trim, 1, face, y);
  for (const side of SIDES) {
    layer(trim, C.grille, 1, face, side * 0.49, y, 0.30, 0.09, 0.003);
    for (let i = 0; i < 2; i++) layer(trim, C.slat, 1, face, side * 0.49, y - 0.018 + i * 0.036, 0.28, 0.014, 0.007);
    trim.add(new THREE.RingGeometry(0.058, 0.074, 20).translate(side * 0.79, y, face + 0.006), C.lampHousing);
    trim.add(new THREE.CylinderGeometry(0.058, 0.058, 0.02, 20).rotateX(Math.PI / 2).translate(side * 0.79, y, face + 0.001), C.fogLens);
  }
  layer(trim, C.towHook, 1, face, -d.shellX + 0.30, d.bottom + 0.04, 0.12, 0.05, 0.010);
}

function addHoodDetails(trim: PartBin, d: Dims): void {
  rakedPaneGeom(trim, C.vent, [d.cowlZ + 0.10, d.cowlY - 0.018], [d.cowlZ + 0.005, d.cowlY - 0.002], 2 * (d.shellX - 0.20), 0.008, 0.004, 0);
  onFront(trim, C.seam, d, 0, d.noseTop - 0.045, 2 * (d.shellX - 0.14), 0.012, 0.004);
}

function rakedPaneGeom(bin: PartBin, color: number, from: Pt, to: Pt, width: number, thickness: number, off: number, x: number): void {
  bin.add(rakedPane(from, to, width, thickness, off).translate(x, 0, 0), color);
}

export function addSideRepeaters(trim: PartBin, d: Dims): void {
  const z = d.frontSurf - 0.42;
  const y = d.hgt * 0.355;
  for (const side of SIDES) {
    sidePanel(trim, C.lampHousing, side, d.l1 + 0.004, 0.014, z + 0.14, z - 0.14, y - 0.055, y + 0.055);
    sidePanel(trim, C.amber, side, d.l1 + 0.012, 0.012, z + 0.10, z - 0.10, y - 0.03, y + 0.03);
  }
}

export function addRearEnd(trim: PartBin, glass: PartBin, d: Dims): void {
  const r = rearLayout(d);
  const doorTop = d.roofY - 0.10;
  const doorLo = d.bottom + 0.04;

  onRear(trim, C.seam, d, 0, (doorLo + doorTop) / 2, 0.022, doorTop - doorLo, 0.014);
  for (const side of SIDES) {
    onRear(trim, C.seam, d, side * (d.shellX - 0.075), (doorLo + doorTop) / 2, 0.020, doorTop - doorLo, 0.014);
    onRear(trim, C.seam, d, side * (0.06 + (d.shellX - 0.135) / 2), doorTop, d.shellX - 0.135, 0.016, 0.014);
    for (const y of [doorLo + 0.22, doorLo + 1.02]) {
      onRear(trim, C.hinge, d, side * (d.shellX - 0.11), y, 0.07, 0.10, 0.020);
    }
    onRear(trim, C.handle, d, side * 0.12, d.hgt * 0.47, 0.10, 0.20, 0.018);
    onRear(trim, C.handleBar, d, side * 0.10, d.hgt * 0.47, 0.03, 0.16, 0.024);
  }

  for (const side of SIDES) {
    const x = side * r.lampX;
    onRear(trim, C.lampHousing, d, x, (r.lampY0 + r.lampY1) / 2, r.lampW + 0.05, r.lampY1 - r.lampY0 + 0.05, 0.014);
    onRear(trim, C.lampBack, d, x, (r.lampY0 + r.lampY1) / 2, r.lampW, r.lampY1 - r.lampY0, 0.019);
    const h = r.lampY1 - r.lampY0;
    onRear(trim, C.tailRed, d, x, r.lampY1 - h * 0.20, r.lampW - 0.04, h * 0.36, 0.026);
    onRear(trim, C.amber, d, x, r.lampY1 - h * 0.50, r.lampW - 0.04, h * 0.22, 0.026);
    onRear(trim, C.lens, d, x, r.lampY0 + h * 0.17, r.lampW - 0.04, h * 0.30, 0.026);
  }

  addRearWindows(trim, glass, d);
  addRearBumper(trim, d);
}

function addRearWindows(trim: PartBin, glass: PartBin, d: Dims): void {
  const y0 = d.hgt * 0.555;
  const y1 = d.hgt * 0.715;
  const inner = 0.13;
  const outer = 0.60;
  const width = outer - inner;
  const cy = (y0 + y1) / 2;
  for (const side of SIDES) {
    const cx = side * (inner + outer) / 2;
    onRear(trim, C.rubber, d, cx, cy, width + 0.05, y1 - y0 + 0.05, 0.012);
    onRear(trim, C.frame, d, cx, cy, width + 0.01, y1 - y0 + 0.01, 0.017);
    glass.add(quad(width, y1 - y0, cx, cy, d.rearSurf - 0.020, -1), GLASS_TINT.rear);
  }
}

function addRearBumper(trim: PartBin, d: Dims): void {
  const face = d.rearSurf - BUMPER_FACE;
  const y = bumperFaceMid(d, rearBumperTop(d));
  addPlate(trim, -1, face, y);
  layer(trim, C.plateLamp, -1, face, 0, y + 0.075, 0.12, 0.016, 0.010);
  for (const side of SIDES) layer(trim, C.reflector, -1, face, side * (d.shellX - 0.30), y, 0.14, 0.05, 0.008);
}

export function addRoofKit(trim: PartBin, d: Dims): void {
  addChamfer(trim, C.vent, [0, d.roofY + 0.012, -d.half + 1.35], [0.46, 0.034, 0.62], 0.007);
  addChamfer(trim, C.acBase, [0, d.roofY + 0.011, -d.half + 1.35], [0.52, 0.020, 0.68], 0.005);
  trim.add(new THREE.CylinderGeometry(0.008, 0.014, d.hgt - d.roofY - 0.02, 6).translate(0, d.roofY + (d.hgt - d.roofY) / 2, -d.half + 0.55), C.antenna);
}

export function addMirrors(trim: PartBin, d: Dims): void {
  const cab = cabLayout(d);
  const armTop = d.belt + 0.28;
  const armLow = d.belt - 0.10;
  const z = Math.min(cab.glassBeltFrontZ - 0.08, flankEnd(d, 1, armTop + 0.025) - 0.05);
  const housingX = d.shellX + 0.175;
  for (const side of SIDES) {
    addChamfer(trim, C.mirror, [side * (d.shellX + 0.062), armTop, z], [0.16, 0.05, 0.06], 0.012);
    addChamfer(trim, C.mirror, [side * (d.shellX + 0.062), armLow, z], [0.16, 0.05, 0.06], 0.012);
    addChamfer(trim, C.mirrorBack, [side * housingX, (armTop + armLow) / 2 + 0.02, z - 0.02], [0.11, 0.34, 0.20], 0.022);
    const face = new THREE.PlaneGeometry(0.17, 0.29).toNonIndexed().rotateY(Math.PI);
    trim.add(face.translate(side * (housingX + 0.052), (armTop + armLow) / 2 + 0.02, z - 0.128), C.mirrorFace);
  }
}

export function addExhaustTip(trim: PartBin, d: Dims): void {
  const z = d.rearSurf + 0.05;
  const y = d.bottom - 0.02;
  const x = -d.shellX + 0.34;
  trim.add(new THREE.CylinderGeometry(0.05, 0.05, 0.26, 12, 1, true).rotateX(Math.PI / 2).translate(x, y, z), C.exhaust);
  trim.add(sideDisc(0.05, 12, 1, x, y, z - 0.10), C.pipeMouth);
  void WINDOW_RUBBER;
}
