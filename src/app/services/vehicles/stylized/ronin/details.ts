import { Pt, Pt3, SIDES } from '../types';
import { PartBin, cubicSamples, loftSurface, orientLoft, roundCorners } from '../kit';
import { C } from '../loft/materials';
import { Hull, hullTop } from '../loft/hull';
import { addSill, onSide, onTop } from '../loft/skin';
import { Cabin, cabinSideAnchor } from '../loft/cabin';
import { LiftMap, addPatch, addRecess, addRoundLamp, addHatch, addSeam, archedFace, disc, domeMap, ellipse, faceMap, rounded } from '../loft/patches';
import { addMirrors as addMirrorPair } from '../loft/mirror';
import { COWL_Z } from './shape';
import { SEAM_LIFT, SEAM_W } from '../loft/standard';

const WING_BASE_X = 0.90;
const WING_SHOULDER_X = 0.66;
const WING_TOP_Y = 1.235;
const WING_BASE_Z = -1.80;
const WING_BLADE_Z = -2.13;
const WING_BASE_CHORD = 0.74;
const WING_BLADE_CHORD = 0.25;
const WING_THICK = 0.042;

export const HEAD_Y = 0.655;
export const HEAD_X = 0.66;
export const HEAD_RY = 0.054;
export const HEAD_RX = 0.25;
export const HEAD_LENS_DX = [-0.16, 0, 0.16] as const;
export const HEAD_LENS_R = 0.036;

const POD_X = 0.92;
const POD_Y0 = 0.69;
const POD_Y1 = 0.91;
const POD_LIFT = 0.006;

export const TAIL_AMBER_X = 0.815;
export const TAIL_RED_XS = [0.665, 0.515] as const;
export const TAIL_WHITE_X = 0.365;
export const TAIL_LENS_R = 0.073;

const TAIL_RING = { ring: C.ringChrome, deep: C.grilleBack };

/** Frente A80: faróis ovais de três lentes, boca larga com intercooler e lábio. */
export function addNose(body: PartBin, trim: PartBin, h: Hull): void {
  const front = faceMap(h, 1);
  const dark = { lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack };
  for (const s of SIDES) {
    addRecess({ ...dark, floorColor: C.lensBack, crest: 0.02, floor: 0.002 }, ellipse(HEAD_Y, s * HEAD_X, HEAD_RY, HEAD_RX, 36), front, 7, 12);
    for (const dx of HEAD_LENS_DX) {
      const x = s * (HEAD_X + dx);
      addPatch(trim, C.ringChrome, disc(HEAD_Y, x, HEAD_LENS_R + 0.009, 20), front(0.007), 5, 5);
      addPatch(trim, C.lens, disc(HEAD_Y, x, HEAD_LENS_R, 20), domeMap(front, HEAD_Y, x, HEAD_LENS_R, HEAD_LENS_R, 0.009, 0.008), 6, 6);
    }
    addRecess({ ...dark, floorColor: C.grilleBack, crest: 0.014 }, disc(0.385, s * 0.80, 0.056, 24), front, 5, 5);
    addPatch(trim, C.fog, disc(0.385, s * 0.80, 0.044, 20), domeMap(front, 0.385, s * 0.80, 0.044, 0.044, 0.007, 0.007), 6, 6);
    addPatch(trim, C.amber, ellipse(0.535, s * 0.80, 0.018, 0.07, 22), front(0.008), 4, 6);
  }
  addRecess({ ...dark, floorColor: C.grilleBack, crest: 0.03 }, rounded(0.265, 0.485, -0.64, 0.64, 0.09), front, 7, 12);
  addPatch(trim, C.intercooler, rounded(0.30, 0.45, -0.54, 0.54, 0.03), front(0.010), 5, 8);
  for (let i = 0; i < 5; i++) {
    const y = 0.312 + i * 0.026;
    addPatch(trim, C.grilleBack, rounded(y, y + 0.011, -0.525, 0.525, 0.004), front(0.015), 2, 6);
  }
  addRecess({ lip: trim, lipColor: C.splitter, wall: trim, wallColor: C.splitter, floorColor: C.splitter, crest: 0.03, floor: 0.03 }, rounded(0.205, 0.245, -0.82, 0.82, 0.02), front, 3, 14);
  addPatch(trim, C.plate, rounded(0.545, 0.595, -0.17, 0.17, 0.012), front(0.008), 3, 6);
  addSeam(body, trim, [[0.50, -0.96], [0.505, -0.75], [0.52, 0], [0.505, 0.75], [0.50, 0.96]], front(SEAM_LIFT), SEAM_W);
  for (const side of SIDES) {
    addSeam(body, trim, [[2.0, 0.49], [2.1, 0.495], [2.2, 0.50]], onSide(h, side, SEAM_LIFT), SEAM_W, 14);
  }
}

