import { offsetOutline } from '../passenger/glass';
import { cutOpenings, FRONT_HOLES, REAR_HOLES, FRONT_BUMPER_HOLES, REAR_BUMPER_HOLES } from './fascia';
import { Pt, SIDES, StylizedWheelSlot } from '../types';
import { Carve, PartBin, cubicSamples, profileTopAt, roundCorners } from '../kit';
import { WheelArch, wheelArches } from '../arches';
import { C } from '../passenger/materials';
import { addBodySides, addSkirt } from '../passenger/shell';
import { CapFrame, EndCap, capGeometry, capSeamPoint, capTopAt } from '../passenger/cap';
import { FlankShape, crownCarve as kitCrownCarve, flankCarve as kitFlankCarve, flankPlanes, sliceCarve } from '../passenger/carves';
import { BumperOptions, addBumper } from '../passenger/bumper';
import { addGroove, capFaceMap, grooveRect, roundPath, sideMap, topMap } from '../passenger/groove';
import { ARCH_STYLE, BELT_Y, CORE_BEVEL, COWL_Z, Dims, SLAB_BEVEL } from './dims';

const HOOD_END_Y = 0.86;
const HOOD_SLOPE = -0.13;
const DECK_END_Y = 0.985;
const DECK_SLOPE = -0.05;
const DECK_START_Z = -1.2;
const CORE_STEPS = 8;
const SIDE_STEPS = 3;
const SKIRT_LIFT = 0.012;
const SKIRT_HEIGHT = 0.13;
const FLARE_SWELL = 0.024;
const FLARE_REACH = 0.22;
const FLANK_ROWS = [
  { y: 0.205, dx: -0.065 },
  { y: 0.50, dx: 0 },
  { y: 0.66, dx: -0.024 },
  { y: 0.80, dx: 0.004 },
  { y: 0.99, dx: -0.045 },
];
const SHOULDER = { z0: -1.55, z1: 1.35, y0: 0.80, y1: 0.83, depth: -0.018, width: 0.022, fade: 0.5 };
const GROOVE = { width: 0.006, rise: 0.006 };
const DOOR_FRONT_Z = 0.80;
const DOOR_REAR_Z = -0.22;
const DOOR_SILL_Y = 0.34;
const DOOR_TOP_Y = 0.99;
const HOOD_REAR_Z = 0.97;
const HOOD_FRONT_Z = 1.93;
const HOOD_HALF = 0.65;
const GATE_BOTTOM_Y = 0.585;
const GATE_TOP_Y = 0.895;
const GATE_HALF = 0.43;
const FUEL_Z: [number, number] = [-1.80, -1.54];
const FUEL_Y: [number, number] = [0.81, 0.93];

export const FRONT_BUMPER: BumperOptions = { y0: 0.18, y1: 0.65, face: 0.025, flank: 0.012, topR: 0.012, lip: 0.05, gap: 0.02, under: 0.07, color: C.paint };
export const REAR_BUMPER: BumperOptions = { ...FRONT_BUMPER, y1: 0.60 };

export function frontCap(d: Dims): EndCap {
  return { dir: 1, power: 2.4, startZ: d.frontStart, tipZ: d.tipZ, topY: HOOD_END_Y, topSlope: HOOD_SLOPE, topDrop: 0.075, botRise: 0.14 };
}

export function rearCap(d: Dims): EndCap {
  return { dir: -1, power: 2.8, startZ: d.rearStart, tipZ: d.tipZ, topY: DECK_END_Y, topSlope: DECK_SLOPE, topDrop: 0.05, botRise: 0.15 };
}

export function capFrame(d: Dims): CapFrame {
  return { shellX: d.shellX, bottom: d.bottom, bevel: SLAB_BEVEL };
}

export function archesFor(d: Dims, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return wheelArches(slots, d.bottom, ARCH_STYLE);
}

function hoodCurve(d: Dims): Pt[] {
  return cubicSamples([d.frontStart, HOOD_END_Y], [d.frontStart - 0.4, HOOD_END_Y - HOOD_SLOPE * 0.4], [1.1, BELT_Y], [COWL_Z, BELT_Y], 8);
}

function deckCurve(d: Dims): Pt[] {
  return cubicSamples([DECK_START_Z, BELT_Y], [-1.55, BELT_Y], [-d.rearStart + 0.3, DECK_END_Y - DECK_SLOPE * 0.3], [-d.rearStart, DECK_END_Y], 6);
}

/** Bottom edge first (rear to front): cutArches inserts the wheel notches after profile[0]. */
export function bodyProfile(d: Dims): Pt[] {
  const hood = hoodCurve(d);
  const deck = deckCurve(d);
  return [
    [-d.rearStart, d.bottom],
    [d.frontStart, d.bottom],
    [d.frontStart, HOOD_END_Y],
    capSeamPoint(frontCap(d)),
    ...hood.slice(1),
    [DECK_START_Z, BELT_Y],
    ...deck.slice(0, -1),
    capSeamPoint(rearCap(d)),
    deck[deck.length - 1],
  ];
}

