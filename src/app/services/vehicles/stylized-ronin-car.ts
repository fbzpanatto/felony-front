import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { PartBin, mergeAll, weatherGeometry } from './stylized/kit';
import { SIDES, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { WheelArch } from './stylized/arches';
import { Hull, hullFor } from './stylized/loft/hull';
import { addArchLips, addHullSkin, addUnderbody, onSide } from './stylized/loft/skin';
import { addCabinGlass, addCabinSkin, addWipers, cabinFor } from './stylized/loft/cabin';
import { LAMP_LENS_SHARE, disc, ellipse, faceMap, lampLensMap, patch } from './stylized/loft/patches';
import { LoftAssets, LoftRig, loftRigBuilder } from './stylized/loft/rig';
import { RONIN_MATERIALS } from './stylized/ronin/materials';
import { RONIN_CABIN, RONIN_HULL, WHEEL_TUCK } from './stylized/ronin/shape';
import {
  HEAD_LENS_DX,
  HEAD_LENS_R,
  HEAD_X,
  HEAD_Y,
  TAIL_AMBER_X,
  TAIL_LENS_R,
  TAIL_RED_XS,
  TAIL_WHITE_X,
  addHood,
  addHoopWing,
  addMirrors,
  addNose,
  addSides,
  addTail,
  tailLensY,
  tailPodMap,
} from './stylized/ronin/details';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedRoninRig = LoftRig;

export const STYLIZED_RONIN_TYPES: readonly VehicleType[] = ['ronin'];

const DEFAULT_COLOR = 0xf07a10;
const OVERLAY_LIFT = 0.03;

function buildBlinkerGeometry(h: Hull, side: number): THREE.BufferGeometry {
  const front = faceMap(h, 1)(OVERLAY_LIFT);
  const pod = tailPodMap(h);
  const y = tailLensY(TAIL_AMBER_X);
  return mergeAll([
    patch(ellipse(0.535, side * 0.80, 0.018, 0.07, 18), front, 4, 6),
    patch(disc(y, side * TAIL_AMBER_X, TAIL_LENS_R * LAMP_LENS_SHARE), lampLensMap(pod, y, side * TAIL_AMBER_X, TAIL_LENS_R, 0.002), 18, 10),
    patch(ellipse(0.98, 0.70, 0.05, 0.016, 16), onSide(h, side, 0.012), 4, 3),
  ]);
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): LoftAssets {
  const h = hullFor(spec, slots, RONIN_HULL);
  const cabin = cabinFor(h, RONIN_CABIN);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  addHullSkin(body, h);
  addArchLips(body, trim, h);
  addUnderbody(trim, h);
  addCabinSkin(body, cabin);
  addCabinGlass(trim, glass, cabin);
  addWipers(trim, cabin);
  addNose(body, trim, h);
  addHood(body, trim, h);
  addSides(body, trim, h);
  addTail(body, trim, h);
  addMirrors(body, trim, cabin);
  addHoopWing(body, h);

  const front = faceMap(h, 1)(OVERLAY_LIFT);
  const pod = tailPodMap(h);
  const headOverlay = mergeAll(SIDES.flatMap((s) => HEAD_LENS_DX.map((dx) => patch(disc(HEAD_Y, s * (HEAD_X + dx), HEAD_LENS_R, 16), front, 5, 5))));
  const tailDisc = (x: number): THREE.BufferGeometry => patch(
    disc(tailLensY(x), x, TAIL_LENS_R * LAMP_LENS_SHARE),
    lampLensMap(pod, tailLensY(x), x, TAIL_LENS_R, 0.002),
    18,
    10,
  );
  const tailOverlay = mergeAll(SIDES.flatMap((s) => TAIL_RED_XS.map((x) => tailDisc(s * x))));
  const reverseOverlay = mergeAll(SIDES.map((s) => tailDisc(s * TAIL_WHITE_X)));

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.25, underside: 0.2 }),
    glass: glass.build(),
    headOverlay,
    tailOverlay,
    reverseOverlay,
    blinkerL: buildBlinkerGeometry(h, 1),
    blinkerR: buildBlinkerGeometry(h, -1),
  };
}

export const RONIN_RIG = loftRigBuilder({
  name: 'ronin',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: RONIN_MATERIALS,
  assets: buildAssets,
});

export const buildStylizedRoninRig = RONIN_RIG.build;
export const disposeStylizedRoninAssets = RONIN_RIG.dispose;

export function roninArchLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return hullFor(spec, slots, RONIN_HULL).arches;
}
