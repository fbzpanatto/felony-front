import { Pt, Pt3, SIDES } from '../types';
import { PartBin, cubicSamples, extrudeProfile, loftSurface, orientLoft, roundCorners } from '../kit';
import { C } from '../loft/materials';
import { Hull, hullTop, lineAt } from '../loft/hull';
import { addSill, onSide, onTop } from '../loft/skin';
import { Cabin, cabinSideAnchor, roofMap } from '../loft/cabin';
import { LiftMap, addPatch, addRecess, addHatch, addSeam, disc, domeMap, ellipse, faceMap, rounded, wrapFaceMap } from '../loft/patches';
import { addMirrors as addMirrorPair } from '../loft/mirror';
import { COWL_Z, FRONT_BUMPER_Y, REAR_BUMPER_Y, ROOF_FRONT_Z } from './shape';
import { SEAM_LIFT, SEAM_W } from '../loft/standard';

const BUMPER_SAMPLES = 16;
const BUMPER_HALF = 0.905;
const REAR_BUMPER_HALF = 0.915;
const BUMPER_DIP = 0.052;
const LIP_GROW = 0.03;

export const FRONT_BUMPER_LIFT = 0.024;
export const REAR_BUMPER_LIFT = 0.034;
export const PLATE_LIFT = 0.016;
export const FRONT_PLATE_Y: Pt = [0.345, 0.455];
export const REAR_PLATE_Y: Pt = [0.42, 0.536];
export const PLATE_X = 0.31;

export const HEAD_INNER: Pt = [0.50, 0.77];
export const HEAD_OUTER: Pt = [0.80, 1.0];
export const HEAD_LENS_Y: Pt = [0.615, 0.712];
const HEAD_LAMP_LIFT = 0.010;
export const HEAD_DISC_X = 0.64;
export const HEAD_DISC_Y = 0.662;
export const HEAD_DISC_R = 0.042;
export const HEAD_OUTER_LENS_X: Pt = [0.835, 0.965];
export const HEAD_OUTER_LENS_Y: Pt = [0.636, 0.708];
export const TURN_Y: Pt = [0.44, 0.50];
export const TURN_X: Pt = [0.755, 0.89];
export const TAIL_SPLIT_Y = 0.79;
export const TAIL_CLEAR_Y: Pt = [0.722, 0.78];
export const TAIL_INNER_X: Pt = [0.535, 0.70];
export const TAIL_OUTER_X: Pt = [0.72, 0.985];
export const SIDE_REPEATER_Z = 0.90;
export const SIDE_REPEATER_Y = 0.755;

const LAMP_CORNER_X = 0.88;
const FLAP_ROWS = 10;
const FLAP_TOP_Y = 0.47;
const FLAP_INNER_X = 0.80;
const FLAP_OUTER_X = 1.05;
const FLAP_TUCK_X = 0.95;
const COVER_X = 0.64;
const COVER_Y = 0.365;
const COVER_R = 0.095;

const HOOD_SCOOP = { front: 1.46, rear: 1.19, half: 0.35, height: 0.058, power: 3.4, fade: 2.6 };
const ROOF_SCOOP = { front: 0.11, rear: -0.19, half: 0.23, height: 0.03, power: 5, fade: 7 };
const SCOOP_ROWS = 18;
const SCOOP_COLS = 28;

const WING_LEG_X = 0.76;
const WING_LEG_BOW = 0.045;
const WING_TOP_Y = 1.40;
const WING_LEG_Z = -1.96;
const WING_BLADE_Z = -2.085;
const WING_CHORD = 0.38;
const WING_LEG_THICK = 0.03;
const WING_LEG_ROWS = 22;
const WING_LEG_COLS = 16;
const DUCK_X = 0.86;
const DUCK_ROWS = 28;
const DUCK_PROFILE: readonly Pt[] = [[-1.76, -0.004], [-1.88, 0.02], [-2.02, 0.05], [-2.10, 0.066], [-2.135, 0.056], [-2.145, -0.006]];

