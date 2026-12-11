import { Pt, StylizedWheelSlot } from '../types';
import { Carve, PartBin, cubicSamples } from '../kit';
import { WheelArch, wheelArches } from '../arches';
import { C } from '../passenger/materials';
import { addBodySides, addSkirt } from '../passenger/shell';
import { CapFrame, EndCap, capGeometry, capSeamPoint } from '../passenger/cap';
import { crownCarve as kitCrownCarve } from '../passenger/carves';
import { ARCH_STYLE, BELT_Y, CORE_BEVEL, COWL_Z, Dims, SLAB_BEVEL } from './dims';

const HOOD_END_Y = 0.84;
const HOOD_SLOPE = -0.14;
const DECK_END_Y = 0.965;
const DECK_SLOPE = -0.08;
const DECK_START_Z = -1.50;
const CORE_STEPS = 8;
const SIDE_STEPS = 3;
const SKIRT_LIFT = 0.012;
const SKIRT_HEIGHT = 0.12;

export function frontCap(d: Dims): EndCap {
  return { dir: 1, power: 2.2, startZ: d.frontStart, tipZ: d.tipZ, topY: HOOD_END_Y, topSlope: HOOD_SLOPE, topDrop: 0.04, botRise: 0.06 };
}

export function rearCap(d: Dims): EndCap {
  return { dir: -1, power: 2.8, startZ: d.rearStart, tipZ: d.tipZ, topY: DECK_END_Y, topSlope: DECK_SLOPE, topDrop: 0.03, botRise: 0.08 };
}

export function capFrame(d: Dims): CapFrame {
  return { shellX: d.shellX, bottom: d.bottom, bevel: SLAB_BEVEL };
}

export function archesFor(d: Dims, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return wheelArches(slots, d.bottom, ARCH_STYLE);
}

function hoodCurve(d: Dims): Pt[] {
  return cubicSamples([d.frontStart, HOOD_END_Y], [d.frontStart - 0.4, HOOD_END_Y - HOOD_SLOPE * 0.4], [1.2, BELT_Y], [COWL_Z, BELT_Y], 8);
}

function deckCurve(d: Dims): Pt[] {
  return cubicSamples([DECK_START_Z, BELT_Y], [-1.62, BELT_Y], [-d.rearStart + 0.30, DECK_END_Y - DECK_SLOPE * 0.30], [-d.rearStart, DECK_END_Y], 6);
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
    ...deck.slice(1, -1),
    capSeamPoint(rearCap(d)),
    deck[deck.length - 1],
  ];
}

export function crownCarve(d: Dims): Carve {
  return kitCrownCarve({
    shellX: d.shellX,
    crown: 0.026,
    yFrom: 0.78,
    yTo: 0.90,
    frontFrom: 0.90,
    frontTo: 1.40,
    rearFrom: -1.62,
    rearTo: -1.95,
  });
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
  body.add(capGeometry(frame, frontCap(d), hoodCurve(d)[1]), C.paint);
  body.add(capGeometry(frame, rearCap(d), deckCurve(d).at(-2)!), C.paint);
  addSkirt(trim, arches, ARCH_STYLE, {
    outerX: d.shellX + SKIRT_LIFT,
    bottomY: d.bottom,
    zLo: -d.rearStart + 0.1,
    zHi: d.frontStart - 0.1,
    height: SKIRT_HEIGHT,
    thick: 0.03,
    color: C.skirt,
    stripColor: C.skirtStrip,
  });
}
