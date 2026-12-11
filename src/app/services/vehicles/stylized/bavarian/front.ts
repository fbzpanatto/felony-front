import { Pt, SIDES } from '../types';
import { PartBin, extrudeProfile } from '../kit';
import { Dims } from './dims';
import { C } from './palette';
import { faceDisc, facePanel, faceRing, roundedRect, sidePanel } from './draw';
import { followProfile } from './body';

/** Faixa vertical ocupada por grade e faróis, acima do para-choque. */
const BUMPER_TOP = 0.458;
const SPLITTER_TOP = 0.176;
const LAMP_Y = 0.570;
const KIDNEY_Y0 = 0.478;
const KIDNEY_Y1 = 0.662;
const KIDNEY_X0 = 0.030;
const KIDNEY_X1 = 0.252;
const OUTER_X = 0.800;
const OUTER_R = 0.100;
const INNER_X = 0.524;
const INNER_R = 0.082;

export interface LampCentre {
  x: number;
  y: number;
  r: number;
  inner: boolean;
}

export function headlampCentres(): readonly LampCentre[] {
  return [
    { x: OUTER_X, y: LAMP_Y, r: OUTER_R, inner: false },
    { x: INNER_X, y: LAMP_Y + 0.006, r: INNER_R, inner: true },
  ];
}

export function circleOutline(cx: number, cy: number, r: number, segments: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}

function frontPlate(bin: PartBin, color: number, outline: readonly Pt[], face: number, depth: number, bevel: number): void {
  bin.add(facePanel(outline, depth, bevel, face - depth / 2), color);
}

function addBumper(trim: PartBin, d: Dims): void {
  const face = d.frontSurf;
  frontPlate(trim, C.paint, roundedRect(-1.012, 1.012, SPLITTER_TOP + 0.020, BUMPER_TOP, 0.130), face, 0.230, 0.050);
  frontPlate(trim, C.bumper, roundedRect(-0.985, 0.985, d.bottom - 0.016, 0.216, 0.095), face + 0.008, 0.150, 0.032);
  frontPlate(trim, C.splitter, roundedRect(-0.950, 0.950, d.bottom - 0.032, SPLITTER_TOP, 0.028), face + 0.022, 0.110, 0.016);
  for (const side of SIDES) {
    sidePanel(trim, C.bumper, side, d.shellX + 0.010, 0.024, 1.980, d.half - 0.030, d.bottom - 0.016, 0.216, 0.016);
  }
}

function addIntakes(trim: PartBin, d: Dims): void {
  const face = d.frontSurf + 0.004;
  frontPlate(trim, C.grilleBack, roundedRect(-0.620, 0.620, 0.170, 0.332, 0.050), face, 0.060, 0.014);
  for (let i = 0; i < 6; i++) {
    const x = -0.500 + i * 0.200;
    frontPlate(trim, C.slat, roundedRect(x - 0.019, x + 0.019, 0.186, 0.318, 0.006), face + 0.012, 0.030, 0.004);
  }
  for (const side of SIDES) {
    frontPlate(trim, C.grilleBack, roundedRect(side * 0.660, side * 0.940, 0.186, 0.330, 0.042), face, 0.060, 0.014);
    frontPlate(trim, C.grilleBack, roundedRect(side * 0.690, side * 0.910, 0.206, 0.310, 0.036), face + 0.006, 0.040, 0.010);
    faceDisc(trim, C.fog, side * 0.800, 0.258, face + 0.004, 0.046, 0.010, 18, 1);
  }
  frontPlate(trim, C.plateFrame, roundedRect(-0.196, 0.196, 0.352, 0.424, 0.012), face + 0.006, 0.040, 0.008);
  frontPlate(trim, C.plate, roundedRect(-0.180, 0.180, 0.359, 0.417, 0.008), face + 0.012, 0.030, 0.006);
}

function addKidneys(trim: PartBin, d: Dims): void {
  const face = d.frontFace;
  for (const side of SIDES) {
    const x0 = Math.min(side * KIDNEY_X0, side * KIDNEY_X1);
    const x1 = Math.max(side * KIDNEY_X0, side * KIDNEY_X1);
    frontPlate(trim, C.chrome, roundedRect(x0 - 0.012, x1 + 0.012, KIDNEY_Y0 - 0.012, KIDNEY_Y1 + 0.012, 0.038), face, 0.060, 0.014);
    frontPlate(trim, C.grilleBack, roundedRect(x0, x1, KIDNEY_Y0, KIDNEY_Y1, 0.030), face + 0.008, 0.040, 0.010);
    for (let i = 0; i < 5; i++) {
      const x = x0 + 0.026 + i * 0.038;
      frontPlate(trim, C.slat, roundedRect(x - 0.008, x + 0.008, KIDNEY_Y0 + 0.014, KIDNEY_Y1 - 0.014, 0.006), face + 0.016, 0.022, 0.003);
    }
  }
}

function addHeadlamps(trim: PartBin, d: Dims): void {
  const face = d.frontFace;
  for (const side of SIDES) {
    for (const lamp of headlampCentres()) {
      const x = side * lamp.x;
      frontPlate(trim, C.lampHousing, circleOutline(x, lamp.y, lamp.r + 0.022, 22), face, 0.070, 0.016);
      faceRing(trim, C.chrome, x, lamp.y, face + 0.020, lamp.r + 0.004, 0.014, 26, 1);
      faceDisc(trim, C.lensBack, x, lamp.y, face + 0.008, lamp.r, 0.012, 24, 1);
      faceDisc(trim, C.lampGlass, x, lamp.y, face + 0.016, lamp.r * 0.86, 0.010, 24, 1);
      faceRing(trim, C.lens, x, lamp.y, face + 0.026, lamp.r * 0.56, 0.020, 24, 1);
    }
    frontPlate(trim, C.amber, roundedRect(side * 0.706, side * 0.906, 0.470, 0.496, 0.010), face + 0.012, 0.030, 0.005);
  }
}

/** Três faixas M correndo pelo lado esquerdo do capô. */
function addHoodStripes(body: PartBin, d: Dims): void {
  const colours = [C.stripeBlue, 0x0d2a72, C.stripeRed];
  const z0 = d.half - 0.230;
  const z1 = d.cowlZ + 0.140;
  colours.forEach((colour, i) => {
    const x = 0.300 + i * 0.058;
    const strip = followProfile(d, z0, z1, 10, 0.020, 0.012);
    body.add(extrudeProfile(strip, 0.046, 0.004).translate(x, 0, 0), colour);
  });
}


export function addFrontEnd(body: PartBin, trim: PartBin, d: Dims): void {
  addBumper(trim, d);
  addIntakes(trim, d);
  addKidneys(trim, d);
  addHeadlamps(trim, d);
  addHoodStripes(body, d);
}
