import * as THREE from 'three';
import { Pt, SIDES } from '../types';
import { PartBin, extrudeProfile } from '../kit';
import { Dims } from './dims';
import { C } from './palette';
import { facePanel, roundedRect, sidePanel } from './draw';
import { followProfile } from './body';

const BUMPER_TOP = 0.446;
const TAIL_Y0 = 0.466;
const TAIL_Y1 = 0.676;
const TAIL_X0 = 0.286;
const TAIL_X1 = 0.958;

const WING_Y = 1.008;
const WING_Z = -1.905;

/** Painel apoiado na face traseira: `face` é o plano mais recuado (Z menor). */
function rearPlate(bin: PartBin, color: number, outline: readonly Pt[], face: number, depth: number, bevel: number): void {
  bin.add(facePanel(outline, depth, bevel, face + depth / 2), color);
}

function spanX(side: number, a: number, b: number): [number, number] {
  return [Math.min(side * a, side * b), Math.max(side * a, side * b)];
}

export function tailLensOutline(side: number): Pt[] {
  const [x0, x1] = spanX(side, TAIL_X0, TAIL_X1);
  return roundedRect(x0, x1, TAIL_Y0, TAIL_Y1, 0.028);
}

/** Região vermelha da lanterna — é ela que recebe o overlay de luz. */
export function tailRedOutline(side: number): Pt[] {
  const [x0, x1] = spanX(side, TAIL_X0 + 0.026, TAIL_X1 - 0.196);
  return roundedRect(x0, x1, TAIL_Y0 + 0.024, TAIL_Y1 - 0.024, 0.016);
}

export function reverseOverlayOutline(side: number): Pt[] {
  const [x0, x1] = spanX(side, TAIL_X1 - 0.150, TAIL_X1 - 0.040);
  return roundedRect(x0, x1, TAIL_Y0 + 0.028, TAIL_Y0 + 0.092, 0.014);
}

function addBumper(trim: PartBin, d: Dims): void {
  const face = d.rearSurf;
  rearPlate(trim, C.paint, roundedRect(-1.012, 1.012, 0.196, BUMPER_TOP, 0.120), face, 0.230, 0.050);
  rearPlate(trim, C.bumper, roundedRect(-0.978, 0.978, d.bottom - 0.020, 0.208, 0.085), face - 0.008, 0.160, 0.030);
  for (let i = 0; i < 5; i++) {
    const x = -0.600 + i * 0.300;
    rearPlate(trim, C.diffuser, roundedRect(x - 0.030, x + 0.030, d.bottom - 0.016, 0.196, 0.010), face - 0.014, 0.070, 0.006);
  }
  for (const side of SIDES) {
    sidePanel(trim, C.bumper, side, d.shellX + 0.010, 0.024, -d.half + 0.030, -1.980, d.bottom - 0.020, 0.208, 0.016);
    rearPlate(trim, C.platePocket, roundedRect(side * 0.070, side * 0.306, 0.286, 0.386, 0.014), face - 0.008, 0.050, 0.010);
  }
  rearPlate(trim, C.plate, roundedRect(-0.226, 0.226, 0.292, 0.380, 0.010), face - 0.014, 0.040, 0.006);
}

function exhaust(trim: PartBin, d: Dims, x: number, radius: number): void {
  const mouth = d.rearSurf - 0.020;
  const length = 0.130;
  trim.add(
    new THREE.CylinderGeometry(radius, radius, length, 14, 1, true)
      .rotateX(Math.PI / 2)
      .translate(x, 0.168, mouth + length / 2),
    C.exhaust,
  );
  trim.add(new THREE.RingGeometry(radius * 0.78, radius, 14).rotateY(Math.PI).translate(x, 0.168, mouth), C.exhaust);
  trim.add(new THREE.CircleGeometry(radius * 0.78, 14).rotateY(Math.PI).translate(x, 0.168, mouth + 0.004), C.pipeMouth);
}

