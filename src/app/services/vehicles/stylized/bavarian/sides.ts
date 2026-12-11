import * as THREE from 'three';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { PartBin, addChamfer, freeSpans } from '../kit';
import { Dims } from './dims';
import { C } from './palette';
import { layeringFor } from './layout';
import { archRx } from './arches';
import { ARCH_LIP_BOTTOM, CREASE_BEVEL, CREASE_H, SKIRT_H } from './constants';
import { rakedBox, sidePanel } from './draw';

const CREASE_Y = 0.790;
const DOOR_FRONT_Z = 0.900;
const DOOR_REAR_Z = -0.400;
const HANDLE_Y = 0.844;
const HANDLE_Z = -0.240;
const GILL_Z: Pt = [0.985, 1.145];
const GILL_Y: Pt = [0.640, 0.720];
const FUEL_Z = -1.180;
const FUEL_Y = 0.800;

function archSpans(slots: readonly StylizedWheelSlot[]): Pt[] {
  return slots
    .filter((slot) => slot.x > 0)
    .map((slot): Pt => [slot.z - archRx(slot) - ARCH_LIP_BOTTOM, slot.z + archRx(slot) + ARCH_LIP_BOTTOM])
    .sort((a, b) => a[0] - b[0]);
}

/** Soleira escura entre os dois arcos, com o friso pintado por cima. */
export function addSkirt(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const spans = freeSpans(-d.half + 0.20, d.half - 0.20, archSpans(slots));
  const layer = layeringFor(d);
  const top = d.bottom + SKIRT_H;
  for (const side of SIDES) {
    for (const [a, b] of spans) {
      if (b - a < 0.08) continue;
      sidePanel(trim, C.skirt, side, layer.panelX, 0.030, a, b, d.bottom - 0.010, top, 0.010);
      sidePanel(trim, C.shellShadow, side, layer.seamX, 0.016, a, b, top - 0.026, top, 0.006);
    }
  }
}

/** Vinco de ombro: faixa pintada que corre de um para-lama ao outro. */
export function addShoulderLine(body: PartBin, d: Dims): void {
  const layer = layeringFor(d);
  const z0 = -d.half + 0.42;
  const z1 = d.half - 0.52;
  for (const side of SIDES) {
    addChamfer(body, C.paint, [side * (layer.liveryX + 0.004), CREASE_Y, (z0 + z1) / 2], [0.016, CREASE_H, z1 - z0], CREASE_BEVEL);
  }
}

function addDoorCut(trim: PartBin, d: Dims, side: number, z: number, y0: number, y1: number): void {
  const layer = layeringFor(d);
  sidePanel(trim, C.seam, side, layer.seamX, 0.006, z - 0.006, z + 0.006, y0, y1);
}

/** Maçaneta: nicho escuro com a alça cromada por dentro. */
function addHandle(trim: PartBin, d: Dims, side: number): void {
  const layer = layeringFor(d);
  addChamfer(trim, C.handle, [side * (layer.seamX + 0.004), HANDLE_Y, HANDLE_Z], [0.018, 0.044, 0.210], 0.010);
  sidePanel(trim, C.chrome, side, layer.seamX + 0.014, 0.010, HANDLE_Z - 0.086, HANDLE_Z + 0.086, HANDLE_Y - 0.006, HANDLE_Y + 0.010, 0.004);
}

/** Brônquio atrás do arco dianteiro: a assinatura lateral do M. */
function addGill(trim: PartBin, d: Dims, side: number): void {
  const layer = layeringFor(d);
  const z0 = GILL_Z[0];
  const z1 = GILL_Z[1];
  const y0 = GILL_Y[0];
  const y1 = GILL_Y[1];
  sidePanel(trim, C.chrome, side, layer.panelX, 0.018, z0 - 0.020, z1 + 0.020, y0 - 0.016, y1 + 0.016, 0.008);
  sidePanel(trim, C.grilleBack, side, layer.panelX + 0.008, 0.014, z0, z1, y0, y1, 0.004);
  for (let i = 0; i < 3; i++) {
    const y = y0 + 0.014 + i * 0.024;
    sidePanel(trim, C.slat, side, layer.panelX + 0.018, 0.010, z0 + 0.010, z1 - 0.010, y, y + 0.010, 0.003);
  }
}