/** Capô: linha de corte fechada, bulbo TRD e duas saídas de ar rebaixadas. */
export function addHood(body: PartBin, trim: PartBin, h: Hull): void {
  addSeam(body, trim, [
    [COWL_Z + 0.03, -0.80], [1.5, -0.78], [1.95, -0.72], [2.10, -0.58], [2.15, 0],
    [2.10, 0.58], [1.95, 0.72], [1.5, 0.78], [COWL_Z + 0.03, 0.80],
  ], onTop(h, SEAM_LIFT), SEAM_W, 70);
  for (const s of SIDES) {
    const vent = roundCorners([[1.34, s * 0.12], [1.72, s * 0.12], [1.68, s * 0.32], [1.38, s * 0.32]], 0.05, 3);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.014 }, vent, (l) => onTop(h, l), 6, 5);
    for (let i = 1; i < 4; i++) {
      const z = 1.36 + i * 0.09;
      addPatch(trim, C.slat, [[z, s * 0.14], [z + 0.016, s * 0.14], [z + 0.016, s * 0.30], [z, s * 0.30]], onTop(h, 0.010), 1, 4);
    }
  }
}

/** Saias, portas, entrada lateral de freio, grafismo e maçaneta embutida. */
export function addSides(body: PartBin, trim: PartBin, h: Hull): void {
  addHatch(body, trim, onSide(h, 1, SEAM_LIFT), -1.66, -1.50, 0.70, 0.79, SEAM_W);
  const rocker = h.shape.rockerY;
  addSill(trim, C.skirt, h, rocker + 0.002, rocker + 0.09, 0.014);
  for (const side of SIDES) {
    const map = onSide(h, side, SEAM_LIFT);
    addSeam(body, trim, [[0.58, rocker + 0.10], [0.58, 0.58], [0.57, 0.82], [0.52, 0.945]], map, SEAM_W, 28);
    addSeam(body, trim, [[-0.52, rocker + 0.10], [-0.52, 0.58], [-0.51, 0.82], [-0.48, 0.945]], map, SEAM_W, 28);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.handle, floorColor: C.handle, crest: 0.012, lipWidth: 0.01 }, ellipse(-0.33, 0.875, 0.085, 0.023, 22), (l) => onSide(h, side, l), 5, 4);
    addPatch(trim, C.amber, ellipse(0.98, 0.70, 0.05, 0.016, 18), onSide(h, side, 0.008), 4, 3);
    const scoop = roundCorners([[-0.60, 0.40], [-0.84, 0.42], [-0.90, 0.64], [-0.72, 0.62]], 0.05, 4);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.018 }, scoop, (l) => onSide(h, side, l), 8, 6);
    for (let i = 0; i < 3; i++) {
      const y = 0.46 + i * 0.05;
      addPatch(trim, C.slat, [[-0.82, y], [-0.68, y], [-0.68, y + 0.012], [-0.82, y + 0.012]], onSide(h, side, 0.012), 3, 1);
    }
    addPatch(body, C.paint, ellipse(-0.33, 0.875, 0.07, 0.007, 16), onSide(h, side, 0.016), 3, 8);
  }
}

/** As lentes sobem um pouco para fora, acompanhando o casulo. */
export function tailLensY(x: number): number {
  return 0.788 + 0.03 * Math.abs(x);
}

/** Face da traseira onde ficam os dois casulos de lanternas. */
export function tailPodMap(h: Hull): LiftMap {
  const face = archedFace(h, -1, POD_Y0, POD_Y1, POD_X);
  return (lift) => face(POD_LIFT + lift);
}

function tailPodOutline(s: number): Pt[] {
  return roundCorners([
    [0.725, s * 0.275], [0.86, s * 0.275], [0.905, s * 0.56], [0.915, s * 0.88],
    [0.80, s * 0.93], [0.712, s * 0.88], [0.698, s * 0.56],
  ], 0.06, 4);
}

function addTrunk(body: PartBin, trim: PartBin, h: Hull): void {
  const top = (lift: number) => onTop(h, lift);
  addRecess({ lip: trim, lipColor: C.ringChrome, wall: trim, wallColor: C.grilleBack, floorColor: C.tailRed, crest: 0.008, floor: 0.002, lipWidth: 0.008 }, rounded(-2.215, -2.185, -0.30, 0.30, 0.012), top, 3, 8);
  addSeam(body, trim, [
    [-1.92, -0.66], [-2.10, -0.70], [-2.255, -0.62], [-2.285, 0], [-2.255, 0.62], [-2.10, 0.70], [-1.92, 0.66],
  ], onTop(h, SEAM_LIFT), SEAM_W, 60);
}