const swap = (map: LiftMap): LiftMap => (lift) => {
  const m = map(lift);
  return (x, y) => m(y, x);
};

export function frontBumperMap(h: Hull): LiftMap {
  const front = faceMap(h, 1);
  return (lift) => front(FRONT_BUMPER_LIFT + lift);
}

export function rearBumperMap(h: Hull): LiftMap {
  const rear = faceMap(h, -1);
  return (lift) => rear(REAR_BUMPER_LIFT + lift);
}

/** Topo do para-choque: desce no meio para abrir espaço à grade. Contorno em (x, y). */
function frontBumperOutline(): Pt[] {
  const top: Pt[] = [];
  const bottom: Pt[] = [];
  for (let i = 0; i <= BUMPER_SAMPLES; i++) {
    const x = -BUMPER_HALF + (2 * BUMPER_HALF * i) / BUMPER_SAMPLES;
    const u = Math.abs(x) / BUMPER_HALF;
    top.push([x, FRONT_BUMPER_Y - BUMPER_DIP * (1 - u ** 1.6)]);
    bottom.push([x, 0.235 + 0.04 * u * u]);
  }
  return [...top, ...bottom.reverse()];
}

export function headLampOutline(s: number): Pt[] {
  return roundCorners([
    [0.596, s * 0.47], [0.678, s * 0.47], [0.748, s * 0.86], [0.738, s * 1.03], [0.612, s * 1.03],
  ], 0.022, 4);
}

export function headLampMap(h: Hull): LiftMap {
  const map = wrapFaceMap(h, 1, LAMP_CORNER_X);
  return (lift) => map(HEAD_LAMP_LIFT + lift);
}

export function tailLampMap(h: Hull): LiftMap {
  return wrapFaceMap(h, -1, LAMP_CORNER_X);
}

function addHeadLamps(trim: PartBin, front: LiftMap): void {
  for (const s of SIDES) {
    addRecess({ lip: trim, lipColor: C.frame, wall: trim, wallColor: C.grilleBack, floorColor: C.lampHousing, crest: 0.016, floor: 0.007, lipWidth: 0.012, rim: front(0.001) }, headLampOutline(s), front, 14, 22);
    const inner = rounded(HEAD_LENS_Y[0], HEAD_LENS_Y[1] - 0.012, s * HEAD_INNER[0], s * HEAD_INNER[1], 0.018);
    const outer = rounded(HEAD_LENS_Y[0] + 0.004, HEAD_LENS_Y[1] + 0.012, s * HEAD_OUTER[0], s * HEAD_OUTER[1], 0.018);
    addPatch(trim, C.ringChrome, inner, front(0.012), 8, 10);
    addPatch(trim, C.ringChrome, outer, front(0.012), 8, 8);
    const x = s * HEAD_DISC_X;
    addPatch(trim, C.lensBack, disc(HEAD_DISC_Y, x, HEAD_DISC_R + 0.014, 26), front(0.0135), 14, 8);
    addPatch(trim, C.lens, disc(HEAD_DISC_Y, x, HEAD_DISC_R, 26), domeMap(front, HEAD_DISC_Y, x, HEAD_DISC_R, HEAD_DISC_R, 0.014, 0.009), 14, 8);
    addPatch(trim, C.lensBack, rounded(HEAD_OUTER_LENS_Y[0] - 0.008, HEAD_OUTER_LENS_Y[1] + 0.008, s * (HEAD_OUTER_LENS_X[0] - 0.008), s * (HEAD_OUTER_LENS_X[1] + 0.008), 0.02), front(0.0135), 8, 12);
    addPatch(trim, C.lens, rounded(HEAD_OUTER_LENS_Y[0], HEAD_OUTER_LENS_Y[1], s * HEAD_OUTER_LENS_X[0], s * HEAD_OUTER_LENS_X[1], 0.016), front(0.016), 8, 12);
    addPatch(trim, C.frame, rounded(0.612, 0.728, s * 0.787 - 0.006, s * 0.787 + 0.006, 0.002), front(0.0135), 12, 2);
  }
}

