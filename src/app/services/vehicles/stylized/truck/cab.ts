import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PartBin, addBox, addChamfer, loftSurface, orientLoft, quad, roundCorners, sideShape } from '../kit';
import { loftClosedSections } from '../section-loft';
import { Pt, Pt3, SIDES, StylizedWheelSlot, Vec3 } from '../types';
import { Dims } from './dims';
import { BACKING, C, GLASS_TINT } from './materials';
import { archLayoutFor, archRx } from './arches';
import { addWindscreen } from './windscreen';
import { addFrontFogLamps, addFrontGrille, addFrontLamps } from './front-lamps';
import { CabEnd, cabEndSectionX, cabEndZ, cabFlankEnd, cabHalfWidth, cabRoofHeights, rakeZ } from './surface';
import {
  onFront,
  rakedBox,
  sidePanel,
} from './draw';
import {
  CAB_BACKING_GAP,
  CAB_GLASS_LIFT,
  CAB_TRIM_LIFT,
  CAB_WINDOW_FRONT_INSET,
  CAB_WINDOW_LEN,
  CAB_WINDOW_QUARTER,
  FOG_Y,
  HANDLE_LIFT,
  BUMPER_VALANCE_H,
  BUMPER_INTAKE_W,
  BUMPER_INTAKE_H,
  MIRROR_ARM,
  MIRROR_DROP,
  MIRROR_LIFT,
  MIRROR_LOWER_DROP,
  MIRROR_Z,
  PILLAR_W,
  PLATE_H,
  PLATE_W,
  RAKE_DEPTH,
  ROOF_DEFLECTOR_MARKER_D,
  ROOF_DEFLECTOR_MARKER_H,
  ROOF_DEFLECTOR_MARKER_W,
  ROOF_DEFLECTOR_SEAL_D,
  ROOF_DEFLECTOR_SEAL_H,
  ROOF_ROUND_DEPTH,
  STEP_H,
  STEP_W,
  STEP_Z,
  VISOR_BEVEL,
  VISOR_DEPTH,
  VISOR_LIFT,
  VISOR_THICKNESS,
  VISOR_WIDTH_INSET,
  ARCH_LIP_BOTTOM,
  BUMPER_BEVEL,
  BUMPER_PROUD,
  BUMPER_STEP_D,
  BUMPER_STEP_H,
  BUMPER_STEP_W,
  STEP_ARCH_GAP,
  WIPER_OFFSET,
} from './constants';

function cabRake(d: Dims, yLo: number, yHi: number): [Pt, Pt] {
  return [[rakeZ(d, yLo), yLo], [rakeZ(d, yHi), yHi]];
}

const CAB_SPLIT = 1.40;
const DEFLECTOR_ROUND = 0.12;
const DEFLECTOR_SHOULDER = 0.03;
const DEFLECTOR_NOSE_W = 0.12;
const DEFLECTOR_NOSE_D = 0.16;
const DEFLECTOR_ARC = 6;
const DEFLECTOR_STATIONS = 10;
const DEFLECTOR_NOSE_STATIONS = 5;

function endSection(d: Dims, end: CabEnd, y: number): Pt3[] {
  return cabEndSectionX(d, end, y).map((x): Pt3 => [x, y, cabEndZ(d, end, x, y)]);
}

function fan(edge: readonly Pt3[], center: Pt3, target: Vec3): THREE.BufferGeometry {
  return orientLoft(loftSurface([edge, edge.map(() => center)]), target, 1);
}

function setFlankNormals(geo: THREE.BufferGeometry, d: Dims, top: number | null): void {
  const pos = geo.getAttribute('position');
  const normals = geo.getAttribute('normal');
  const normal = new THREE.Vector3();
  const eps = 0.0001;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    if (top !== null && Math.abs(y - top) < 1e-6) {
      normals.setXYZ(i, 0, 1, 0);
      continue;
    }
    if (Math.abs(x) < cabHalfWidth(d, y) - 1e-6) continue;
    const slope = (cabHalfWidth(d, y + eps) - cabHalfWidth(d, y - eps)) / (2 * eps);
    normal.set(Math.sign(x), -slope, 0).normalize();
    normals.setXYZ(i, normal.x, normal.y, normal.z);
  }
}