/** Tampa de combustível redonda do lado esquerdo. */
function addFuelDoor(trim: PartBin, d: Dims): void {
  const layer = layeringFor(d);
  const ring = new THREE.RingGeometry(0.098, 0.112, 22).rotateY(-Math.PI / 2).translate(-layer.seamX, FUEL_Y, FUEL_Z);
  trim.add(ring, C.seam);
  const cap = new THREE.CircleGeometry(0.098, 22).rotateY(-Math.PI / 2).translate(-layer.seamX + 0.002, FUEL_Y, FUEL_Z);
  trim.add(cap, C.paint);
}

function addMirror(trim: PartBin, d: Dims, side: number): void {
  const x = d.hw + 0.070;
  const y = d.belt + 0.048;
  const z = d.windshieldZ - 0.320;

  const armFrom = new THREE.Vector3(side * (d.shellX - 0.040), y - 0.070, z + 0.120);
  const armTo = new THREE.Vector3(side * x, y, z + 0.010);
  const dir = new THREE.Vector3().subVectors(armTo, armFrom);
  const len = dir.length();
  const arm = new THREE.BoxGeometry(0.068, 0.068, len);
  arm.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize()));
  arm.translate((armFrom.x + armTo.x) / 2, (armFrom.y + armTo.y) / 2, (armFrom.z + armTo.z) / 2);
  trim.add(arm, C.mirror);

  addChamfer(trim, C.mirror, [side * (d.shellX - 0.010), y - 0.090, z + 0.080], [0.050, 0.120, 0.170], 0.024);
  addChamfer(trim, C.mirror, [side * x, y, z], [0.105, 0.088, 0.215], 0.030);
  addChamfer(trim, C.mirror, [side * (x + 0.005), y - 0.012, z - 0.095], [0.088, 0.070, 0.040], 0.020);
  trim.add(
    new THREE.PlaneGeometry(0.088, 0.062).rotateY(Math.PI).translate(side * (x + 0.006), y - 0.010, z - 0.118),
    C.mirrorFace,
  );
}

/** Pisca lateral na ponta do para-lama. */
export function addSideRepeaters(trim: PartBin, d: Dims, side: number): void {
  const layer = layeringFor(d);
  sidePanel(trim, C.chrome, side, layer.panelX, 0.014, d.half - 0.520, d.half - 0.372, 0.598, 0.646, 0.006);
  sidePanel(trim, C.amber, side, layer.panelX + 0.008, 0.012, d.half - 0.508, d.half - 0.384, 0.606, 0.638, 0.004);
}

function addWipers(trim: PartBin, d: Dims): void {
  const base: Pt = [d.windshieldZ, d.cabinBase];
  const top: Pt = [d.roofFrontZ, d.roof - 0.028];
  const t0 = 0.16;
  const t1 = 0.24;
  const from: Pt = [base[0] + (top[0] - base[0]) * t0, base[1] + (top[1] - base[1]) * t0];
  const to: Pt = [base[0] + (top[0] - base[0]) * t1, base[1] + (top[1] - base[1]) * t1];
  for (const side of SIDES) {
    rakedBox(trim, C.wiper, from, to, 0.560, 0.014, 0.042, side * 0.310);
    rakedBox(trim, C.wiper, from, to, 0.090, 0.016, 0.048, side * 0.610);
  }
}

/** Frestas das portas e todos os detalhes colados na lateral. */
export function addSideDetails(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  addSkirt(trim, d, slots);
  addFuelDoor(trim, d);
  addWipers(trim, d);
  for (const side of SIDES) {
    addDoorCut(trim, d, side, DOOR_FRONT_Z, d.rocker, d.belt + 0.010);
    addDoorCut(trim, d, side, DOOR_REAR_Z, d.rocker, d.belt + 0.010);
    addHandle(trim, d, side);
    addGill(trim, d, side);
    addSideRepeaters(trim, d, side);
    addMirror(trim, d, side);
  }
}