function addGrille(trim: PartBin, front: LiftMap): void {
  const grille = roundCorners([[0.552, -0.36], [0.676, -0.43], [0.676, 0.43], [0.552, 0.36]], 0.026, 4);
  addRecess({ lip: trim, lipColor: C.frame, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.014, lipWidth: 0.012 }, grille, front, 8, 14);
  for (let i = 0; i < 7; i++) {
    const y = 0.562 + i * 0.0165;
    addPatch(trim, C.slat, rounded(y, y + 0.004, -0.40, 0.40, 0.001), front(0.007), 1, 10);
  }
  for (let i = -10; i <= 10; i++) {
    const x = i * 0.036;
    addPatch(trim, C.slat, rounded(0.562, 0.668, x - 0.002, x + 0.002, 0.001), front(0.0065), 2, 1);
  }
}

function addBumperFace(body: PartBin, trim: PartBin, h: Hull): void {
  const map = frontBumperMap(h);
  const dark = { lip: trim, lipColor: C.frame, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack };
  addRecess({ ...dark, crest: 0.016, lipWidth: 0.012 }, roundCorners([[0.275, -0.50], [0.47, -0.46], [0.47, 0.46], [0.275, 0.50]], 0.03, 4), map, 8, 14);
  for (let i = 0; i < 8; i++) {
    const y = 0.288 + i * 0.024;
    addPatch(trim, C.slat, rounded(y, y + 0.005, -0.47, 0.47, 0.001), map(0.008), 1, 10);
  }
  for (let i = -13; i <= 13; i++) {
    const x = i * 0.036;
    addPatch(trim, C.slat, rounded(0.285, 0.462, x - 0.002, x + 0.002, 0.001), map(0.0075), 2, 1);
  }
  addPatch(trim, C.plate, rounded(FRONT_PLATE_Y[0], FRONT_PLATE_Y[1], -PLATE_X, PLATE_X, 0.012), map(PLATE_LIFT), 5, 8);
  for (const s of SIDES) {
    addRecess({ ...dark, floorColor: C.amber, crest: 0.012, lipWidth: 0.009 }, roundCorners([[TURN_Y[0], s * TURN_X[0]], [TURN_Y[1], s * (TURN_X[0] - 0.02)], [TURN_Y[1], s * TURN_X[1]], [TURN_Y[0], s * (TURN_X[1] - 0.01)]], 0.014, 3), map, 6, 8);
    addRecess({ ...dark, crest: 0.008, lipWidth: 0.006 }, disc(COVER_Y, s * COVER_X, COVER_R + 0.007, 40), map, 20, 20);
    addPatch(body, C.paint, disc(COVER_Y, s * COVER_X, COVER_R, 40), domeMap(map, COVER_Y, s * COVER_X, COVER_R, COVER_R, 0.009, 0.005), 20, 20);
    addRecess({ ...dark, crest: 0.012, lipWidth: 0.008 }, roundCorners([[0.30, s * 0.80], [0.395, s * 0.79], [0.395, s * 0.885], [0.30, s * 0.875]], 0.02, 3), map, 6, 6);
    for (let i = 0; i < 3; i++) {
      const y = 0.32 + i * 0.026;
      addPatch(body, C.paint, rounded(y, y + 0.009, s * 0.805, s * 0.87, 0.002), map(0.008), 1, 5);
    }
  }
  addRecess({ lip: body, lipColor: C.paint, wall: body, wallColor: C.paint, floorColor: C.paint, crest: 0.016, floor: 0.016, lipWidth: 0.02 }, rounded(0.24, 0.258, -0.72, 0.72, 0.008), map, 3, 18);
}