function bottomPlate(outline: readonly Pt[], y: number): THREE.BufferGeometry {
  const geo = new THREE.ShapeGeometry(new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z))));
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i), y, pos.getY(i));
  geo.computeVertexNormals();
  return orientLoft(geo, [0, y - 1, 0], 1);
}

export function addCabShell(body: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const arches = archLayoutFor(d, slots);
  const wall = Math.min(d.cabShellX - 0.1, ...arches.map((arch) => arch.innerWallX));
  const flankPoints = (side: CabEnd): Pt[] => arches
    .filter((arch) => arch.side === side)
    .sort((a, b) => a.z - b.z)
    .flatMap((arch) => arch.outline);
  const right = flankPoints(1);
  const left = flankPoints(-1);
  const section = (y: number, lower?: number): Pt3[] => {
    const rear = endSection(d, -1, y);
    const front = endSection(d, 1, y).reverse();
    if (lower === undefined) return [...rear, ...front];
    const flank = (points: readonly Pt[], side: CabEnd): Pt3[] => points.map(([z, floor]): Pt3 => {
      const at = THREE.MathUtils.lerp(floor, CAB_SPLIT, lower);
      return [side * cabHalfWidth(d, at), at, z];
    });
    return [...rear, ...flank(right, 1), ...front, ...flank(left, -1).reverse()];
  };

  const lowerRows = [0, 0.06, 0.12, 0.5, 1].map((t) => section(THREE.MathUtils.lerp(d.cabBottom, CAB_SPLIT, t), t));
  const upperRows = [CAB_SPLIT, d.screenBase, ...cabRoofHeights(d)].map((y) => section(y));
  const inside: Vec3 = [0, d.belt, (d.cabFront + d.cabRear) / 2];
  const lower = loftClosedSections(lowerRows, inside);
  const upper = loftClosedSections(upperRows, inside);
  setFlankNormals(lower, d, null);
  setFlankNormals(upper, d, d.cabRoof);
  body.add(lower, C.paint);
  body.add(upper, C.paint);
  const roof = upperRows[upperRows.length - 1];
  const roofZ = (cabFlankEnd(d, 1, d.cabRoof) + cabFlankEnd(d, -1, d.cabRoof)) / 2;
  body.add(fan([...roof, roof[0]], [0, d.cabRoof, roofZ], [0, d.hgt, roofZ]), C.paint);

  for (const arch of arches) {
    const edge = arch.outline.map(([z, y]): Pt3 => [arch.side * cabHalfWidth(d, y), y, z]);
    const inner = arch.outline.map(([z, y]): Pt3 => [arch.side * arch.innerWallX, y, z]);
    body.add(orientLoft(loftSurface([edge, inner]), [arch.side * (d.cabShellX + arch.innerWallX) / 2, arch.cy, arch.z], 1), C.paint);
  }

  const y = d.cabBottom;
  const plan = (end: CabEnd): Pt[] => endSection(d, end, y).map(([x, , z]): Pt => [x, z]);
  const notch = (side: CabEnd): Pt[] => {
    const own = arches.filter((arch) => arch.side === side).sort((a, b) => a.z - b.z);
    const hw = side * cabHalfWidth(d, y);
    const points = own.flatMap((arch): Pt[] => {
      const z0 = arch.outline[0][0];
      const z1 = arch.outline[arch.outline.length - 1][0];
      return [[hw, z0], [side * wall, z0], [side * wall, z1], [hw, z1]];
    });
    return side > 0 ? points : points.reverse();
  };
  body.add(bottomPlate([...plan(-1), ...notch(1), ...plan(1).reverse(), ...notch(-1)], y), C.paint);
}

