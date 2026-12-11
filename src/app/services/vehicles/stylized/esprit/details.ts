import { Pt, SIDES } from '../types';
import { PartBin, extrudeProfile, profileTopAt, roundCorners } from '../kit';
import { C } from '../loft/materials';
import { Hull, hullTop } from '../loft/hull';
import { addSideBand, onSide, onTop } from '../loft/skin';
import { LiftMap, addPatch, addRecess, addRoundLamp, addSeam, archedFace, disc, faceMap, rounded, wrapFaceMap } from '../loft/patches';
import { addMirrors as addMirrorPair } from '../loft/mirror';
import { Cabin, cabinSideAnchor, cabinSideMap } from '../loft/cabin';
import { SEAM_LIFT, SEAM_W } from '../loft/standard';
import { COWL_Z, CREASE_Y } from './shape';

const ROCKER = 0.20;
const DOOR_FRONT_Z = 0.790;
const DOOR_REAR_Z = -0.515;
const DOOR_BOTTOM_Y = 0.330;
const BELT_SEAM_Y = 0.842;
const HANDLE_Z = -0.400;
const HANDLE_Y = 0.752;
const SPLIT_Y = CREASE_Y - 0.010;
const SPLIT_SLOPE = 0.006;
export const REPEATER_Z = 1.880;
export const REPEATER_Y = 0.505;
const REFLECTOR_Z = -1.960;
const REFLECTOR_Y = 0.430;

const BUMPER_Y0 = 0.398;
const BUMPER_Y1 = 0.500;
const BUMPER_X = 1.020;
export const CORNER_Y0 = 0.418;
export const CORNER_Y1 = 0.480;
export const CORNER_X0 = 0.600;
export const CORNER_X1 = 0.880;
export const CORNER_SPLIT_X = 0.745;
const DAM_Y0 = 0.170;
const DAM_Y1 = 0.250;

const LID_Z0 = 1.900;
const LID_Z1 = 2.140;
const LID_X0 = 0.400;
const LID_X1 = 0.800;
const LID_POD_X = (LID_X0 + LID_X1) / 2;
const POD_W = LID_X1 - LID_X0 - 0.03;
const POD_HEIGHT = 0.150;
export const POD_LAMP_Y = 0.078;
export const POD_LAMP_X = 0.092;
export const POD_LAMP_R = 0.056;
const BONNET_Z0 = 1.220;
const BONNET_X = 0.360;
const LOUVRE_Z = 1.140;
const LOUVRES = 5;

const TAIL_Y0 = 0.640;
const TAIL_Y1 = 0.800;
const TAIL_X = 0.960;
export const LAMP_Y0 = 0.662;
export const LAMP_Y1 = 0.778;
export const LAMP_X0 = 0.470;
export const LAMP_X1 = 0.880;
export const REVERSE_X1 = 0.540;
export const AMBER_X0 = 0.800;
const PLATE_X = 0.300;
const REAR_BUMPER_Y0 = 0.450;
const REAR_BUMPER_Y1 = 0.600;
const EXHAUST_X = [-0.330, -0.430];
const EXHAUST_Y = 0.380;
const EXHAUST_R = 0.036;
const FUEL_Z = -1.200;
const FUEL_Y = 1.000;
const FUEL_R = 0.058;

/** Face dianteira do para-choque: dobra o canto para a lanterna e a borracha continuarem na lateral. */
export function espritFrontWrap(h: Hull): LiftMap {
  return wrapFaceMap(h, 1, 0.860);
}

export function espritRearWrap(h: Hull): LiftMap {
  return wrapFaceMap(h, -1, 0.900);
}

/** Painel traseiro plano das lanternas e da placa. */
export function tailPanelMap(h: Hull): LiftMap {
  const face = archedFace(h, -1, TAIL_Y0, TAIL_Y1, TAIL_X, 6);
  return (lift) => face(0.002 + lift);
}

export function lidOutline(s: number): Pt[] {
  return rounded(LID_Z0, LID_Z1, s * LID_X0, s * LID_X1, 0.028);
}

function podBaseY(h: Hull): number {
  return hullTop(h, LID_Z0, LID_POD_X) - 0.012;
}

/** Face dianteira do farol erguido, em (y, x) a partir da base da caixa. */
export function podFaceMap(h: Hull, s: number, lift: number): (y: number, x: number) => readonly [number, number, number] {
  const base = podBaseY(h);
  return (y, x) => [s * LID_POD_X + x, base + y, LID_Z1 - 0.022 + lift];
}