/** Frente GC8: faróis de duas lentes, grade de tela, para-choque com tampas redondas e boca baixa. */
export function addNose(body: PartBin, trim: PartBin, h: Hull): void {
  const front = faceMap(h, 1);
  addRecess({ lip: body, lipColor: C.paint, wall: body, wallColor: C.paint, floorColor: C.paint, crest: FRONT_BUMPER_LIFT, floor: FRONT_BUMPER_LIFT, lipWidth: LIP_GROW, rim: swap(front)(-0.003) }, frontBumperOutline(), swap(front), 22, 16);
  addHeadLamps(trim, headLampMap(h));
  addGrille(trim, front);
  addBumperFace(body, trim, h);
  for (const side of SIDES) {
    addSeam(body, trim, [[2.02, FRONT_BUMPER_Y], [1.86, FRONT_BUMPER_Y + 0.002], [1.70, FRONT_BUMPER_Y + 0.006]], onSide(h, side, SEAM_LIFT), SEAM_W, 24);
  }
}

/** Tomada elevada: boca escura virada para a frente e topo que morre na lataria. */
function addScoop(body: PartBin, trim: PartBin, base: (z: number, x: number) => number, s: typeof HOOD_SCOOP): void {
  const edge = (u: number): number => Math.pow(1 - Math.abs(u) ** s.power, 1 / s.power);
  const rows: Pt3[][] = [];
  for (let i = 0; i <= SCOOP_ROWS; i++) {
    const t = i / SCOOP_ROWS;
    const z = s.front + (s.rear - s.front) * t;
    const rise = s.height * (1 - t ** s.fade) * Math.min(1, 0.6 + 8 * t);
    const row: Pt3[] = [];
    for (let j = -SCOOP_COLS; j <= SCOOP_COLS; j++) {
      const u = j / SCOOP_COLS;
      const x = u * s.half;
      row.push([x, base(z, x) - 0.006 + (rise + 0.006) * edge(u), z]);
    }
    rows.push(row);
  }
  const below: Pt3 = [0, base(s.front, 0) - 0.5, (s.front + s.rear) / 2];
  body.add(orientLoft(loftSurface(rows), below, -1), C.paint);
  const mouth: Pt3[][] = [0, 1].map((k) => rows[0].map(([x, y, z]): Pt3 => [x, k === 0 ? base(z, x) - 0.01 : y, z + 0.002]));
  trim.add(orientLoft(loftSurface(mouth), [0, below[1], s.rear], -1), C.grilleBack);
}

/** Capô: linha fechada, tomada central baixa, dois respiros de aletas e presilhas. */
export function addHood(body: PartBin, trim: PartBin, h: Hull): void {
  const top = onTop(h, SEAM_LIFT);
  addSeam(body, trim, [
    [COWL_Z + 0.03, -0.80], [1.5, -0.82], [1.95, -0.77], [2.16, -0.52], [2.245, 0],
    [2.16, 0.52], [1.95, 0.77], [1.5, 0.82], [COWL_Z + 0.03, 0.80],
  ], top, SEAM_W, 70);
  addScoop(body, trim, (z, x) => hullTop(h, z, x), HOOD_SCOOP);
  for (const s of SIDES) {
    const vent = roundCorners([[1.54, s * 0.44], [1.76, s * 0.44], [1.76, s * 0.71], [1.54, s * 0.71]], 0.05, 4);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.02, lipWidth: 0.02 }, vent, (l) => onTop(h, l), 8, 8);
    for (let i = 1; i < 4; i++) {
      const z = 1.56 + i * 0.044;
      addPatch(body, C.paint, [[z, s * 0.46], [z + 0.018, s * 0.46], [z + 0.018, s * 0.69], [z, s * 0.69]], onTop(h, 0.014), 1, 6);
    }
    addPatch(trim, C.ringChrome, ellipse(1.92, s * 0.72, 0.03, 0.022, 18), onTop(h, 0.008), 8, 4);
    addPatch(trim, C.exhaust, ellipse(1.92, s * 0.72, 0.012, 0.042, 18), onTop(h, 0.012), 6, 4);
  }
}