function deflectorSection(hw: number, y0: number, y1: number, z: number): Pt3[] {
  const r = Math.min(DEFLECTOR_ROUND, 0.45 * (y1 - y0), 0.45 * hw);
  const arc = (cx: number, from: number): Pt3[] => Array.from({ length: DEFLECTOR_ARC }, (_, i) => {
    const a = from + (i * Math.PI) / (2 * (DEFLECTOR_ARC - 1));
    return [cx + r * Math.cos(a), y1 - r + r * Math.sin(a), z];
  });
  // The 1 mm step keeps the hidden floor from bending the side normals.
  return [[-hw, y0 + 0.001, z], [-hw, y0, z], [hw, y0, z], [hw, y0 + 0.001, z], ...arc(hw - r, 0), ...arc(-(hw - r), Math.PI / 2)];
}

export function addRoofDeflector(body: PartBin, trim: PartBin, d: Dims): void {
  const zNose = d.cabFront - RAKE_DEPTH;
  const zRoof = zNose - ROOF_ROUND_DEPTH;
  const zRear = d.boxFront + 0.005;
  const base = d.cabRoof - 0.02;
  const noseY = d.screenTop - 0.03;
  const lipY = d.cabRoof + 0.06;
  const width = cabHalfWidth(d, d.cabRoof) - DEFLECTOR_SHOULDER;
  const top = (z: number): number => lipY + (d.hgt - lipY) * Math.sin((Math.PI / 2) * (zNose - z) / (zNose - zRear));
  const bottom = (z: number): number => z <= zRoof ? base : THREE.MathUtils.lerp(base, noseY, (z - zRoof) / (zNose - zRoof));
  const station = (z: number, hw: number): Pt3[] => deflectorSection(hw, bottom(z), top(z), z);
  const bodyEnd = zNose - DEFLECTOR_NOSE_D;
  const rows = [
    ...Array.from({ length: DEFLECTOR_STATIONS }, (_, i) => station(zRear + (bodyEnd - zRear) * i / DEFLECTOR_STATIONS, width)),
    ...Array.from({ length: DEFLECTOR_NOSE_STATIONS + 1 }, (_, i) => {
      const a = (i * Math.PI) / (2 * DEFLECTOR_NOSE_STATIONS);
      return station(bodyEnd + DEFLECTOR_NOSE_D * Math.sin(a), width - DEFLECTOR_NOSE_W * (1 - Math.cos(a)));
    }),
  ];
  const mid = (zNose + zRear) / 2;
  body.add(loftClosedSections(rows, [0, (bottom(mid) + top(mid)) / 2, mid]), C.paint);
  const capCenter = (row: readonly Pt3[]): Pt3 => [0, (row[0][1] + row[row.length - 1][1]) / 2, row[0][2]];
  const nose = rows[rows.length - 1];
  const tail = rows[0];
  body.add(fan([...nose, nose[0]], capCenter(nose), [0, noseY, zNose + 1]), C.paint);
  body.add(fan([...tail, tail[0]], capCenter(tail), [0, d.hgt, zRear - 1]), C.paint);

  const noseHalf = width - DEFLECTOR_NOSE_W;
  for (const x of [-0.45, 0, 0.45]) {
    addBox(trim, C.amber, [x, lipY - 0.045, zNose + 0.001], [ROOF_DEFLECTOR_MARKER_W, ROOF_DEFLECTOR_MARKER_H, ROOF_DEFLECTOR_MARKER_D]);
  }
  addBox(trim, C.rubber, [0, noseY + 0.012, zNose - 0.002], [2 * noseHalf - 0.10, ROOF_DEFLECTOR_SEAL_H, ROOF_DEFLECTOR_SEAL_D]);
}

function sideWindowRange(d: Dims): Pt {
  const zFront = d.cabFront - CAB_WINDOW_FRONT_INSET;
  return [zFront - CAB_WINDOW_LEN, zFront];
}

const WINDOW_RADIUS = 0.07;
const WINDOW_FRAME = 0.035;
const WINDOW_FRAME_DEPTH = 0.026;
const DOOR_GAP = 0.02;
const DOOR_RADIUS = 0.07;
const DOOR_ARCH_GAP = 0.12;
const DOOR_BOTTOM_LIFT = 0.06;
const DOOR_ARCH_STEPS = 16;
const SEAM_W = 0.012;
const SEAM_LIFT = 0.002;

