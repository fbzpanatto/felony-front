import * as THREE from 'three';
import { SIDES } from '../types';
import { PartBin, sideDisc } from '../kit';
import { C } from '../passenger/materials';

const SPOKES = 5;
const TIRE_PROFILE: readonly (readonly [number, number])[] = [
  [0.70, -0.50], [0.88, -0.50], [0.96, -0.45], [1.00, -0.32],
  [1.00, 0.32], [0.96, 0.45], [0.88, 0.50], [0.70, 0.50], [0.70, -0.50],
];

export function drawApexWheel(bin: PartBin): void {
  bin.add(new THREE.LatheGeometry(TIRE_PROFILE.map(([r, a]) => new THREE.Vector2(r, a)), 28).rotateZ(-Math.PI / 2), C.tire);
  bin.add(new THREE.CylinderGeometry(0.69, 0.69, 0.84, 24, 1, true).rotateZ(Math.PI / 2), C.rim);
  for (const side of SIDES) {
    bin.add(sideDisc(0.69, 24, side, 0.40, 0, 0), C.brakeDrum);
    bin.add(new THREE.TorusGeometry(0.69, 0.03, 4, 28).rotateY(Math.PI / 2).translate(side * 0.43, 0, 0), C.trimRing);
    for (let i = 0; i < SPOKES; i++) {
      const spoke = new THREE.BoxGeometry(0.05, 0.2, 0.62).translate(0, 0, 0.36).rotateX((i / SPOKES) * Math.PI * 2);
      bin.add(spoke.translate(side * 0.45, 0, 0), C.steel);
    }
    bin.add(sideDisc(0.16, 16, side, 0.48, 0, 0), C.hub);
  }
}