export function addRoofScoop(body: PartBin, trim: PartBin, c: Cabin): void {
  addScoop(body, trim, (z) => lineAt(c.roof, z), ROOF_SCOOP);
  addSeam(body, trim, [[ROOF_FRONT_Z - 0.01, -0.46], [ROOF_FRONT_Z + 0.012, 0], [ROOF_FRONT_Z - 0.01, 0.46]], roofMap(c, SEAM_LIFT), 0.014, 40);
}

/** Barreiro azul: tira fina que nasce atrás do arco e desce quase até o chão. */
function addMudFlaps(body: PartBin, h: Hull): void {
  for (const arch of h.arches) {
    const z = arch.z - arch.rx - 0.012;
    const rows: Pt3[][] = [];
    for (let i = 0; i <= FLAP_ROWS; i++) {
      const t = i / FLAP_ROWS;
      const y = 0.09 + (FLAP_TOP_Y - 0.09) * t;
      const zc = z - 0.03 + 0.06 * t * t;
      const outer = FLAP_OUTER_X - (FLAP_OUTER_X - FLAP_TUCK_X) * Math.min(1, Math.max(0, (t - 0.47) / 0.34));
      rows.push(([[FLAP_INNER_X, 0.014], [outer, 0.014], [outer, -0.014], [FLAP_INNER_X, -0.014], [FLAP_INNER_X, 0.014]] as const)
        .map(([x, dz]): Pt3 => [arch.side * x, y, zc + dz]));
    }
    body.add(orientLoft(loftSurface(rows), [arch.side * 0.93, 0.28, z], -1), C.paint);
  }
}

/** Saia na cor do carro, porta longa de cupê, maçaneta, repetidor âmbar e barreiros. */
export function addSides(body: PartBin, trim: PartBin, h: Hull): void {
  addHatch(body, trim, onSide(h, 1, SEAM_LIFT), -1.62, -1.46, 0.72, 0.81, SEAM_W);
  const rocker = h.shape.rockerY;
  addSill(body, C.paint, h, rocker + 0.002, rocker + 0.10, 0.015);
  addMudFlaps(body, h);
  for (const side of SIDES) {
    const map = onSide(h, side, SEAM_LIFT);
    addSeam(body, trim, [[0.815, rocker + 0.11], [0.815, 0.60], [0.80, 0.84], [0.74, 0.975]], map, SEAM_W, 28);
    addSeam(body, trim, [[-0.58, rocker + 0.11], [-0.58, 0.60], [-0.58, 0.84], [-0.56, 0.985]], map, SEAM_W, 28);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.handle, floorColor: C.handle, crest: 0.012, lipWidth: 0.01 }, ellipse(-0.40, 0.895, 0.088, 0.022, 24), (l) => onSide(h, side, l), 12, 4);
    addRecess({ lip: trim, lipColor: C.frame, wall: trim, wallColor: C.grilleBack, floorColor: C.amber, crest: 0.008, lipWidth: 0.006 }, rounded(SIDE_REPEATER_Z - 0.055, SIDE_REPEATER_Z + 0.055, SIDE_REPEATER_Y - 0.02, SIDE_REPEATER_Y + 0.02, 0.016), (l) => onSide(h, side, l), 6, 4);
  }
}

export function tailLampOutline(s: number): Pt[] {
  return roundCorners([
    [0.712, s * 0.515], [0.875, s * 0.555], [0.915, s * 0.70], [0.90, s * 0.90], [0.80, s * 1.02], [0.712, s * 1.015],
  ], 0.03, 4);
}

