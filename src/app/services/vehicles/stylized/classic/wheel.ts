import * as THREE from 'three';
import { SIDES } from '../types';
import { PartBin, sideDisc } from '../kit';
import { C } from '../passenger/materials';

/** Perfil do pneu em coordenadas [raio, posição no eixo x]; raio 1 na banda de rodagem. */
export const TIRE: readonly (readonly [number, number])[] = [
  [0.70, -0.50], [0.86, -0.50], [0.95, -0.46], [1.00, -0.34],
  [1.00, 0.34], [0.95, 0.46], [0.86, 0.50], [0.70, 0.50], [0.70, -0.50],
];

export interface TireBaseOptions {
  profile?: readonly (readonly [number, number])[];
  rimR: number;
  halfWidth: number;
  segments?: number;
}

/** Pneu, barril da roda e aros cromados. Desenhado no espaço unitário (raio 1, largura 1). */
export function addTireBase(bin: PartBin, o: TireBaseOptions): void {
  const segments = o.segments ?? 32;
  bin.add(
    new THREE.LatheGeometry((o.profile ?? TIRE).map(([r, a]) => new THREE.Vector2(r, a)), segments).rotateZ(-Math.PI / 2),
    C.tire,
  );
  bin.add(new THREE.CylinderGeometry(o.rimR, o.rimR, o.halfWidth * 2, segments, 1, true).rotateZ(Math.PI / 2), C.rim);
  bin.add(new THREE.CylinderGeometry(o.rimR * 0.995, o.rimR * 0.995, 0.02, segments).rotateZ(Math.PI / 2), C.arch);
  for (const side of SIDES) {
    bin.add(new THREE.TorusGeometry(o.rimR, 0.018, 5, segments).rotateY(Math.PI / 2).translate(side * o.halfWidth * 0.99, 0, 0), C.trimRing);
  }
}

export interface SpokeOptions {
  count: number;
  faceX: number;
  innerR: number;
  outerR: number;
  width: number;
  depth: number;
  color: number;
  offset?: number;
  taper?: number;
  thick?: number;
}

/** Raios retangulares ou afilados de uma face de roda. */
export function addSpokes(bin: PartBin, o: SpokeOptions): void {
  const taper = o.taper ?? 1;
  for (let i = 0; i < o.count; i++) {
    const angle = (i / o.count) * Math.PI * 2 + (o.offset ?? 0);
    const shape = new THREE.Shape();
    const inner = o.width / 2;
    const outer = (o.width / 2) * taper;
    shape.moveTo(-inner, o.innerR);
    shape.lineTo(inner, o.innerR);
    shape.lineTo(outer, o.outerR);
    shape.lineTo(-outer, o.outerR);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: o.depth, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008,
      bevelOffset: -0.008, bevelSegments: 2, steps: 1, curveSegments: 1,
    });
    geo.translate(0, 0, -o.depth / 2);
    for (const side of SIDES) {
      bin.add(geo.clone().rotateY((side * Math.PI) / 2).rotateX(angle).translate(side * o.faceX, 0, 0), o.color);
    }
    geo.dispose();
  }
}

/** Disco de freio, pinça e cubo. */
export function addBrake(bin: PartBin, faceX: number, discR: number, hubR: number, caliperAngle = Math.PI * 0.72): void {
  for (const side of SIDES) {
    bin.add(new THREE.CylinderGeometry(discR, discR, 0.055, 24).rotateZ(Math.PI / 2).translate(side * faceX * 0.55, 0, 0), C.steel);
    bin.add(new THREE.BoxGeometry(0.06, 0.11, 0.16).rotateX(caliperAngle).translate(side * faceX * 0.55, Math.cos(caliperAngle) * discR * 0.82, Math.sin(caliperAngle) * discR * 0.82), C.arch);
    bin.add(new THREE.CylinderGeometry(hubR, hubR, 0.05, 20).rotateZ(Math.PI / 2).translate(side * faceX, 0, 0), C.hub);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      bin.add(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 8).rotateZ(Math.PI / 2).translate(side * (faceX + 0.03), Math.cos(a) * hubR * 0.62, Math.sin(a) * hubR * 0.62), C.trimRing);
    }
  }
}
