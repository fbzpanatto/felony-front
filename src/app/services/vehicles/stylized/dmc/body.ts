import { Pt } from '../types';
import { Carve, PartBin, addBox, cubicSamples, profileTopAt, roundCorners } from '../kit';
import { WheelArch } from '../arches';
import { C } from '../passenger/materials';
import { EndCap, capSeamPoint } from '../passenger/cap';
import { BumperOptions } from '../passenger/bumper';
import {
  CrownShape, FlankShape,
  crownCarve as kitCrown, flankCarve as kitFlank, flankPlanes, sliceCarve,
} from '../passenger/carves';
import { addGroove, grooveRect, sideMap, topMap } from '../passenger/groove';
import { addMapPatch } from '../classic/faces';
import { addMolding } from '../passenger/bumper';
import { Dims, ARCH_STYLE, BELT_Y, BODY_BEVEL, CORE_BEVEL } from './dims';
import { ClassicShellConfig, SkirtConfig } from '../classic/shell';

const NOSE_Y = 0.615;
const HOOD_SLOPE = -0.06;
const DECK_Y = 0.845;
const DECK_START_Z = -0.65;
const CORE_STEPS = 8;
const SIDE_STEPS = 3;

export const FRONT_CAP = (d: Dims): EndCap => ({
  dir: 1, power: 6.0, startZ: d.frontStart, tipZ: d.tipZ,
  topY: NOSE_Y, topSlope: HOOD_SLOPE, topDrop: 0.04, botRise: 0.085,
});

export const REAR_CAP = (d: Dims): EndCap => ({
  dir: -1, power: 8.0, startZ: d.rearStart, tipZ: d.tipZ,
  topY: DECK_Y, topSlope: -0.015, topDrop: 0.02, botRise: 0.09,
});

function hoodCurve(d: Dims): Pt[] {
  return cubicSamples([d.frontStart, NOSE_Y], [1.70, 0.68], [1.25, 0.785], [0.95, BELT_Y], 9);
}

function deckCurve(d: Dims): Pt[] {
  return cubicSamples([DECK_START_Z, BELT_Y], [-1.40, 0.838], [-1.85, 0.844], [-d.rearStart, DECK_Y], 7);
}

export function bodyProfile(d: Dims): Pt[] {
  const hood = hoodCurve(d);
  const deck = deckCurve(d);
  return [
    [-d.rearStart, d.bottom],
    [d.frontStart, d.bottom],
    [d.frontStart, NOSE_Y],
    capSeamPoint(FRONT_CAP(d)),
    ...hood.slice(1),
    [DECK_START_Z, BELT_Y],
    ...deck.slice(0, -1),
    capSeamPoint(REAR_CAP(d)),
    deck[deck.length - 1],
  ];
}

const CROWN_SHAPE = (d: Dims): CrownShape => ({
  shellX: d.shellX,
  crown: 0.014,
  yFrom: 0.70,
  yTo: 0.82,
  frontFrom: 0.90,
  frontTo: 1.35,
  rearFrom: -2.16,
  rearTo: -1.80,
});

export function crownCarve(d: Dims): Carve {
  return kitCrown(CROWN_SHAPE(d));
}

const FLANK_ROWS = [
  { y: 0.165, dx: -0.045 },
  { y: 0.42, dx: 0.0 },
  { y: 0.60, dx: 0.012 },
  { y: 0.72, dx: -0.010 },
  { y: 0.90, dx: -0.038 },
];

export function flankShape(d: Dims, arches: readonly WheelArch[]): FlankShape {
  return {
    shellX: d.shellX,
    rows: FLANK_ROWS,
    flares: arches.filter((a) => a.side === 1).map((a) => ({
      z: a.z, cy: a.cy, rx: a.rx, ry: a.ry, swell: 0.018, reach: 0.13,
    })),
  };
}

export function flankCarve(d: Dims, arches: readonly WheelArch[]): Carve {
  return kitFlank(flankShape(d, arches));
}

