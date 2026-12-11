import * as THREE from 'three';
import { SIDES } from '../types';
import { PartBin, sideDisc } from '../kit';
import { C } from '../passenger/materials';

const SPOKES = 10;
const LUGS = 5;
const LATHE_SEGMENTS = 28;
const TIRE_PROFILE: readonly (readonly [number, number])[] = [
  [0.65, -0.50], [0.82, -0.50], [0.93, -0.46], [1.00, -0.34],
  [1.00, 0.34], [0.93, 0.46], [0.82, 0.50], [0.65, 0.50], [0.65, -0.50],
];

export function drawTaxiWheel(bin: PartBin): void {
  bin.add(
    new THREE.LatheGeometry(TIRE_PROFILE.map(([r, a]) => new THREE.Vector2(r, a)), LATHE_SEGMENTS).rotateZ(-Math.PI / 2),
    C.tire,
  );
  bin.add(new THREE.CylinderGeometry(0.64, 0.64, 0.84, 24, 1, true).rotateZ(Math.PI / 2), C.rim);
  for (const side of SIDES) {
    bin.add(sideDisc(0.64, 24, side, 0.40, 0, 0), C.brakeDrum);
    bin.add(new THREE.TorusGeometry(0.64, 0.028, 4, 28).rotateY(Math.PI / 2).translate(side * 0.455, 0, 0), C.steel);
    for (let i = 0; i < SPOKES; i++) {
      const a = (i / SPOKES) * Math.PI * 2;
      const spoke = new THREE.BoxGeometry(0.03, 0.46, 0.085).translate(0, 0, 0.40).rotateX(a);
      bin.add(spoke.translate(side * 0.452, 0, 0), C.steel);
    }
    bin.add(new THREE.CylinderGeometry(0.21, 0.23, 0.04, 20).rotateZ(Math.PI / 2).translate(side * 0.452, 0, 0), C.trimRing);
    for (let i = 0; i < LUGS; i++) {
      const a = (i / LUGS) * Math.PI * 2 + Math.PI / 2;
      const lug = new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8).rotateZ(Math.PI / 2);
      bin.add(lug.translate(side * 0.478, Math.sin(a) * 0.12, Math.cos(a) * 0.12), C.hub);
    }
    bin.add(sideDisc(0.07, 14, side, 0.49, 0, 0), C.rim);
  }
}
