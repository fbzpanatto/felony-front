import * as THREE from 'three';
import { SIDES } from '../types';
import { PartBin, sideDisc } from '../kit';
import { C } from '../passenger/materials';

const COVER_RIBS = 8;
const LUGS = 4;
const LATHE_SEGMENTS = 28;
const TIRE_PROFILE: readonly (readonly [number, number])[] = [
  [0.70, -0.50], [0.88, -0.50], [0.96, -0.45], [1.00, -0.32],
  [1.00, 0.32], [0.96, 0.45], [0.88, 0.50], [0.70, 0.50], [0.70, -0.50],
];

export function drawRoninWheel(bin: PartBin): void {
  bin.add(
    new THREE.LatheGeometry(TIRE_PROFILE.map(([r, a]) => new THREE.Vector2(r, a)), LATHE_SEGMENTS).rotateZ(-Math.PI / 2),
    C.tire,
  );
  bin.add(new THREE.CylinderGeometry(0.69, 0.69, 0.84, 24, 1, true).rotateZ(Math.PI / 2), C.rim);
  for (const side of SIDES) {
    bin.add(sideDisc(0.69, 24, side, 0.40, 0, 0), C.brakeDrum);
    bin.add(new THREE.TorusGeometry(0.69, 0.03, 4, 28).rotateY(Math.PI / 2).translate(side * 0.43, 0, 0), C.trimRing);
    bin.add(new THREE.CylinderGeometry(0.62, 0.64, 0.05, 28).rotateZ(Math.PI / 2).translate(side * 0.435, 0, 0), C.rim);
    for (let i = 0; i < COVER_RIBS; i++) {
      const rib = new THREE.BoxGeometry(0.025, 0.07, 0.40).translate(0, 0, 0.40).rotateX((i / COVER_RIBS) * Math.PI * 2);
      bin.add(rib.translate(side * 0.465, 0, 0), C.steel);
    }
    for (let i = 0; i < LUGS; i++) {
      const a = (i / LUGS) * Math.PI * 2 + Math.PI / 4;
      const lug = new THREE.CylinderGeometry(0.045, 0.045, 0.03, 8).rotateZ(Math.PI / 2);
      bin.add(lug.translate(side * 0.485, Math.sin(a) * 0.22, Math.cos(a) * 0.22), C.hub);
    }
    bin.add(sideDisc(0.14, 16, side, 0.472, 0, 0), C.hub);
  }
}