export function sliceDmc(d: Dims, arches: readonly WheelArch[]): Carve {
  return sliceCarve(flankPlanes(flankShape(d, arches)));
}

export const FRONT_BUMPER: BumperOptions = {
  y0: 0.165, y1: 0.325, face: 0.020, flank: 0.010, topR: 0.014,
  lip: 0.04, gap: 0.02, under: 0.05, color: C.bumper,
};
export const REAR_BUMPER: BumperOptions = { ...FRONT_BUMPER, y1: 0.34 };

export const SKIRT: SkirtConfig = { lift: 0.006, height: 0.10, thick: 0.026, color: C.skirt, strip: C.skirtStrip };

const DOOR_FRONT_Z = 0.92;
const DOOR_REAR_Z = -0.48;
const DOOR_SILL_Y = 0.30;
const DOOR_TOP_Y = 0.805;

function addShutLines(body: PartBin, d: Dims): void {
  const groove = { width: 0.006, rise: 0.006 };
  const door = roundCorners([
    [DOOR_FRONT_Z, DOOR_TOP_Y], [DOOR_FRONT_Z, DOOR_SILL_Y],
    [DOOR_REAR_Z, DOOR_SILL_Y], [DOOR_REAR_Z, DOOR_TOP_Y],
  ], 0.05, 4);
  const hood = roundCorners(grooveRect(1.02, 1.94, -0.70, 0.70), 0.08, 4);
  for (const side of [1, -1]) addGroove(body, sideMap(side, d.shellX), door, groove);
  addGroove(body, topMap((z) => profileTopAt(bodyProfile(d), z)), hood, { ...groove, closed: true });
}

/** Faixa preta de borracha que atravessa a lateral inteira, marca registrada do DeLorean. */
export function addSideMolding(trim: PartBin, d: Dims, arches: readonly WheelArch[]): void {
  const section: Pt[] = [[0.0, 0.44], [0.014, 0.455], [0.014, 0.525], [0.0, 0.54]];
  const front = arches.find((a) => a.side === 1 && a.z > 0)!;
  const rear = arches.find((a) => a.side === 1 && a.z < 0)!;
  const spans: [number, number][] = [
    [1.98, front.z + front.rx * 0.93],
    [front.z - front.rx * 0.95, rear.z + rear.rx * 0.95],
    [rear.z - rear.rx * 0.93, -2.03],
  ];
  for (const side of [1, -1]) {
    for (const [z0, z1] of spans) addMolding(trim, side, d.shellX, z0, z1, section, C.rubber);
  }
}

/** Persianas do vidro traseiro: cinco lâminas pintadas sobre o convés. */
export function addLouvres(trim: PartBin, d: Dims): void {
  const map = topMap((z) => profileTopAt(bodyProfile(d), z));
  for (let i = 0; i < 6; i++) {
    const z = -1.02 - i * 0.13;
    addMapPatch(trim, map, roundCorners([[z - 0.055, -0.68], [z + 0.055, -0.68], [z + 0.055, 0.68], [z - 0.055, 0.68]], 0.02, 3), 0.006, C.skirt);
    addMapPatch(trim, map, roundCorners([[z - 0.045, -0.66], [z + 0.045, -0.66], [z + 0.045, 0.66], [z - 0.045, 0.66]], 0.018, 3), 0.003, C.arch);
  }
}

export const DMC_SHELL: ClassicShellConfig = {
  profile: bodyProfile,
  frontCap: FRONT_CAP,
  rearCap: REAR_CAP,
  frontInner: (d) => hoodCurve(d)[1],
  rearInner: (d) => deckCurve(d).at(-2)!,
  archStyle: ARCH_STYLE,
  bodyBevel: BODY_BEVEL,
  coreBevel: CORE_BEVEL,
  coreSteps: CORE_STEPS,
  sideSteps: SIDE_STEPS,
  bumpers: { front: FRONT_BUMPER, rear: REAR_BUMPER },
  skirt: SKIRT,
  details: (body, trim, d, arches) => {
    addShutLines(body, d);
    addSideMolding(trim, d, arches);
  },
};

export { addBox };
