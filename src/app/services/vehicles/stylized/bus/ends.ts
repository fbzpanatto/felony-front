import * as THREE from 'three';
import { SIDES } from '../types';
import { PartBin, addBox, addChamfer, chamferBox, quad } from '../kit';
import { Dims } from './dims';
import { BACKING, C } from './materials';
import {
  fitEnd,
  fitSide,
  frontRake,
  rakedBox,
  roundedPanel,
  screenFit,
  sidePane,
} from './draw';
import { BusEnd, endSurfaceZ, shellHalfWidth } from './surface';

const BUMPER_TOP = 0.62;
const BUMPER_BOTTOM = 0.18;

function zFor(d: Dims, dir: BusEnd, off: number): number {
  return dir > 0 ? d.frontSurf + off : d.rearSurf - off;
}

function facePlate(
  bin: PartBin,
  color: number,
  d: Dims,
  dir: BusEnd,
  x: number,
  y: number,
  w: number,
  h: number,
  off: number,
  depth: number,
  bevel: number,
  bumper = false,
): void {
  const centerZ = zFor(d, dir, off) - (dir * depth) / 2;
  const geo = bumper
    ? roundedFacePlate(w, h, depth, bevel).translate(x, y, centerZ)
    : w >= 0.9
      ? new THREE.BoxGeometry(w, h, depth, Math.ceil(w / 0.16)).translate(x, y, centerZ)
      : chamferBox([x, y, centerZ], [w, h, depth], Math.min(bevel, depth * 0.48, h * 0.48, w * 0.48));
  bin.add(fitEnd(geo, d, dir, bumper), color);
}

function roundedFacePlate(w: number, h: number, depth: number, bevel: number, ySegments = 3): THREE.BufferGeometry {
  const radius = Math.min(bevel, depth * 0.48, h * 0.48);
  const xSegments = Math.ceil(w / 0.13) + 2;
  const geo = new THREE.BoxGeometry(1, 1, 1, xSegments, ySegments, 3);
  const positions = geo.getAttribute('position');
  const normals = geo.getAttribute('normal');
  const core = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const sample = (t: number, size: number, segments: number): number => {
    const i = Math.round((t + 0.5) * segments);
    if (i === 0 || i === segments) return t * size;
    return (size - 2 * radius) * ((i - 1) / (segments - 2) - 0.5);
  };
  const max = new THREE.Vector3(w / 2 - radius, h / 2 - radius, depth / 2 - radius);
  const min = max.clone().negate();
  for (let i = 0; i < positions.count; i++) {
    normal.set(sample(positions.getX(i), w, xSegments), sample(positions.getY(i), h, ySegments), sample(positions.getZ(i), depth, 3));
    core.copy(normal).clamp(min, max);
    normal.sub(core).normalize();
    core.addScaledVector(normal, radius);
    positions.setXYZ(i, core.x, core.y, core.z);
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
  return geo;
}

function addWipers(trim: PartBin, d: Dims): void {
  const fit = screenFit(d, 1);
  const armLo = 1.44;
  const armHi = 1.49;
  for (const s of SIDES) {
    const [from, to] = frontRake(d, armLo, armHi);
    rakedBox(trim, C.wiper, from, to, 0.74, 0.014, 0.083, fit, s * 0.52);
    const [pivotFrom, pivotTo] = frontRake(d, 1.416, 1.443);
    rakedBox(trim, C.wiper, pivotFrom, pivotTo, 0.13, 0.012, 0.087, fit, s * 0.83);
  }
}

function endPanel(
  d: Dims, x: number, y: number, width: number, height: number, radius: number, offset: number,
  sweep = 0, taper = 0, end: BusEnd = 1,
): THREE.BufferGeometry {
  const geo = roundedPanel(width, height, radius, Math.ceil(width / 0.10));
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const localX = pos.getX(i), localY = pos.getY(i);
    pos.setXYZ(i, x + localX * (1 + taper * localY / height), y + localY + sweep * localX, zFor(d, end, offset));
  }
  if (end < 0) {
    const index = geo.index!;
    for (let i = 0; i < index.count; i += 3) {
      const second = index.getX(i + 1);
      index.setX(i + 1, index.getX(i + 2));
      index.setX(i + 2, second);
    }
    const normals = geo.getAttribute('normal');
    for (let i = 0; i < normals.count; i++) normals.setZ(i, -1);
  }
  return fitEnd(geo, d, end);
}

export function frontLampLens(d: Dims, side: number, role: 'head' | 'turn', lit = false): THREE.BufferGeometry {
  const head = role === 'head';
  return endPanel(d, side * (head ? 1.04 : 1.302), head ? 0.851 : 0.928,
    head ? 0.40 : 0.105, head ? 0.156 : 0.171, head ? 0.045 : 0.029,
    lit ? 0.049 : 0.043, side * 0.30).toNonIndexed();
}