function clipZ(poly: readonly Pt[], z: number, keepBelow: boolean): Pt[] {
  const inside = (p: Pt): boolean => keepBelow ? p[0] <= z : p[0] >= z;
  const out: Pt[] = [];
  poly.forEach((cur, i) => {
    const prev = poly[(i + poly.length - 1) % poly.length];
    if (inside(cur) !== inside(prev)) {
      const t = (z - prev[0]) / (cur[0] - prev[0]);
      out.push([z, prev[1] + (cur[1] - prev[1]) * t]);
    }
    if (inside(cur)) out.push(cur);
  });
  return out;
}

function sideSlab(outer: readonly Pt[], holes: readonly (readonly Pt[])[], xOuter: number, depth: number, side: number): THREE.BufferGeometry {
  const flip = (points: readonly Pt[]): THREE.Vector2[] => points.map(([z, y]) => new THREE.Vector2(side * z, y));
  const shape = new THREE.Shape(flip(outer));
  for (const hole of holes) shape.holes.push(new THREE.Path(flip(hole)));
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, steps: 1, curveSegments: 1 })
    .rotateY(-side * Math.PI / 2)
    .translate(side * xOuter, 0, 0);
}

function sideRibbon(points: readonly Pt[], x: number, side: number, width: number): THREE.BufferGeometry {
  const n = points.length;
  const offset = points.map((cur, i): [Pt, Pt] => {
    const prev = points[(i + n - 1) % n];
    const next = points[(i + 1) % n];
    const normal = (a: Pt, b: Pt): Pt => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [(b[1] - a[1]) / len, -(b[0] - a[0]) / len];
    };
    const n0 = normal(prev, cur);
    const n1 = normal(cur, next);
    const mz = n0[0] + n1[0];
    const my = n0[1] + n1[1];
    const len = Math.hypot(mz, my) || 1;
    const scale = (width / 2) / Math.max(0.5, (mz * n1[0] + my * n1[1]) / len);
    const dz = (mz / len) * scale;
    const dy = (my / len) * scale;
    return [[cur[0] - dz, cur[1] - dy], [cur[0] + dz, cur[1] + dy]];
  });
  const positions: number[] = [];
  const push = ([z, y]: Pt): void => {
    positions.push(side * x, y, z);
  };
  for (let i = 0; i < n; i++) {
    const [a0, a1] = offset[i];
    const [b0, b1] = offset[(i + 1) % n];
    const tris: Pt[] = side > 0 ? [a0, b1, b0, a0, a1, b1] : [a0, b0, b1, a0, b1, a1];
    tris.forEach(push);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return orientFacing(geo, side);
}

