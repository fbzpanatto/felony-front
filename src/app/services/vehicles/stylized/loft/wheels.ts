import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PartBin } from '../kit';
import { SIDES } from '../types';
import { C } from './materials';

const TIRE_SEGMENTS = 44;
const SPOKE_ROOT = 0.13;
const SPOKE_TIP = 0.72;
const SPOKE_FACE = 0.40;
const SPOKE_THICK = 0.05;
const SPOKE_BEVEL = 0.012;
const SPOKE_DISH = 0.11;
const LUG_R = 0.023;

export interface LoftWheelBins {
  tire: PartBin;
  metal: PartBin;
}

function lathe(points: readonly (readonly [number, number])[]): THREE.BufferGeometry {
  const profile = points.map(([r, a]) => new THREE.Vector2(r, a));
  return new THREE.LatheGeometry(profile, TIRE_SEGMENTS).rotateZ(Math.PI / 2);
}

function mirrored(half: readonly (readonly [number, number])[]): [number, number][] {
  const back = half.slice().reverse().map(([r, a]): [number, number] => [r, -a]);
  return [...half.map(([r, a]): [number, number] => [r, a]), ...back].reverse();
}

/** Pneu com ombro e flanco arredondados, tambor do aro fundo e disco de freio. */
export function addWheelBarrel(bins: LoftWheelBins, rimColor: number = C.rim, rimShare: number = 1): void {
  bins.tire.add(lathe(mirrored([
    [0.73 * rimShare, 0.47], [0.76 * rimShare, 0.495], [0.84, 0.50], [0.92, 0.485], [0.965, 0.45], [0.99, 0.40], [1.0, 0.32], [1.0, 0.12],
  ])), C.tire);
  bins.metal.add(lathe(mirrored([
    [0.60, 0.20], [0.655, 0.36], [0.69, 0.46], [0.725, 0.495], [0.745, 0.49], [0.74, 0.47],
  ].map(([r, a]): [number, number] => [r * rimShare, a]))), rimColor);
  for (const side of SIDES) {
    bins.metal.add(new THREE.CircleGeometry(0.62 * rimShare, 32).rotateY((side * Math.PI) / 2).translate(side * 0.20, 0, 0), C.rimDark);
    bins.metal.add(new THREE.RingGeometry(0.2, 0.54 * rimShare, 32).rotateY((side * Math.PI) / 2).translate(side * 0.215, 0, 0), C.brake);
    bins.metal.add(new THREE.CylinderGeometry(0.15, 0.17, 0.26, 18).rotateZ(Math.PI / 2).translate(side * 0.36, 0, 0), C.hub);
    bins.metal.add(new THREE.CircleGeometry(0.15, 18).rotateY((side * Math.PI) / 2).translate(side * 0.492, 0, 0), C.hub);
  }
}

export interface SpokeStyle {
  count: number;
  fork?: number;
  rootWidth: number;
  tipWidth: number;
  color: number;
}

function spoke(side: number, angle: number, rootWidth: number, tipWidth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(SPOKE_ROOT, -rootWidth / 2);
  shape.lineTo(SPOKE_TIP, -tipWidth / 2);
  shape.lineTo(SPOKE_TIP, tipWidth / 2);
  shape.lineTo(SPOKE_ROOT, rootWidth / 2);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: SPOKE_THICK,
    steps: 1,
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: SPOKE_BEVEL,
    bevelSize: SPOKE_BEVEL,
    bevelOffset: -SPOKE_BEVEL,
    bevelSegments: 2,
  });
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    pos.setZ(i, pos.getZ(i) + (pos.getX(i) - SPOKE_ROOT) * SPOKE_DISH);
  }
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(0, c, s),
    new THREE.Vector3(0, -s * side, c * side),
    new THREE.Vector3(side, 0, 0),
  );
  geo.applyMatrix4(basis).translate(side * SPOKE_FACE, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/** Raios moldados com caída para o centro, parafusos e tampa central. */
export function addSpokes(bin: PartBin, side: number, style: SpokeStyle): void {
  for (let i = 0; i < style.count; i++) {
    const a = (i / style.count) * Math.PI * 2;
    const forks = style.fork ? [-style.fork, style.fork] : [0];
    for (const fork of forks) bin.add(spoke(side, a + fork, style.rootWidth, style.tipWidth), style.color);
    const lug = a + Math.PI / style.count;
    bin.add(new THREE.CylinderGeometry(LUG_R, LUG_R, 0.03, 8).rotateZ(Math.PI / 2).translate(side * 0.50, Math.cos(lug) * 0.1, Math.sin(lug) * 0.1), C.lug);
  }
}

export function mergeWheelBins(bins: LoftWheelBins): THREE.BufferGeometry {
  const tire = bins.tire.build();
  const metal = bins.metal.build();
  const merged = mergeGeometries([tire, metal], true);
  tire.dispose();
  metal.dispose();
  return merged ?? new THREE.BufferGeometry();
}