/** Traseira A80: dois casulos de quatro lentes, tampa lisa, placa rebaixada e ponteira grande. */
export function addTail(body: PartBin, trim: PartBin, h: Hull): void {
  const rear = faceMap(h, -1);
  const pod = tailPodMap(h);
  for (const s of SIDES) {
    addRecess({
      lip: trim,
      lipColor: C.frame,
      wall: trim,
      wallColor: C.grilleBack,
      floorColor: C.grilleBack,
      crest: 0.004,
      floor: 0,
      lipWidth: 0.012,
      rim: rear(0.001),
    }, tailPodOutline(s), pod, 7, 18);
    const lens = (x: number, color: number): void => {
      addRoundLamp(trim, { ...TAIL_RING, lens: color }, pod, tailLensY(x), s * x, TAIL_LENS_R);
    };
    lens(TAIL_AMBER_X, C.amber);
    for (const x of TAIL_RED_XS) lens(x, C.tailRed);
    lens(TAIL_WHITE_X, C.lens);
    addSeam(body, trim, [[-1.84, 0.64], [-2.06, 0.65], [-2.27, 0.655]], onSide(h, s, 0.009), SEAM_W, 36);
    addPatch(trim, C.amber, ellipse(-2.10, 0.54, 0.05, 0.014, 18), onSide(h, s, 0.006), 4, 3);
  }
  addTrunk(body, trim, h);
  addSeam(body, trim, [[0.655, -0.90], [0.66, -0.5], [0.665, 0], [0.66, 0.5], [0.655, 0.90]], rear(SEAM_LIFT), SEAM_W);
  addRecess({ lip: body, lipColor: C.paint, wall: body, wallColor: C.paint, floorColor: C.paint, crest: 0.014, floor: 0.001, lipWidth: 0.02 }, roundCorners([[0.42, -0.36], [0.615, -0.43], [0.615, 0.43], [0.42, 0.36]], 0.05, 4), rear, 5, 8);
  addPatch(trim, C.plate, rounded(0.455, 0.585, -0.27, 0.27, 0.012), rear(0.012), 3, 6);
  addRecess({ lip: trim, lipColor: C.frame, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.012, lipWidth: 0.008 }, rounded(0.225, 0.275, -0.74, 0.74, 0.02), rear, 3, 12);
  addRecess({ lip: trim, lipColor: C.exhaust, wall: trim, wallColor: C.pipeMouth, floorColor: C.pipeMouth, crest: 0.02, lipWidth: 0.014 }, disc(0.285, 0.60, 0.07, 28), rear, 5, 5);
}

export function addMirrors(body: PartBin, trim: PartBin, c: Cabin): void {
  addMirrorPair(body, trim, cabinSideAnchor(c, 0.58, 1.05));
}

function bladeSection(chord: number, thick: number): Pt[] {
  const lead: Pt = [chord / 2, 0];
  const tail: Pt = [-chord / 2, 0.004];
  const mid: Pt = [-chord * 0.05, thick];
  const upper = cubicSamples(lead, [chord * 0.42, thick * 0.8], [chord * 0.2, thick], mid, 6);
  const back = cubicSamples(mid, [-chord * 0.25, thick], [-chord * 0.4, thick * 0.4], tail, 5);
  const lower = cubicSamples(tail, [-chord * 0.2, -thick * 0.2], [chord * 0.25, -thick * 0.45], lead, 6);
  return [lead, ...upper, ...back, ...lower];
}

/** Caminho da asa em XY: aleta subindo do para-lama, canto curvo e lâmina reta. */
function wingPath(baseY: number): Pt[] {
  const base: Pt = [-WING_BASE_X, baseY];
  const shoulder: Pt = [-WING_SHOULDER_X, WING_TOP_Y];
  const right = cubicSamples(base, [-WING_BASE_X + 0.01, WING_TOP_Y - 0.08], [-WING_BASE_X + 0.03, WING_TOP_Y], shoulder, 22);
  const blade: Pt[] = [];
  for (let i = 1; i <= 16; i++) blade.push([-WING_SHOULDER_X + (2 * WING_SHOULDER_X * i) / 16, WING_TOP_Y]);
  const mirrored = [base, ...right].slice(0, -1).reverse().map(([x, y]): Pt => [-x, y]);
  return [base, ...right, ...blade, ...mirrored];
}

/**
 * Asa do A80: aletas longas e finas nascem à frente, sobre os para-lamas,
 * varrem para trás ao subir e fecham numa lâmina reta. É um único perfil varrido.
 */
export function addHoopWing(body: PartBin, h: Hull): void {
  const baseY = hullTop(h, WING_BASE_Z, WING_BASE_X) - 0.03;
  const points = wingPath(baseY);
  const rows: Pt3[][] = points.map(([x, y], i) => {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const tx = next[0] - prev[0];
    const ty = next[1] - prev[1];
    const len = Math.hypot(tx, ty) || 1;
    const rise = Math.pow(Math.min(1, Math.max(0, (y - baseY) / (WING_TOP_Y - baseY))), 0.75);
    const chord = WING_BASE_CHORD + (WING_BLADE_CHORD - WING_BASE_CHORD) * rise;
    const zc = WING_BASE_Z + (WING_BLADE_Z - WING_BASE_Z) * rise;
    return bladeSection(chord, WING_THICK).map(([c, t]): Pt3 => [x + (-ty / len) * t, y + (tx / len) * t, zc + c]);
  });
  body.add(orientLoft(loftSurface(rows), [0, 0.9, WING_BASE_Z], 1), C.paint);
}