function orientFacing(geo: THREE.BufferGeometry, side: number): THREE.BufferGeometry {
  const normals = geo.getAttribute('normal');
  if (normals.count > 0 && normals.getX(0) * side >= 0) return geo;
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i += 3) {
    for (const attr of [pos, normals]) {
      const x = attr.getX(i + 1), y = attr.getY(i + 1), z = attr.getZ(i + 1);
      attr.setXYZ(i + 1, attr.getX(i + 2), attr.getY(i + 2), attr.getZ(i + 2));
      attr.setXYZ(i + 2, x, y, z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

interface CabSideLayout {
  window: Pt[];
  frame: Pt[];
  divider: Pt[];
  panes: Pt[][];
  door: Pt[];
  rearZ: number;
}

function cabSideLayout(d: Dims, slots: readonly StylizedWheelSlot[]): CabSideLayout {
  const [z0, z1] = sideWindowRange(d);
  const slant = RAKE_DEPTH * (d.winTop - d.belt) / (d.screenTop - d.screenBase);
  const window = roundCorners([[z0, d.belt], [z1 + slant, d.belt], [z1, d.winTop], [z0, d.winTop]], WINDOW_RADIUS, 4);
  const f = WINDOW_FRAME;
  const frame = roundCorners([[z0 - f, d.belt - f], [z1 + slant + f, d.belt - f], [z1 + f, d.winTop + f], [z0 - f, d.winTop + f]], WINDOW_RADIUS + f, 4);
  const split = z1 - CAB_WINDOW_QUARTER;
  const divider: Pt[] = [[split - PILLAR_W / 2, d.belt - 0.01], [split + PILLAR_W / 2, d.belt - 0.01], [split + PILLAR_W / 2, d.winTop + 0.01], [split - PILLAR_W / 2, d.winTop + 0.01]];
  const panes = [clipZ(window, split - PILLAR_W / 2, true), clipZ(window, split + PILLAR_W / 2, false)];

  const g = f + DOOR_GAP;
  const rearZ = z0 - g;
  const top = d.winTop + g;
  const frontLow = z1 + slant + g;
  const frontTop = z1 + g;
  const bottom = d.cabBottom + DOOR_BOTTOM_LIFT;
  const arch = archLayoutFor(d, slots).find((a) => a.side === 1);
  let lower: Pt[] = [[rearZ, bottom]];
  if (arch) {
    const rx = arch.rx + DOOR_ARCH_GAP;
    const ry = arch.ry + DOOR_ARCH_GAP;
    const from = Math.acos(THREE.MathUtils.clamp((rearZ - arch.z) / rx, -1, 1));
    const to = Math.asin(THREE.MathUtils.clamp((bottom - arch.cy) / ry, -1, 1));
    lower = Array.from({ length: DOOR_ARCH_STEPS + 1 }, (_, i): Pt => {
      const a = from + (to - from) * i / DOOR_ARCH_STEPS;
      return [arch.z + rx * Math.cos(a), arch.cy + ry * Math.sin(a)];
    });
  }
  const door = roundCorners([[rearZ, top], ...lower, [frontLow, bottom], [frontLow, d.belt - g], [frontTop, top]], DOOR_RADIUS, 3);
  return { window, frame, divider, panes, door, rearZ };
}

export function addCabWindows(trim: PartBin, glass: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const layout = cabSideLayout(d, slots);
  const glassX = d.cabShellX + CAB_GLASS_LIFT;
  const frameX = glassX + 0.004;
  const handleZ = layout.rearZ + DOOR_GAP + WINDOW_FRAME + 0.02;
  for (const side of SIDES) {
    layout.panes.forEach((pane, index) => {
      trim.add(sideShape(pane, side * (glassX - CAB_BACKING_GAP), side), BACKING.interior);
      glass.add(sideShape(pane, side * glassX, side), index === 0 ? GLASS_TINT.side : GLASS_TINT.quarter);
    });
    trim.add(sideSlab(layout.frame, [layout.window], frameX, WINDOW_FRAME_DEPTH, side), C.pillar);
    trim.add(sideSlab(layout.divider, [], frameX, WINDOW_FRAME_DEPTH, side), C.pillar);
    trim.add(sideRibbon(layout.door, d.cabShellX + SEAM_LIFT, side, SEAM_W), C.seal);
    sidePanel(trim, C.seal, side, d.cabShellX + 0.016, 0.016, handleZ, handleZ + 0.21, d.belt - HANDLE_LIFT - 0.045, d.belt - HANDLE_LIFT + 0.045);
    sidePanel(trim, C.chrome, side, d.cabShellX + 0.024, 0.014, handleZ + 0.03, handleZ + 0.18, d.belt - HANDLE_LIFT - 0.014, d.belt - HANDLE_LIFT + 0.014);
  }
}

function tube(from: Vec3, to: Vec3, radius: number): THREE.BufferGeometry {
  const start = new THREE.Vector3(...from);
  const dir = new THREE.Vector3(...to).sub(start);
  const geo = new THREE.CylinderGeometry(radius, radius, dir.length(), 8, 1, false);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize()));
  return geo.translate(start.x + dir.x / 2, start.y + dir.y / 2, start.z + dir.z / 2);
}

function mirrorHead(trim: PartBin, x: number, y: number, z: number, w: number, h: number): void {
  addChamfer(trim, C.mirror, [x, y, z], [w, h, 0.09], 0.03);
  trim.add(quad(w - 0.07, h - 0.07, x, y, z - 0.0455, -1), C.frame);
  trim.add(quad(w - 0.09, h - 0.09, x, y, z - 0.047, -1), C.mirrorFace);
}

export function addCabMirrors(trim: PartBin, d: Dims): void {
  const y = d.screenTop - MIRROR_LIFT;
  const z = d.cabFront - MIRROR_Z;
  const armOuter = d.cabHW + MIRROR_ARM;
  const housingX = armOuter + 0.07;
  const headZ = z + MIRROR_DROP;
  const lowerY = y - MIRROR_LOWER_DROP;
  const rootX = d.cabShellX - 0.03;
  const root = (yy: number): number => cabEndZ(d, 1, rootX, yy) - 0.03;
  for (const side of SIDES) {
    trim.add(tube([side * rootX, y + 0.06, root(y + 0.06)], [side * housingX, y + 0.16, headZ + 0.02], 0.016), C.mirror);
    trim.add(tube([side * rootX, y - 0.22, root(y - 0.22)], [side * housingX, lowerY - 0.02, headZ + 0.02], 0.016), C.mirror);
    mirrorHead(trim, side * housingX, y, headZ, 0.26, 0.46);
    mirrorHead(trim, side * (housingX - 0.01), lowerY, headZ, 0.20, 0.17);
  }
}

const BUMPER_WRAP = 0.36;
const BUMPER_CORNER_W = 0.21;
const BUMPER_CORNER_D = 0.30;
const BUMPER_CORNER_STEPS = 8;

function wrappedBumper(half: number, front: number, back: number, cw: number, cd: number, y0: number, y1: number, bevel: number): THREE.BufferGeometry {
  const corner = Array.from({ length: BUMPER_CORNER_STEPS + 1 }, (_, i): Pt => {
    const a = (i * Math.PI) / (2 * BUMPER_CORNER_STEPS);
    return [half - cw + cw * Math.sin(a), front - cd + cd * Math.cos(a)];
  });
  const plan: Pt[] = [[-half, back], ...corner.map(([x, z]): Pt => [-x, z]).reverse(), ...corner, [half, back]];
  const shape = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: y1 - y0 - 2 * bevel,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
    steps: 1,
    curveSegments: 1,
  }).rotateX(-Math.PI / 2).translate(0, y0 + bevel, 0);
  return toCreasedNormals(geo, (40 * Math.PI) / 180);
}