export function tailRedOutline(s: number): Pt[] {
  return roundCorners([
    [TAIL_SPLIT_Y, s * 0.545], [0.866, s * 0.568], [0.903, s * 0.70], [0.888, s * 0.89], [0.815, s * 0.995], [TAIL_SPLIT_Y, s * 0.995],
  ], 0.022, 3);
}

function addTailLamps(trim: PartBin, rear: LiftMap): void {
  for (const s of SIDES) {
    addRecess({ lip: trim, lipColor: C.frame, wall: trim, wallColor: C.grilleBack, floorColor: C.tailDeep, crest: 0.014, floor: 0.006, lipWidth: 0.012, rim: rear(0.001) }, tailLampOutline(s), rear, 16, 22);
    addPatch(trim, C.tailRed, tailRedOutline(s), rear(0.0085), 12, 20);
    for (let i = 0; i < 2; i++) {
      const y = TAIL_SPLIT_Y + 0.028 + i * 0.03;
      addPatch(trim, C.tailDeep, rounded(y, y + 0.004, s * 0.58, s * 0.97, 0.001), rear(0.0095), 1, 12);
    }
    for (const [x0, x1] of [TAIL_INNER_X, TAIL_OUTER_X]) {
      addPatch(trim, C.ringChrome, rounded(TAIL_CLEAR_Y[0] - 0.006, TAIL_CLEAR_Y[1] + 0.006, s * (x0 - 0.006), s * (x1 + 0.006), 0.014), rear(0.0075), 6, 8);
      addPatch(trim, C.lens, rounded(TAIL_CLEAR_Y[0], TAIL_CLEAR_Y[1], s * x0, s * x1, 0.012), rear(0.0095), 6, 8);
    }
  }
}

/** Traseira GC8: lanterna vermelha sobre o bloco claro, para-choque saliente, nicho da placa e ponteira única. */
export function addTail(body: PartBin, trim: PartBin, h: Hull): void {
  const rear = faceMap(h, -1);
  const map = rearBumperMap(h);
  addRecess({ lip: body, lipColor: C.paint, wall: body, wallColor: C.paint, floorColor: C.paint, crest: REAR_BUMPER_LIFT, floor: REAR_BUMPER_LIFT, lipWidth: 0.018, rim: rear(-0.003) }, rounded(0.285, REAR_BUMPER_Y, -REAR_BUMPER_HALF, REAR_BUMPER_HALF, 0.05), rear, 12, 24);
  addSeam(body, trim, [[REAR_BUMPER_Y + 0.016, -0.90], [REAR_BUMPER_Y + 0.018, 0], [REAR_BUMPER_Y + 0.016, 0.90]], rear(SEAM_LIFT), SEAM_W);
  addTailLamps(trim, tailLampMap(h));
  addRecess({ lip: body, lipColor: C.paint, wall: body, wallColor: C.grilleBack, floorColor: C.paint, crest: 0.012, floor: -0.004, lipWidth: 0.018 }, rounded(0.395, 0.56, -0.355, 0.355, 0.02), map, 5, 8);
  addPatch(trim, C.plate, rounded(REAR_PLATE_Y[0], REAR_PLATE_Y[1], -PLATE_X, PLATE_X, 0.012), map(PLATE_LIFT - 0.008), 5, 8);
  addSeam(body, trim, [[0.345, -0.84], [0.335, -0.5], [0.33, 0], [0.335, 0.5], [0.345, 0.84]], map(SEAM_LIFT), SEAM_W);
  addRecess({ lip: trim, lipColor: C.skirt, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.01, lipWidth: 0.012 }, rounded(0.235, 0.283, -0.76, 0.76, 0.015), rear, 3, 12);
  for (const side of SIDES) {
    addSeam(body, trim, [[-1.80, REAR_BUMPER_Y + 0.004], [-2.0, REAR_BUMPER_Y + 0.002], [-2.14, REAR_BUMPER_Y]], onSide(h, side, SEAM_LIFT), SEAM_W, 28);
    addSeam(body, trim, [[0.935, side * 0.738], [0.97, side * 0.732], [1.0, side * 0.725]], rear(SEAM_LIFT), SEAM_W, 16);
  }
  addSeam(body, trim, [[0.685, -0.47], [0.69, 0], [0.685, 0.47]], rear(SEAM_LIFT), SEAM_W);
  addSeam(body, trim, [
    [-1.62, -0.74], [-1.95, -0.78], [-2.10, -0.72], [-2.13, 0], [-2.10, 0.72], [-1.95, 0.78], [-1.62, 0.74],
  ], onTop(h, SEAM_LIFT), SEAM_W, 60);
  addRecess({ lip: trim, lipColor: C.exhaust, wall: trim, wallColor: C.pipeMouth, floorColor: C.pipeMouth, crest: 0.03, lipWidth: 0.016 }, disc(0.30, 0.506, 0.078, 30), map, 18, 6);
}