export function crownCarve(d: Dims): Carve {
  return kitCrownCarve({
    shellX: d.shellX,
    crown: 0.026,
    yFrom: 0.76,
    yTo: 0.88,
    frontFrom: 0.85,
    frontTo: 1.35,
    rearFrom: -2.02,
    rearTo: -2.2,
  });
}

export function flankShape(d: Dims, arches: readonly WheelArch[]): FlankShape {
  return {
    shellX: d.shellX,
    rows: FLANK_ROWS,
    lines: [SHOULDER],
    flares: arches.filter((a) => a.side === 1).map((a) => ({ z: a.z, cy: a.cy, rx: a.rx, ry: a.ry, swell: FLARE_SWELL, reach: FLARE_REACH })),
  };
}

export function flankCarve(d: Dims, arches: readonly WheelArch[]): Carve {
  return kitFlankCarve(flankShape(d, arches));
}

export function sliceKanjo(d: Dims, arches: readonly WheelArch[]): Carve {
  return sliceCarve(flankPlanes(flankShape(d, arches)));
}

function addShutLines(body: PartBin, d: Dims): void {
  const door = roundPath([[DOOR_FRONT_Z, DOOR_TOP_Y], [DOOR_FRONT_Z, DOOR_SILL_Y], [DOOR_REAR_Z, DOOR_SILL_Y], [DOOR_REAR_Z, DOOR_TOP_Y]], 0.07, 4);
  const fuel = roundCorners(grooveRect(FUEL_Z[0], FUEL_Z[1], FUEL_Y[0], FUEL_Y[1]), 0.03, 3);
  const front = frontCap(d);
  const profile = bodyProfile(d);
  const hoodTop = (z: number): number => (z <= front.startZ - 0.08 ? profileTopAt(profile, z) : capTopAt(front, z));
  const hood = roundCorners(grooveRect(HOOD_REAR_Z, HOOD_FRONT_Z, -HOOD_HALF, HOOD_HALF), 0.08, 4);
  const gate = roundCorners(grooveRect(GATE_BOTTOM_Y, GATE_TOP_Y, -GATE_HALF, GATE_HALF), 0.06, 4);
  for (const side of SIDES) {
    addGroove(body, sideMap(side, d.shellX), door, GROOVE);
    addGroove(body, sideMap(side, d.shellX), roundPath([[-0.22, 0.34], [-0.78, 0.34], [-0.92, 0.69], [-1.15, 0.92], [-1.15, 0.99]], 0.06, 5), GROOVE);
  }
  addGroove(body, sideMap(1, d.shellX), fuel, { ...GROOVE, closed: true });
  addGroove(body, topMap(hoodTop), hood, { ...GROOVE, closed: true });
  addGroove(body, capFaceMap(capFrame(d), rearCap(d)), gate, { ...GROOVE, closed: true });
}

export function addBody(body: PartBin, trim: PartBin, d: Dims, arches: readonly WheelArch[]): void {
  addBodySides(body, trim, bodyProfile(d), arches, ARCH_STYLE, {
    shellX: d.shellX,
    bottomY: d.bottom,
    coreBevel: CORE_BEVEL,
    sideBevel: SLAB_BEVEL,
    paint: C.paint,
    archDark: C.arch,
    coreSteps: CORE_STEPS,
    sideSteps: SIDE_STEPS,
  });
  const frame = capFrame(d);
  body.add(cutOpenings(capGeometry(frame, frontCap(d), hoodCurve(d)[1]), [...FRONT_HOLES,...FRONT_BUMPER_HOLES.map(p=>offsetOutline(p,0.025))]), C.paint);
  body.add(cutOpenings(capGeometry(frame, rearCap(d), deckCurve(d).at(-2)!), [...REAR_HOLES,...REAR_BUMPER_HOLES.map(p=>offsetOutline(p,0.025))]), C.paint);
  addShutLines(body, d);
  const rearArch = arches.find((a) => a.side === 1 && a.z < 0)!;
  const frontArch = arches.find((a) => a.side === 1 && a.z > 0)!;
  for (const [cap,options,holes] of [[frontCap(d),FRONT_BUMPER,FRONT_BUMPER_HOLES],[rearCap(d),REAR_BUMPER,REAR_BUMPER_HOLES]] as const) {
    const bumper = new PartBin();
    addBumper(bumper,frame,cap,arches,options);
    body.add(cutOpenings(bumper.build(),holes),C.paint);
  }
  addSkirt(trim, arches, ARCH_STYLE, {
    outerX: d.shellX + SKIRT_LIFT,
    bottomY: d.bottom,
    zLo: rearArch.z + rearArch.rx + ARCH_STYLE.lipBottom,
    zHi: frontArch.z - frontArch.rx - ARCH_STYLE.lipBottom,
    height: SKIRT_HEIGHT,
    thick: 0.03,
    color: C.skirt,
    stripColor: C.tailRed,
  });
}