/** Fechadas, as tampas completam o capô; abertas, viram a caixa com os dois faróis redondos. */
export function addClosedLids(bin: PartBin, h: Hull): void {
  for (const s of SIDES) addPatch(bin, C.paint, lidOutline(s), onTop(h, 0.0024), 6, 12);
}

export function addOpenPods(bin: PartBin, h: Hull): void {
  const base = podBaseY(h);
  const profile = roundCorners([
    [LID_Z1 - 0.018, base], [LID_Z0 + 0.010, base], [LID_Z0 + 0.030, base + POD_HEIGHT - 0.010], [LID_Z1 - 0.022, base + POD_HEIGHT],
  ], 0.012, 3);
  for (const s of SIDES) {
    bin.add(extrudeProfile(profile, POD_W, 0.010, 2, 32).translate(s * LID_POD_X, 0, 0), C.paint);
    const face = (lift: number) => podFaceMap(h, s, lift);
    addPatch(bin, C.frame, rounded(0.012, POD_HEIGHT - 0.012, -POD_W / 2 + 0.012, POD_W / 2 - 0.012, 0.016), face(0.001), 4, 8);
    for (const x of [-POD_LAMP_X, POD_LAMP_X]) {
      addRoundLamp(bin, { ring: C.ringChrome, deep: C.lensBack, lens: C.lens }, face, POD_LAMP_Y, x, POD_LAMP_R);
    }
  }
}

/** Frente: borracha preta de ponta a ponta com as lanternas de canto, placa lisa e a pá do defletor. */
export function addNose(body: PartBin, trim: PartBin, h: Hull): void {
  const wrap = espritFrontWrap(h);
  const face = faceMap(h, 1);
  addRecess({ lip: trim, lipColor: C.splitter, wall: trim, wallColor: C.splitter, floorColor: C.splitter, crest: 0.030, floor: 0.030, lipWidth: 0.010 }, rounded(BUMPER_Y0, BUMPER_Y1, -BUMPER_X, BUMPER_X, 0.030), wrap, 4, 28);
  for (const s of SIDES) {
    addRecess({ lip: trim, lipColor: C.ringChrome, wall: trim, wallColor: C.lensBack, floorColor: C.lensBack, crest: 0.040, floor: 0.034, lipWidth: 0.006 }, rounded(CORNER_Y0, CORNER_Y1, s * CORNER_X0, s * CORNER_X1, 0.010), wrap, 4, 10);
    addPatch(trim, C.lens, rounded(CORNER_Y0 + 0.008, CORNER_Y1 - 0.008, s * (CORNER_X0 + 0.010), s * (CORNER_SPLIT_X - 0.004), 0.006), wrap(0.039), 3, 6);
    addPatch(trim, C.amber, frontTurnLens(s), wrap(0.039), 3, 6);
  }
  addRecess({ lip: trim, lipColor: C.frame, wall: trim, wallColor: C.frame, floorColor: C.frame, crest: 0.036, floor: 0.034, lipWidth: 0.006 }, rounded(0.410, 0.488, -0.270, 0.270, 0.008), face, 3, 10);
  addPatch(trim, C.plate, rounded(0.418, 0.480, -0.258, 0.258, 0.006), face(0.037), 3, 10);
  addRecess({ lip: trim, lipColor: C.splitter, wall: trim, wallColor: C.splitter, floorColor: C.splitter, crest: 0.050, floor: 0.050, lipWidth: 0.012 }, rounded(DAM_Y0, DAM_Y1, -0.900, 0.900, 0.030), face, 4, 20);
  for (const s of SIDES) {
    addPatch(trim, C.amber, rounded(REPEATER_Z - 0.045, REPEATER_Z + 0.045, REPEATER_Y - 0.016, REPEATER_Y + 0.016, 0.008), onSide(h, s, 0.006), 3, 5);
  }
}

export function frontTurnLens(s: number): Pt[] {
  return rounded(CORNER_Y0 + 0.008, CORNER_Y1 - 0.008, s * (CORNER_SPLIT_X + 0.004), s * (CORNER_X1 - 0.010), 0.006);
}