export function addCabFront(body: PartBin, trim: PartBin, glass: PartBin, d: Dims): void {
  const bumperBottom = d.bumperBottom;
  const bumperTop = d.bumperTop;
  const valanceTop = bumperBottom + BUMPER_VALANCE_H;
  const bumperFront = d.cabFront + BUMPER_PROUD;
  const bumperHalf = d.cabHW - 0.015;
  const wrapBack = d.cabFront - BUMPER_WRAP;

  body.add(wrappedBumper(bumperHalf, bumperFront, wrapBack, BUMPER_CORNER_W, BUMPER_CORNER_D, valanceTop, bumperTop, BUMPER_BEVEL), C.paint);
  trim.add(wrappedBumper(bumperHalf - 0.03, bumperFront - 0.016, wrapBack + 0.02, BUMPER_CORNER_W - 0.02, BUMPER_CORNER_D - 0.02, bumperBottom, valanceTop, 0.02), C.bumper);
  addBox(trim, C.seal, [0, bumperTop - 0.014, bumperFront + 0.001], [2 * (bumperHalf - BUMPER_CORNER_W), 0.012, 0.002]);

  addBox(trim, C.grilleBack, [0, bumperBottom + 0.067, bumperFront - 0.030], [BUMPER_INTAKE_W, BUMPER_INTAKE_H, 0.014]);
  for (const x of [-0.26, 0, 0.26]) addBox(trim, C.slat, [x, bumperBottom + 0.067, bumperFront - 0.026], [0.022, BUMPER_INTAKE_H - 0.008, 0.010]);

  const plateY = (bumperBottom + bumperTop) / 2;
  addBox(trim, C.plateBack, [0, plateY, bumperFront + 0.001], [PLATE_W + 0.05, PLATE_H + 0.05, 0.008]);
  addBox(trim, C.plate, [0, plateY, bumperFront + 0.005], [PLATE_W, PLATE_H, 0.006]);
  addBox(trim, C.frame, [0, bumperTop - 0.045, bumperFront + 0.004], [0.18, 0.032, 0.012]);
  addBox(trim, C.lens, [0, bumperTop - 0.045, bumperFront + 0.011], [0.13, 0.014, 0.004]);

  addBox(trim, C.roofRail, [0, bumperTop + BUMPER_STEP_H * 0.4, bumperFront - 0.05], [BUMPER_STEP_W, BUMPER_STEP_H, BUMPER_STEP_D]);

  addFrontFogLamps(trim, bumperFront, FOG_Y);
  for (const side of SIDES) addBox(trim, C.frame, [side * 0.88, bumperBottom + 0.045, bumperFront - 0.030], [0.10, 0.06, 0.05]);
  addFrontGrille(trim, d);
  addFrontLamps(trim, d);

  addWindscreen(trim, glass, d);

  const [wiperFrom, wiperTo] = cabRake(d, d.screenBase + 0.10, d.screenBase + 0.14);
  for (const side of SIDES) rakedBox(trim, C.wiper, wiperFrom, wiperTo, 0.70, 0.012, WIPER_OFFSET, side * 0.44);
}