function addFrontGrille(trim: PartBin, d: Dims): void {
  trim.add(endPanel(d, 0, 0.816, 1.60, 0.295, 0.072, 0.025, 0, 0.12), C.grilleBack);
  for (let i = 0; i < 5; i++) {
    facePlate(trim, C.slat, d, 1, 0, 0.716 + i * 0.05, 1.39 + i * 0.043, 0.022, 0.043, 0.018, 0.005);
  }
}

function addFrontBumper(trim: PartBin, d: Dims): void {
  const height = BUMPER_TOP - BUMPER_BOTTOM;
  const depth = 0.07;
  const bumper = roundedFacePlate(d.wid - 0.04, height, depth, 0.032, 5);
  const pos = bumper.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const across = Math.abs(pos.getX(i)) / d.hw;
    pos.setY(i, pos.getY(i) + 0.14 * across ** 3 * (pos.getY(i) / height + 0.5));
  }
  bumper.translate(0, (BUMPER_TOP + BUMPER_BOTTOM) / 2, zFor(d, 1, 0.050 - depth / 2));
  trim.add(fitEnd(bumper, d, 1, true), C.bumper);
}

export function addFrontEnd(trim: PartBin, backing: PartBin, glass: PartBin, d: Dims): void {
  addFrontGrille(trim, d);
  for (const side of SIDES) {
    trim.add(endPanel(d, side * 1.115, 0.886, 0.59, 0.203, 0.055, 0.034, side * 0.30), C.lampHousing);
    trim.add(frontLampLens(d, side, 'head'), C.lens);
    trim.add(frontLampLens(d, side, 'turn'), C.amber);
  }
  addFrontBumper(trim, d);

  trim.add(endPanel(d, 0, 1.842, d.wid - 0.18, 1.24, 0.235, 0.039), C.frame);
  const pane = endPanel(d, 0, 1.911, d.wid - 0.34, 0.992, 0.155, 0.056);
  backing.add(pane.clone().translate(0, 0, -0.012), BACKING.interior);
  glass.add(pane, 0xffffff);
  addWipers(trim, d);

  trim.add(endPanel(d, 0, d.hgt * 0.837, d.wid * 0.87, 0.266, 0.085, 0.030), C.signHousing);
}

export function frontSignGeometry(d: Dims): THREE.BufferGeometry {
  return endPanel(d, 0, d.hgt * 0.837, d.wid * 0.80, 0.178, 0.039, 0.044);
}

function addExhaust(trim: PartBin, d: Dims): void {
  const radius = 0.048;
  const tip = d.rearSurf - 0.055;
  const length = 0.62;
  trim.add(new THREE.CylinderGeometry(radius, radius, length, 10, 1, true).rotateX(Math.PI / 2).translate(-1.02, 0.185, tip + length / 2), C.exhaust);
  trim.add(new THREE.RingGeometry(radius * 0.82, radius, 10).rotateY(Math.PI).translate(-1.02, 0.185, tip), C.exhaust);
  trim.add(new THREE.CircleGeometry(radius * 0.82, 10).rotateY(Math.PI).translate(-1.02, 0.185, tip + 0.004), C.pipeMouth);
}

export function rearLampLens(d: Dims, side: number, role: 'tail' | 'turn' | 'reverse', lit = false): THREE.BufferGeometry {
  const [width, height, y, radius, offset] = role === 'tail' ? [0.22, 0.77, 1.10, 0.091, 0.034]
    : role === 'turn' ? [0.090, 0.24, 1.055, 0.026, 0.047] : [0.105, 0.074, 0.768, 0.023, 0.047];
  return endPanel(d, side * (d.shellX - 0.125), y, width, height, radius, offset + (lit ? 0.006 : 0), 0, 0, -1).toNonIndexed();
}

