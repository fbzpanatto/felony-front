import * as THREE from 'three';
import { SIDES } from '../types';
import { PartBin, sideDisc } from '../kit';
import { C } from '../passenger/materials';

const COVER_RIBS = 10;
const LUGS = 5;
const LATHE_SEGMENTS = 48;
const TIRE_PROFILE: readonly (readonly [number, number])[] = [
  [0.78, -0.50], [0.88, -0.50], [0.96, -0.45], [1.00, -0.32],
  [1.00, 0.32], [0.96, 0.45], [0.88, 0.50], [0.78, 0.50], [0.78, -0.50],
];

export function drawKanjoWheel(bin: PartBin): void {
  bin.add(
    new THREE.LatheGeometry(TIRE_PROFILE.map(([r, a]) => new THREE.Vector2(r, a)), LATHE_SEGMENTS).rotateZ(-Math.PI / 2),
    C.tire,
  );
  bin.add(new THREE.CylinderGeometry(0.775, 0.775, 0.84, 24, 1, true).rotateZ(Math.PI / 2), C.rim);
  for (const side of SIDES) {
    bin.add(sideDisc(0.63, 40, side, 0.34, 0, 0), C.steel);
    bin.add(new THREE.TorusGeometry(0.775, 0.03, 4, 28).rotateY(Math.PI / 2).translate(side * 0.43, 0, 0), C.tailRed);
    bin.add(new THREE.BoxGeometry(0.10,0.36,0.18).translate(side*0.36,0,0.50),C.tailRed);
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2;
      bin.add(sideDisc(0.018, 6, side, 0.345, Math.sin(a)*0.54, Math.cos(a)*0.54), C.arch);
    }
    for (let i = 0; i < COVER_RIBS; i++) {
      const rib = new THREE.BoxGeometry(0.06, 0.065, 0.57).translate(0, 0, 0.43).rotateX((i / COVER_RIBS) * Math.PI * 2);
      bin.add(rib.translate(side * 0.465, 0, 0), C.rim);
    }
    for (let i = 0; i < LUGS; i++) {
      const a = (i / LUGS) * Math.PI * 2 + Math.PI / 4;
      const lug = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 8).rotateZ(Math.PI / 2);
      bin.add(lug.translate(side * 0.485, Math.sin(a) * 0.22, Math.cos(a) * 0.22), C.hub);
    }
    bin.add(sideDisc(0.14, 16, side, 0.472, 0, 0), C.hub);
  }
}