export function addCabSideVent(trim: PartBin, d: Dims): void {
  const z0 = d.cabRear + 0.04;
  const z1 = d.cabRear + 0.16;
  const y0 = d.cabBottom + 0.78;
  const y1 = d.cabBottom + 1.28;
  const x = d.cabShellX + CAB_TRIM_LIFT;
  for (const side of SIDES) {
    sidePanel(trim, C.frame, side, x, 0.02, z0, z1, y0, y1);
    for (let i = 0; i < 3; i++) {
      const z = z0 + 0.03 + i * 0.035;
      sidePanel(trim, C.slat, side, x + 0.004, 0.015, z - 0.008, z + 0.008, y0 + 0.03, y1 - 0.03);
    }
  }
}

export function addCabSteps(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const front = slots.find((slot) => slot.front);
  const z = front ? front.z - archRx(front) - ARCH_LIP_BOTTOM - STEP_ARCH_GAP : d.cabFront - 0.20;
  for (const y of [d.cabBottom - 0.20, d.cabBottom - 0.04]) {
    addBox(trim, C.step, [d.cabShellX + 0.05, y, z], [STEP_W, STEP_H, STEP_Z]);
  }
  for (const dz of [-STEP_Z / 2 + 0.02, STEP_Z / 2 - 0.02]) {
    addBox(trim, C.frame, [d.cabShellX + 0.03, d.cabBottom - 0.10, z + dz], [0.03, 0.20, 0.03]);
  }
}

export function repeaterAnchor(d: Dims): { x: number; y: number; z: number } {
  return {
    x: d.cabShellX + CAB_TRIM_LIFT + 0.004,
    y: d.cabBottom + 0.60,
    z: d.cabFront - 0.42,
  };
}

export function addCabSideRepeater(trim: PartBin, d: Dims): void {
  const at = repeaterAnchor(d);
  for (const side of SIDES) {
    sidePanel(trim, C.frame, side, at.x, 0.02, at.z - 0.09, at.z + 0.09, at.y - 0.06, at.y + 0.06);
    sidePanel(trim, C.amber, side, at.x + 0.004, 0.018, at.z - 0.07, at.z + 0.07, at.y - 0.04, at.y + 0.04);
  }
}

export function addCabShadow(trim: PartBin, d: Dims): void {
  addBox(trim, C.shadow, [0, (d.cabBottom + d.cabRoof) / 2, (d.cabRear + d.boxFront) / 2], [2 * (d.shellX - 0.02), d.cabRoof - d.cabBottom, d.cabRear - d.boxFront - 0.01]);
}
