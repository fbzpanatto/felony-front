import * as THREE from 'three';
import { Pt3, SIDES } from '../types';
import { PartBin } from '../kit';
import { C } from './materials';

const BACK_CUT = -0.52;
const ROUND = 0.78;

function housing(soft: number): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const shape = (v: number): number => Math.sign(v) * Math.pow(Math.abs(v), soft);
    pos.setXYZ(i, shape(pos.getX(i)), shape(pos.getY(i)), Math.max(BACK_CUT, shape(pos.getZ(i))));
  }
  geo.computeVertexNormals();
  return geo;
}

/** Retrovisor: carcaça na cor do carro com traseira plana, espelho e braço afilado. */
export function addMirrors(body: PartBin, trim: PartBin, anchor: Pt3, capColor: number = C.paint, soft: number = ROUND): void {
  const [baseX, y, z] = anchor;
  for (const s of SIDES) {
    const x = s * (baseX + 0.135);
    body.add(housing(soft).scale(0.098, 0.056, 0.082).translate(x, y + 0.03, z), capColor);
    trim.add(new THREE.SphereGeometry(1, 12, 8).scale(0.10, 0.017, 0.03).translate(s * (baseX + 0.05), y + 0.012, z - 0.004), C.mirror);
    trim.add(new THREE.CircleGeometry(1, 24).scale(0.082, 0.042, 1).rotateY(Math.PI).translate(x, y + 0.03, z + BACK_CUT * 0.082 - 0.002), C.mirrorFace);
  }
}