/** Capô: tampa central, tampas dos faróis, divisas longas até o cowl e a fileira de fendas antes do para-brisa. */
export function addHood(body: PartBin, trim: PartBin, h: Hull): void {
  const top = onTop(h, SEAM_LIFT);
  const bonnet = roundCorners([[BONNET_Z0, -BONNET_X], [LID_Z1, -BONNET_X], [LID_Z1, BONNET_X], [BONNET_Z0, BONNET_X]], 0.03, 3);
  addSeam(body, trim, [...bonnet, bonnet[0]], top, SEAM_W, 60);
  addSeam(body, trim, [[COWL_Z + 0.030, -0.840], [COWL_Z + 0.030, 0], [COWL_Z + 0.030, 0.840]], top, SEAM_W, 30);
  for (const s of SIDES) {
    addSeam(body, trim, [[COWL_Z + 0.030, s * 0.840], [1.400, s * 0.835], [LID_Z0 - 0.020, s * 0.826]], top, SEAM_W, 22);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.003, floor: 0.001, lipWidth: 0.006 }, lidOutline(s), (l) => onTop(h, l), 6, 12);
  }
  for (let i = 0; i < LOUVRES; i++) {
    const x = (i - (LOUVRES - 1) / 2) * 0.115;
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.008, floor: 0.001, lipWidth: 0.006 }, rounded(LOUVRE_Z - 0.018, LOUVRE_Z + 0.018, x - 0.036, x + 0.036, 0.010), (l) => onTop(h, l), 4, 6);
  }
}

function splitY(z: number): number {
  return SPLIT_Y + SPLIT_SLOPE * z;
}

/** Faixas de vinco entre os arcos: a divisa das duas metades da carroceria para no lábio de cada caixa. */
function splitSpans(h: Hull): Pt[] {
  const left = h.arches.filter((a) => a.side === 1).sort((a, b) => a.z - b.z);
  const cut = left.map((arch): Pt => {
    const zs = arch.outline.map((p) => p[0]);
    let lo = Math.max(...zs);
    let hi = Math.min(...zs);
    for (let z = Math.min(...zs); z <= Math.max(...zs); z += 0.005) {
      if (profileTopAt(arch.outline, z) < splitY(z) - 0.012) continue;
      lo = Math.min(lo, z);
      hi = Math.max(hi, z);
    }
    return [lo - 0.012, hi + 0.012];
  });
  return [[h.rearZ + 0.06, cut[0][0]], [cut[0][1], cut[1][0]], [cut[1][1], h.noseZ - 0.20]];
}

/** Portas, divisa da cintura, saia preta, maçaneta, refletores e retrovisor. */
export function addSides(body: PartBin, trim: PartBin, h: Hull): void {
  addSideBand(trim, C.skirt, h, ROCKER + 0.002, ROCKER + 0.070, 0.006);
  const spans = splitSpans(h);
  for (const side of SIDES) {
    const map = onSide(h, side, SEAM_LIFT);
    for (const [z0, z1] of spans) {
      addSeam(body, trim, [[z0, splitY(z0)], [(z0 + z1) / 2, splitY((z0 + z1) / 2)], [z1, splitY(z1)]], map, SEAM_W, 30);
    }
    addSeam(body, trim, [[DOOR_FRONT_Z, DOOR_BOTTOM_Y], [DOOR_FRONT_Z + 0.004, 0.560], [DOOR_FRONT_Z + 0.006, BELT_SEAM_Y]], map, SEAM_W, 30);
    addSeam(body, trim, [[DOOR_REAR_Z, DOOR_BOTTOM_Y], [DOOR_REAR_Z - 0.004, 0.560], [DOOR_REAR_Z - 0.006, BELT_SEAM_Y]], map, SEAM_W, 30);
    addSeam(body, trim, [[DOOR_FRONT_Z - 0.010, DOOR_BOTTOM_Y], [0.140, DOOR_BOTTOM_Y], [DOOR_REAR_Z + 0.010, DOOR_BOTTOM_Y]], map, SEAM_W, 22);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.handle, floorColor: C.handle, crest: 0.008, floor: 0.002, lipWidth: 0.008 }, rounded(HANDLE_Z - 0.065, HANDLE_Z + 0.065, HANDLE_Y - 0.020, HANDLE_Y + 0.020, 0.008), (l) => onSide(h, side, l), 6, 4);
    addPatch(trim, C.handle, rounded(HANDLE_Z - 0.060, HANDLE_Z - 0.005, HANDLE_Y - 0.012, HANDLE_Y + 0.012, 0.006), onSide(h, side, 0.007), 4, 3);
    addRecess({ lip: trim, lipColor: C.ringChrome, wall: trim, wallColor: C.tailDeep, floorColor: C.tailDeep, crest: 0.010, floor: 0.004, lipWidth: 0.005 }, rounded(REFLECTOR_Z - 0.050, REFLECTOR_Z + 0.050, REFLECTOR_Y - 0.018, REFLECTOR_Y + 0.018, 0.006), (l) => onSide(h, side, l), 3, 6);
    addPatch(trim, C.tailRed, rounded(REFLECTOR_Z - 0.044, REFLECTOR_Z + 0.044, REFLECTOR_Y - 0.012, REFLECTOR_Y + 0.012, 0.004), onSide(h, side, 0.009), 3, 6);
  }
}

