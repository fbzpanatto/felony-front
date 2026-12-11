import * as THREE from 'three';
import { Pt, Pt3, SIDES, StylizedWheelSlot } from '../types';
import { PartBin, addChamfer, makeMesh, mergeAll } from '../kit';
import { Dims, bodyHalfAt } from './dims';
import { C } from './materials';
import { faceZ, tubProfile } from './profile';
import { flatCap } from './swept';

export type Xy = readonly [number, number];

/** Painel convexo de até 5 cantos encostado na face inclinada do corpo. */
export function faceShape(
  corners: readonly Xy[],
  zAt: (y: number) => number,
  offset: number,
  facing: 1 | -1,
): THREE.BufferGeometry {
  const pts = corners.map(([x, y]) => [x, y, zAt(y) + facing * offset] as Pt3);
  // contorno espelhado inverte o sentido: normaliza para anti-horário
  let area = 0;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    area += corners[j][0] * corners[i][1] - corners[i][0] * corners[j][1];
  }
  if (area < 0) pts.reverse();
  const pos: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const tri: readonly Pt3[] = facing > 0 ? [pts[0], pts[i], pts[i + 1]] : [pts[0], pts[i + 1], pts[i]];
    for (const p of tri) pos.push(p[0], p[1], p[2]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Encolhe um polígono em direção ao centroide (para rebaixar lentes em nichos). */
function inset(corners: readonly Xy[], k: number): Xy[] {
  const cx = corners.reduce((a, [x]) => a + x, 0) / corners.length;
  const cy = corners.reduce((a, [, y]) => a + y, 0) / corners.length;
  return corners.map(([x, y]) => [cx + (x - cx) * k, cy + (y - cy) * k] as Xy);
}

function mirror(corners: readonly Xy[], side: number): Xy[] {
  return corners.map(([x, y]) => [side * x, y] as Xy);
}

/** Retângulo em (z,y) no plano x = side * x — para faces laterais. */
function sideQuad(z0: number, z1: number, y0: number, y1: number, x: number, side: number): THREE.BufferGeometry {
  return flatCap(
    [
      [z0, y0],
      [z1, y0],
      [z1, y1],
      [z0, y1],
    ],
    () => x,
    side,
  );
}

/** Farol: trapézio que abre para fora e sobe na ponta (assinatura do MK4). */
const LAMP: readonly Xy[] = [
  [0.418, 0.592],
  [0.9, 0.578],
  [0.922, 0.708],
  [0.448, 0.694],
];

const TAIL = { half: 0.78 } as const;

export function frontFaceAt(d: Dims): (y: number) => number {
  const profile = tubProfile(d);
  return (y) => faceZ(profile, y, 1);
}

export function rearFaceAt(d: Dims): (y: number) => number {
  const profile = tubProfile(d);
  return (y) => faceZ(profile, y, -1);
}

/** Frente: faróis, boca central, entradas do para-choque, lip e cúpula do capô. */
export function addFrontEnd(body: PartBin, trim: PartBin, d: Dims): void {
  const z = frontFaceAt(d);

  for (const side of SIDES) {
    const lamp = mirror(LAMP, side);
    trim.add(faceShape(lamp, z, 0.004, 1), C.grille);
    trim.add(faceShape(inset(lamp, 0.86), z, 0.013, 1), C.lens);
    // o farol continua pela quina, como no MK4
    const wrap: Pt[] = [
      [2.19, 0.596],
      [2.325, 0.584],
      [2.325, 0.708],
      [2.19, 0.696],
    ];
    trim.add(flatCap(wrap, (zc) => bodyHalfAt(d, zc) + 0.003, side), C.grille);
    const wrapLens: Pt[] = [
      [2.2, 0.606],
      [2.312, 0.596],
      [2.312, 0.694],
      [2.2, 0.684],
    ];
    trim.add(flatCap(wrapLens, (zc) => bodyHalfAt(d, zc) + 0.008, side), C.lens);
  }

  trim.add(faceShape([[-0.19, 0.598], [0.19, 0.598], [0.175, 0.668], [-0.175, 0.668]], z, 0.005, 1), C.grille);
  trim.add(faceShape([[-0.05, 0.61], [0.05, 0.61], [0.045, 0.656], [-0.045, 0.656]], z, 0.011, 1), C.chrome);

  // entrada principal: uma boca larga com uma travessa
  trim.add(faceShape([[-0.66, 0.3], [0.66, 0.3], [0.64, 0.47], [-0.64, 0.47]], z, 0.005, 1), C.grille);
  trim.add(faceShape([[-0.6, 0.378], [0.6, 0.378], [0.59, 0.398], [-0.59, 0.398]], z, 0.012, 1), C.slat);
  for (const side of SIDES) {
    trim.add(faceShape(mirror([[0.672, 0.318], [0.868, 0.312], [0.862, 0.442], [0.678, 0.446]], side), z, 0.005, 1), C.grille);
    trim.add(new THREE.CircleGeometry(0.038, 14).rotateY(0).translate(side * 0.772, 0.382, z(0.382) + 0.012), C.amber);
    // pisca na quina
    addChamfer(trim, C.amber, [side * 0.9, 0.5, z(0.5) - 0.004], [0.05, 0.055, 0.022], 0.009);
  }

  trim.add(faceShape([[-0.8, 0.196], [0.8, 0.196], [0.76, 0.3], [-0.76, 0.3]], z, 0.006, 1), C.bumper);
  addChamfer(trim, C.carbon, [0, d.bottom + 0.062, d.frontZ - 0.105], [1.66, 0.05, 0.2], 0.02);
  for (const side of SIDES) {
    addChamfer(trim, C.carbon, [side * 0.6, d.bottom + 0.055, d.frontZ - 0.19], [0.15, 0.03, 0.19], 0.01);
  }
}

/** Traseira: painel escuro, quatro lanternas redondas, difusor e escape. */
export function addRearEnd(body: PartBin, trim: PartBin, d: Dims): void {
  const z = rearFaceAt(d);
  // painel das lanternas acompanha a cintura, que mudou de altura
  const top = d.belt - 0.058;
  const bottom = top - 0.185;
  const lampY = (top + bottom) / 2;
  const zPanel = z(lampY) - 0.004;

  trim.add(
    faceShape([[-TAIL.half, bottom], [TAIL.half, bottom], [TAIL.half, top], [-TAIL.half, top]], z, 0.004, -1),
    C.grille,
  );
  for (const side of SIDES) {
    for (let i = 0; i < 2; i++) {
      const x = side * (0.205 + i * 0.29);
      trim.add(new THREE.TorusGeometry(0.082, 0.011, 6, 22).rotateY(Math.PI).translate(x, lampY, zPanel - 0.008), C.chrome);
      trim.add(new THREE.CircleGeometry(0.074, 20).rotateY(Math.PI).translate(x, lampY, zPanel - 0.006), C.tailRed);
    }
    trim.add(faceShape(mirror([[0.06, bottom + 0.012], [0.19, bottom + 0.012], [0.19, bottom + 0.048], [0.06, bottom + 0.048]], side), z, 0.012, -1), C.lens);
  }
  trim.add(faceShape([[-0.2, top - 0.022], [0.2, top - 0.022], [0.2, top - 0.004], [-0.2, top - 0.004]], z, 0.008, -1), C.chrome);

  trim.add(faceShape([[-0.2, 0.4], [0.2, 0.4], [0.2, 0.515], [-0.2, 0.515]], z, 0.006, -1), C.plate);
  for (const side of SIDES) {
    trim.add(faceShape(mirror([[0.3, 0.43], [0.56, 0.43], [0.56, 0.485], [0.3, 0.485]], side), z, 0.006, -1), C.amber);
  }

  addChamfer(trim, C.bumper, [0, 0.285, d.rearZ + 0.05], [1.5, 0.14, 0.11], 0.026);
  addChamfer(trim, C.carbon, [0, d.bottom + 0.06, d.rearZ + 0.2], [1.34, 0.05, 0.34], 0.02);
  for (let i = -2; i <= 2; i++) {
    addChamfer(trim, C.carbon, [i * 0.24, d.bottom + 0.08, d.rearZ + 0.19], [0.016, 0.12, 0.28], 0.006);
  }
  trim.add(
    new THREE.CylinderGeometry(0.075, 0.081, 0.2, 18, 1, true).rotateX(Math.PI / 2).translate(-0.48, 0.22, d.rearZ + 0.14),
    C.exhaust,
  );
  trim.add(new THREE.CircleGeometry(0.064, 16).rotateY(Math.PI).translate(-0.48, 0.22, d.rearZ + 0.045), C.pipeMouth);
}

/** Asa: lâmina no topo da tampa, pontas caídas, pranchas laterais e suportes. */
export function addWing(trim: PartBin, d: Dims): void {
  const y = d.belt + 0.145;
  const z = d.rearZ + 0.36;
  addChamfer(trim, C.carbon, [0, y, z], [1.08, 0.028, 0.3], 0.012);
  for (const side of SIDES) {
    addChamfer(trim, C.carbon, [side * 0.64, y - 0.025, z + 0.004], [0.3, 0.034, 0.3], 0.012);
    addChamfer(trim, C.carbon, [side * 0.805, y - 0.075, z + 0.012], [0.024, 0.19, 0.31], 0.007);
    addChamfer(trim, C.carbon, [side * 0.4, y - 0.09, z + 0.04], [0.02, 0.2, 0.19], 0.007);
  }
}

/** Espelhos, puxadores, vincos de porta e saída de ar atrás da roda. */
export function addSideDetails(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const belt = d.belt;
  for (const side of SIDES) {
    const stalkX = side * (d.cabinHalf + 0.04);
    addChamfer(trim, C.trim, [stalkX, belt + 0.02, d.cowlZ - 0.1], [0.1, 0.02, 0.042], 0.008);
    addChamfer(trim, C.bumper, [side * (d.cabinHalf + 0.11), belt + 0.055, d.cowlZ - 0.12], [0.08, 0.062, 0.14], 0.024);
    trim.add(sideQuad(d.cowlZ - 0.192, d.cowlZ - 0.055, belt + 0.024, belt + 0.086, d.cabinHalf + 0.15, side), C.mirrorFace);

    const handleX = side * (bodyHalfAt(d, 0.3) - 0.004);
    addChamfer(trim, C.trim, [handleX, belt - 0.075, 0.26], [0.016, 0.03, 0.15], 0.007);
    addChamfer(trim, C.seam, [handleX, belt - 0.035, 0.55], [0.014, 0.018, 0.34], 0.004);
    addChamfer(trim, C.seam, [handleX, belt - 0.035, -1.46], [0.014, 0.018, 0.52], 0.004);
  }

  const front = slots.find((slot) => slot.front && slot.x > 0);
  if (!front) return;
  const ventZ = front.z + 0.04;
  const ventX = bodyHalfAt(d, ventZ);
  for (const side of SIDES) {
    const vent: Pt[] = [
      [ventZ - 0.15, 0.49],
      [ventZ + 0.15, 0.535],
      [ventZ + 0.14, 0.625],
      [ventZ - 0.16, 0.595],
    ];
    trim.add(flatCap(vent, () => ventX + 0.004, side), C.grille);
  }
}

export function buildLampOverlays(d: Dims): {
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  reverse: THREE.BufferGeometry;
} {
  const zFront = frontFaceAt(d);
  const zRear = rearFaceAt(d);
  const head = mergeAll(SIDES.map((side) => faceShape(inset(mirror(LAMP, side), 0.72), zFront, 0.019, 1)));
  const tail = mergeAll(
    SIDES.flatMap((side) =>
      [0, 1].map((i) =>
        new THREE.CircleGeometry(0.068, 20)
          .rotateY(Math.PI)
          .translate(side * (0.205 + i * 0.29), d.belt - 0.15, zRear(d.belt - 0.15) - 0.02),
      ),
    ),
  );
  const reverse = mergeAll(
    SIDES.map((side) =>
      faceShape(mirror([[0.06, d.belt - 0.231], [0.19, d.belt - 0.231], [0.19, d.belt - 0.195], [0.06, d.belt - 0.195]], side), zRear, 0.013, -1),
    ),
  );
  return { head, tail, reverse };
}

export function makeOverlayMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  return makeMesh(geo, mat, false, false);
}