function addTailLamps(trim: PartBin, d: Dims): void {
  const face = d.tailFace;
  for (const side of SIDES) {
    rearPlate(trim, C.lampHousing, tailLensOutline(side), face, 0.070, 0.020);
    rearPlate(trim, C.tailDeep, roundedRect(
      spanX(side, TAIL_X0 + 0.014, TAIL_X1 - 0.014)[0],
      spanX(side, TAIL_X0 + 0.014, TAIL_X1 - 0.014)[1],
      TAIL_Y0 + 0.014,
      TAIL_Y1 - 0.014,
      0.022,
    ), face - 0.006, 0.040, 0.010);
    rearPlate(trim, C.tailRed, tailRedOutline(side), face - 0.012, 0.030, 0.007);
    rearPlate(trim, C.smokedRed, roundedRect(
      spanX(side, TAIL_X1 - 0.178, TAIL_X1 - 0.030)[0],
      spanX(side, TAIL_X1 - 0.178, TAIL_X1 - 0.030)[1],
      TAIL_Y0 + 0.094,
      TAIL_Y1 - 0.024,
      0.016,
    ), face - 0.012, 0.030, 0.007);
    rearPlate(trim, C.chrome, roundedRect(
      spanX(side, TAIL_X1 - 0.186, TAIL_X1 - 0.180)[0],
      spanX(side, TAIL_X1 - 0.186, TAIL_X1 - 0.180)[1],
      TAIL_Y0 + 0.014,
      TAIL_Y1 - 0.014,
      0.002,
    ), face - 0.014, 0.024, 0.004);
    for (const dx of [0.050, 0.116, 0.182]) {
      const [x0, x1] = spanX(side, TAIL_X0 + dx, TAIL_X0 + dx + 0.013);
      rearPlate(trim, C.lensBack, roundedRect(x0, x1, TAIL_Y0 + 0.014, TAIL_Y0 + 0.040, 0.003), face - 0.016, 0.020, 0.003);
    }
  }
}

/** Aleta de competição: montantes largos e lâmina com corda curta. */
function addWing(trim: PartBin, d: Dims): void {
  const blade: Pt[] = [
    [WING_Z - 0.170, WING_Y - 0.014],
    [WING_Z + 0.130, WING_Y + 0.022],
    [WING_Z + 0.140, WING_Y + 0.038],
    [WING_Z - 0.162, WING_Y + 0.010],
  ];
  trim.add(extrudeProfile(blade, 1.560, 0.010, 1), C.wing);
  for (const side of SIDES) {
    const upright: Pt[] = [
      [WING_Z - 0.055, d.deck - 0.040],
      [WING_Z + 0.085, d.deck - 0.040],
      [WING_Z + 0.052, WING_Y + 0.006],
      [WING_Z - 0.038, WING_Y + 0.006],
    ];
    trim.add(extrudeProfile(upright, 0.062, 0.010).translate(side * 0.585, 0, 0), C.wing);
    const endplate: Pt[] = [
      [WING_Z - 0.186, WING_Y - 0.030],
      [WING_Z + 0.156, WING_Y - 0.008],
      [WING_Z + 0.156, WING_Y + 0.046],
      [WING_Z - 0.186, WING_Y + 0.046],
    ];
    trim.add(extrudeProfile(endplate, 0.018, 0.006).translate(side * 0.782, 0, 0), C.wing);
  }
}

/** Frestas da tampa do porta-malas, emblema e maçaneta. */
function addDeck(trim: PartBin, d: Dims): void {
  const face = d.tailFace;
  for (const x of [-0.860, 0.860]) {
    rearPlate(trim, C.seam, roundedRect(x - 0.005, x + 0.005, TAIL_Y1 + 0.020, d.tailTop - 0.026, 0.004), face - 0.004, 0.020, 0.002);
  }
  rearPlate(trim, C.seam, roundedRect(-0.860, 0.860, TAIL_Y1 + 0.014, TAIL_Y1 + 0.022, 0.004), face - 0.004, 0.020, 0.002);
  rearPlate(trim, C.chrome, roundedRect(-0.066, 0.066, 0.748, 0.778, 0.012), face - 0.010, 0.026, 0.005);
  rearPlate(trim, C.badge, roundedRect(-0.030, 0.030, 0.754, 0.772, 0.008), face - 0.014, 0.020, 0.004);
}

export function addRearEnd(body: PartBin, trim: PartBin, d: Dims): void {
  addBumper(trim, d);
  addTailLamps(trim, d);
  addDeck(trim, d);
  const exhausts: readonly number[] = [-0.500, -0.352, 0.352, 0.500];
  for (const x of exhausts) exhaust(trim, d, x, 0.042);
  addWing(trim, d);

  // Ducktail: o vinco que fecha a tampa do porta-malas e segura a aleta.
  const lip = followProfile(d, -1.780, -d.half + 0.120, 8, 0.024, 0.030, 0.30);
  body.add(extrudeProfile(lip, 1.880, 0.018), C.paint);
}