/** Tampas do tanque na coluna traseira, uma de cada lado, como no carro real. */
export function addSails(body: PartBin, trim: PartBin, c: Cabin): void {
  for (const s of SIDES) {
    const map = (lift: number) => cabinSideMap(c, s, lift);
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.004, floor: 0.001, lipWidth: 0.005 }, disc(FUEL_Z, FUEL_Y, FUEL_R, 32), map, 10, 10);
    addPatch(body, C.paint, disc(FUEL_Z, FUEL_Y, FUEL_R - 0.008, 32), map(0.006), 10, 10);
    addPatch(trim, C.ringChrome, disc(FUEL_Z, FUEL_Y, 0.014, 16), map(0.008), 4, 4);
  }
}

export function tailLampOutline(s: number, x0: number, x1: number): Pt[] {
  return rounded(LAMP_Y0, LAMP_Y1, s * x0, s * x1, 0.010);
}

/** Traseira: placa funda entre as lanternas, borracha preta envolvente, saia com fendas e escape duplo. */
export function addTail(body: PartBin, trim: PartBin, h: Hull): void {
  const panel = tailPanelMap(h);
  const rear = faceMap(h, -1);
  const wrap = espritRearWrap(h);
  addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.frame, floorColor: C.frame, crest: 0.012, floor: 0.003, lipWidth: 0.010 }, rounded(LAMP_Y0, LAMP_Y1, -PLATE_X, PLATE_X, 0.012), panel, 4, 10);
  addPatch(trim, C.plate, rounded(LAMP_Y0 + 0.016, LAMP_Y1 - 0.016, -PLATE_X + 0.030, PLATE_X - 0.030, 0.008), panel(0.006), 3, 10);
  for (const s of SIDES) {
    addRecess({ lip: trim, lipColor: C.frame, wall: trim, wallColor: C.tailDeep, floorColor: C.tailDeep, crest: 0.012, floor: 0.002, lipWidth: 0.012 }, tailLampOutline(s, LAMP_X0, LAMP_X1), panel, 4, 12);
    addPatch(trim, C.lens, tailLampOutline(s, LAMP_X0 + 0.010, REVERSE_X1 - 0.004), panel(0.010), 3, 4);
    for (const [y0, y1] of tailRedRows()) addPatch(trim, C.tailRed, rounded(y0, y1, s * (REVERSE_X1 + 0.004), s * (AMBER_X0 - 0.004), 0.006), panel(0.010), 3, 8);
    addPatch(trim, C.ringChrome, rounded((LAMP_Y0 + LAMP_Y1) / 2 - 0.004, (LAMP_Y0 + LAMP_Y1) / 2 + 0.004, s * (REVERSE_X1 + 0.004), s * (AMBER_X0 - 0.004), 0.003), panel(0.012), 1, 8);
    addPatch(trim, C.amber, tailLampOutline(s, AMBER_X0 + 0.004, LAMP_X1 - 0.010), panel(0.010), 3, 4);
  }
  addRecess({ lip: trim, lipColor: C.splitter, wall: trim, wallColor: C.splitter, floorColor: C.splitter, crest: 0.040, floor: 0.040, lipWidth: 0.010 }, rounded(REAR_BUMPER_Y0, REAR_BUMPER_Y1, -0.970, 0.970, 0.030), wrap, 4, 28);
  for (const s of SIDES) {
    addRecess({ lip: body, lipColor: C.paint, wall: trim, wallColor: C.grilleBack, floorColor: C.grilleBack, crest: 0.008, floor: 0.002, lipWidth: 0.008 }, rounded(0.395, 0.420, s * 0.150, s * 0.560, 0.010), rear, 3, 10);
  }
  for (const x of EXHAUST_X) {
    addRecess({ lip: trim, lipColor: C.exhaust, wall: trim, wallColor: C.pipeMouth, floorColor: C.pipeMouth, crest: 0.060, floor: 0.020, lipWidth: 0.008 }, disc(EXHAUST_Y, x, EXHAUST_R, 20), rear, 6, 6);
  }
}

export function tailRedRows(): Pt[] {
  const mid = (LAMP_Y0 + LAMP_Y1) / 2;
  return [[LAMP_Y0 + 0.010, mid - 0.006], [mid + 0.006, LAMP_Y1 - 0.010]];
}

export function addMirrors(body: PartBin, trim: PartBin, c: Cabin): void {
  addMirrorPair(body, trim, cabinSideAnchor(c, 0.620, 0.880), C.mirror, 0.55);
}