export function addRearEnd(body: PartBin, trim: PartBin, backing: PartBin, glass: PartBin, d: Dims): void {
  const panel = (x: number, y: number, w: number, h: number, r: number, offset: number): THREE.BufferGeometry =>
    endPanel(d, x, y, w, h, r, offset, 0, 0, -1);

  trim.add(panel(0, 2.262, d.wid - 0.27, 1.20, 0.205, 0.038), C.frame);
  const pane = panel(0, 2.153, d.wid - 0.46, 0.79, 0.145, 0.052);
  backing.add(pane.clone().translate(0, 0, 0.012), BACKING.interior);
  glass.add(pane, 0xffffff);
  trim.add(panel(0, 2.708, 1.14, 0.227, 0.044, 0.049), C.skirtStrip);
  trim.add(panel(0, 2.708, 1.10, 0.190, 0.034, 0.054), C.signHousing);

  trim.add(panel(0, 1.045, 2.07, 0.77, 0.16, 0.026), C.skirtStrip);
  body.add(panel(0, 1.045, 2.044, 0.744, 0.147, 0.033), C.paint);
  for (let i = 0; i < 5; i++) {
    trim.add(panel(0, 0.84 + i * 0.095, 1.37, 0.043, 0.021, 0.046), C.slat);
  }
  for (const side of SIDES) {
    trim.add(rearLampLens(d, side, 'tail'), C.tailRed);
    trim.add(rearLampLens(d, side, 'turn'), C.amber);
    trim.add(rearLampLens(d, side, 'reverse'), C.lens);
  }

  const bumper = roundedFacePlate(d.wid - 0.02, 0.45, 0.076, 0.036, 5);
  const pos = bumper.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const endLift = THREE.MathUtils.smoothstep(Math.abs(pos.getX(i)), d.hw * 0.78, d.hw * 0.96);
    pos.setY(i, pos.getY(i) + 0.11 * endLift * (pos.getY(i) / 0.45 + 0.5));
  }
  bumper.translate(0, 0.402, zFor(d, -1, 0.019));
  trim.add(fitEnd(bumper, d, -1, true), C.bumper);
  addExhaust(trim, d);
}

function addRoofUnit(trim: PartBin, d: Dims): void {
  const roofZ = -d.len * 0.02;
  const length = d.len * 0.39;
  const width = d.wid * 0.60;

  const bodyBottom = d.roof - 0.022;
  const housing = chamferBox([0, (bodyBottom + d.hgt) / 2, roofZ],
    [width, d.hgt - bodyBottom, length], 0.090);
  const pos = housing.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i) - roofZ;
    const rise = (pos.getY(i) - bodyBottom) / (d.hgt - bodyBottom);
    const end = THREE.MathUtils.smoothstep(Math.abs(z), length * 0.39, length / 2);
    pos.setZ(i, pos.getZ(i) - Math.sign(z) * end * rise * 0.22);
  }
  trim.add(housing, C.acVent);
  for (const side of SIDES) {
    for (const z of [-length * 0.27, length * 0.27]) {
      for (let i = 0; i < 4; i++) {
        addBox(trim, C.grilleBack, [side * (width / 2 + 0.002), bodyBottom + 0.085 + i * 0.022, roofZ + z],
          [0.006, 0.009, 0.52]);
      }
    }
  }

  for (const z of [1.30, -2.55]) {
    addChamfer(trim, C.hatch, [0, d.roof + 0.029, z], [0.72, 0.058, 0.72], 0.05);
    addChamfer(trim, C.hatchRim, [0, d.roof + 0.05, z], [0.64, 0.012, 0.64], 0.03);
  }

  trim.add(new THREE.CylinderGeometry(0.008, 0.016, 0.22, 6).translate(1.05, d.roof + 0.11, -d.len * 0.30), C.antenna);
}

function addMirror(trim: PartBin, d: Dims, side: number): void {
  const housingX = side * (d.hw + 0.155);
  const housingY = d.hgt * 0.69;
  const housingZ = d.half - 0.36;
  const rootY = d.hgt * 0.78;
  const rootX = shellHalfWidth(d, rootY) - 0.065;
  const rootZ = endSurfaceZ(d, 1, rootX, rootY) - 0.04;
  const arm = new THREE.CubicBezierCurve3(
    new THREE.Vector3(side * rootX, rootY, rootZ),
    new THREE.Vector3(housingX, rootY, housingZ),
    new THREE.Vector3(housingX, rootY, housingZ),
    new THREE.Vector3(housingX, housingY + 0.15, housingZ),
  );
  trim.add(new THREE.TubeGeometry(arm, 8, 0.051, 8, false), C.mirror);
  addChamfer(trim, C.mirror, [housingX, housingY, housingZ], [0.22, 0.42, 0.17], 0.049);
  trim.add(quad(0.155, 0.34, housingX, housingY, housingZ - 0.086, -1), C.mirrorFace);
}

export function addRoofAndMirrors(trim: PartBin, d: Dims): void {
  addRoofUnit(trim, d);
  for (const s of SIDES) addMirror(trim, d, s);
}

export function sideRepeater(d: Dims, side: number, z: number, lit = false): THREE.BufferGeometry {
  return sidePane(side, d.l1 + (lit ? 0.023 : 0.017), z - 0.10, z + 0.10, 0.745, 0.81, 0.031, d).toNonIndexed();
}
