import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { PartBin, mergeAll, weatherGeometry } from './stylized/kit';
import { SIDES, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { WheelArch } from './stylized/arches';
import { Hull, hullFor } from './stylized/loft/hull';
import { addArchLips, addHullSkin, addUnderbody, onSide } from './stylized/loft/skin';
import { addCabinGlass, addCabinSkin, addWipers, cabinFor } from './stylized/loft/cabin';
import { disc, patch, rounded } from './stylized/loft/patches';
import { LoftAssets, LoftRig, loftRigBuilder } from './stylized/loft/rig';
import { SHOGUN_MATERIALS } from './stylized/shogun/materials';
import { ARCH_LIP, SHOGUN_CABIN, SHOGUN_HULL, WHEEL_TUCK } from './stylized/shogun/shape';
import {
  HEAD_DISC_R,
  HEAD_DISC_X,
  HEAD_DISC_Y,
  HEAD_OUTER_LENS_X,
  HEAD_OUTER_LENS_Y,
  SIDE_REPEATER_Y,
  SIDE_REPEATER_Z,
  TAIL_CLEAR_Y,
  TAIL_INNER_X,
  TAIL_OUTER_X,
  TURN_X,
  TURN_Y,
  addHood,
  addMirrors,
  addNose,
  addRoofScoop,
  addSides,
  addTail,
  addWing,
  frontBumperMap,
  headLampMap,
  tailLampMap,
  tailRedOutline,
} from './stylized/shogun/details';

export { shogunLiveryGeometry } from './stylized/shogun/livery';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedShogunRig = LoftRig;

export const STYLIZED_SHOGUN_TYPES: readonly VehicleType[] = ['shogun'];

const DEFAULT_COLOR = 0x0634b4;
const OVERLAY_LIFT = 0.012;

function headLenses(h: Hull): THREE.BufferGeometry {
  const front = headLampMap(h)(OVERLAY_LIFT + 0.012);
  return mergeAll(SIDES.flatMap((s) => [
    patch(disc(HEAD_DISC_Y, s * HEAD_DISC_X, HEAD_DISC_R, 26), front, 14, 8),
    patch(rounded(HEAD_OUTER_LENS_Y[0], HEAD_OUTER_LENS_Y[1], s * HEAD_OUTER_LENS_X[0], s * HEAD_OUTER_LENS_X[1], 0.016), front, 8, 12),
  ]));
}

function tailClear(h: Hull, side: number, [x0, x1]: readonly [number, number]): THREE.BufferGeometry {
  return patch(rounded(TAIL_CLEAR_Y[0], TAIL_CLEAR_Y[1], side * x0, side * x1, 0.012), tailLampMap(h)(OVERLAY_LIFT), 6, 10);
}

function blinkerGeometry(h: Hull, side: number): THREE.BufferGeometry {
  return mergeAll([
    patch(rounded(TURN_Y[0] + 0.006, TURN_Y[1] - 0.006, side * (TURN_X[0] + 0.006), side * (TURN_X[1] - 0.012), 0.01), frontBumperMap(h)(0.014), 6, 8),
    patch(rounded(SIDE_REPEATER_Z - 0.05, SIDE_REPEATER_Z + 0.05, SIDE_REPEATER_Y - 0.016, SIDE_REPEATER_Y + 0.016, 0.014), onSide(h, side, 0.012), 6, 4),
    tailClear(h, side, TAIL_OUTER_X),
  ]);
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): LoftAssets {
  const h = hullFor(spec, slots, SHOGUN_HULL);
  const cabin = cabinFor(h, SHOGUN_CABIN);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  addHullSkin(body, h);
  addArchLips(body, trim, h, ARCH_LIP);
  addUnderbody(trim, h);
  addCabinSkin(body, cabin);
  addCabinGlass(trim, glass, cabin);
  addWipers(trim, cabin);
  addRoofScoop(body, trim, cabin);
  addNose(body, trim, h);
  addHood(body, trim, h);
  addSides(body, trim, h);
  addTail(body, trim, h);
  addWing(body, h);
  addMirrors(trim, cabin);

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.25, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: headLenses(h),
    tailOverlay: mergeAll(SIDES.map((s) => patch(tailRedOutline(s), tailLampMap(h)(OVERLAY_LIFT), 12, 20))),
    reverseOverlay: mergeAll(SIDES.map((s) => tailClear(h, s, TAIL_INNER_X))),
    blinkerL: blinkerGeometry(h, 1),
    blinkerR: blinkerGeometry(h, -1),
  };
}

export const SHOGUN_RIG = loftRigBuilder({
  name: 'shogun',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: SHOGUN_MATERIALS,
  assets: buildAssets,
});

export const buildStylizedShogunRig = SHOGUN_RIG.build;
export const disposeStylizedShogunAssets = SHOGUN_RIG.dispose;

export function shogunArchLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return hullFor(spec, slots, SHOGUN_HULL).arches;
}
