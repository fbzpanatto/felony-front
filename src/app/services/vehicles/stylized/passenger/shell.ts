import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PartBin, extrudeProfile, sideShape } from '../kit';
import { WheelArch, WheelArchStyle, archOutlineInset, cutArches } from '../arches';
import { freeSpans, sidePanel } from './draw';

const SLAB_BEVEL_SEGMENTS = 2;
const SLAB_CREASE_DEG = 50;
const WELL_LINING = 0.02;
const WELL_HIDDEN = 0.004;
const WELL_RECESS = 0.08;

export interface BodySideOptions {
  shellX: number;
  bottomY: number;
  coreBevel: number;
  sideBevel: number;
  paint: number;
  archDark: number;
  coreSteps: number;
  sideSteps: number;
}

function flattenFlankNormals(geo: THREE.BufferGeometry, width: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nor = geo.getAttribute('normal');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (Math.abs(x) >= width / 2 - 1e-6) nor.setXYZ(i, Math.sign(x), 0, 0);
  }
  return geo;
}

export function roundedSlab(profile: readonly Pt[], width: number, bevel: number, steps: number = 1): THREE.BufferGeometry {
  if (steps <= 1) return flattenFlankNormals(extrudeProfile(profile, width, bevel, SLAB_BEVEL_SEGMENTS, SLAB_CREASE_DEG), width);
  const shape = new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y)));
  const depth = width - 2 * bevel;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: SLAB_BEVEL_SEGMENTS,
    steps,
    curveSegments: 1,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(depth / 2, 0, 0);
  return flattenFlankNormals(toCreasedNormals(geo, (SLAB_CREASE_DEG * Math.PI) / 180), width);
}

function addWellLiners(trim: PartBin, arches: readonly WheelArch[], style: WheelArchStyle, bottomY: number, shellX: number, wallX: number, dark: number): void {
  for (const arch of arches) {
    const inner = archOutlineInset(arch, -WELL_LINING, bottomY, style);
    const outer = archOutlineInset(arch, WELL_HIDDEN, bottomY, style);
    const depth = shellX - WELL_RECESS - wallX;
    trim.add(extrudeProfile([...inner, ...outer.slice().reverse()], depth, 0).translate(arch.side * (wallX + depth / 2), 0, 0), dark);
    trim.add(sideShape(inner, arch.side * wallX, arch.side), dark);
  }
}

/** `profile[0] -> profile[1]` must be the bottom edge, rear to front: cutArches inserts the notches between them. */
export function addBodySides(
  body: PartBin,
  trim: PartBin,
  profile: readonly Pt[],
  arches: readonly WheelArch[],
  style: WheelArchStyle,
  o: BodySideOptions,
): number {
  if (arches.length === 0) {
    body.add(roundedSlab(profile, 2 * o.shellX, o.sideBevel, o.sideSteps), o.paint);
    return o.shellX;
  }
  const wallX = Math.min(...arches.map((arch) => arch.innerWallX));
  body.add(roundedSlab(profile, 2 * wallX, o.coreBevel, o.coreSteps), o.paint);
  const slats = cutArches(profile, arches);
  const width = o.shellX - wallX + o.sideBevel + o.coreBevel;
  const center = (o.shellX + wallX - o.sideBevel - o.coreBevel) / 2;
  for (const side of SIDES) {
    body.add(roundedSlab(slats, width, o.sideBevel, o.sideSteps).translate(side * center, 0, 0), o.paint);
  }
  addWellLiners(trim, arches, style, o.bottomY, o.shellX, wallX, o.archDark);
  return wallX;
}

export interface SkirtOptions {
  outerX: number;
  bottomY: number;
  zLo: number;
  zHi: number;
  height: number;
  thick: number;
  color: number;
  stripColor: number;
}

export function addSkirt(trim: PartBin, arches: readonly WheelArch[], style: WheelArchStyle, o: SkirtOptions): void {
  const blocked: Pt[] = arches
    .filter((arch) => arch.side === 1)
    .map((arch): Pt => [arch.z - arch.rx - style.lipBottom, arch.z + arch.rx + style.lipBottom])
    .sort((a, b) => a[0] - b[0]);
  const top = o.bottomY + o.height;
  for (const side of SIDES) {
    for (const [a, b] of freeSpans(o.zLo, o.zHi, blocked)) {
      if (b - a < 0.05) continue;
      sidePanel(trim, o.color, side, o.outerX, o.thick, a, b, o.bottomY, top - 0.04);
      sidePanel(trim, o.stripColor, side, o.outerX + 0.006, o.thick, a, b, top - 0.04, top);
    }
  }
}