export function addMirrors(trim: PartBin, c: Cabin): void {
  addMirrorPair(trim, trim, cabinSideAnchor(c, 0.62, 1.03), C.mirror);
}

function bladeSection(chord: number): Pt[] {
  const lead: Pt = [chord / 2, -0.012];
  const tail: Pt = [-chord / 2, 0.026];
  const upper = cubicSamples(lead, [chord * 0.3, 0.03], [-chord * 0.2, 0.042], tail, 10);
  const lower = cubicSamples(tail, [-chord * 0.2, -0.022], [chord * 0.3, -0.034], lead, 10).slice(0, -1);
  return [lead, ...upper, ...lower];
}

function legRow(s: number, t: number, baseY: number): Pt3[] {
  const y = baseY + (WING_TOP_Y - baseY) * t;
  const x = WING_LEG_X + WING_LEG_BOW * Math.sin(Math.PI * t);
  const zc = WING_LEG_Z + (WING_BLADE_Z - WING_LEG_Z) * t;
  const row: Pt3[] = [];
  for (let j = 0; j <= WING_LEG_COLS; j++) {
    const a = (j / WING_LEG_COLS) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    row.push([s * (x + WING_LEG_THICK * sn), y, zc + (WING_CHORD / 2) * Math.sign(c) * Math.abs(c) ** 0.45]);
  }
  return row;
}

function addDuckTail(body: PartBin, h: Hull): void {
  const rows: Pt3[][] = [];
  for (let i = 0; i <= DUCK_ROWS; i++) {
    const x = -DUCK_X + (2 * DUCK_X * i) / DUCK_ROWS;
    const end = Math.pow(1 - Math.abs(x / DUCK_X) ** 10, 0.1);
    rows.push(DUCK_PROFILE.map(([z, dy]): Pt3 => [x, hullTop(h, z, x) + dy * end, z]));
  }
  body.add(orientLoft(loftSurface(rows), [0, 0.6, -1.95], -1), C.paint);
}

/** Asa do rally: lábio sobre a tampa, duas pernas largas curvas e lâmina alta entre elas. */
export function addWing(body: PartBin, h: Hull): void {
  addDuckTail(body, h);
  const baseY = hullTop(h, WING_LEG_Z, WING_LEG_X) - 0.02;
  for (const s of SIDES) {
    const rows: Pt3[][] = [];
    for (let i = 0; i <= WING_LEG_ROWS; i++) rows.push(legRow(s, i / WING_LEG_ROWS, baseY));
    body.add(orientLoft(loftSurface(rows), [s * WING_LEG_X, 1.2, WING_LEG_Z - 0.06], -1), C.paint);
  }
  const blade = bladeSection(WING_CHORD).map(([a, b]): Pt => [a + WING_BLADE_Z, b + WING_TOP_Y]);
  body.add(extrudeProfile(blade, (WING_LEG_X + 0.02) * 2, 0.008, 2, 40), C.paint);
}
