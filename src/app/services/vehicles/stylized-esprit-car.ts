import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { PartBin, mergeAll, weatherGeometry } from './stylized/kit';
import { SIDES, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { WheelArch } from './stylized/arches';
import { Hull, hullFor } from './stylized/loft/hull';
import { addArchLips, addHullSkin, addUnderbody, onSide } from './stylized/loft/skin';
import { addCabinGlass, addCabinSkin, addWipers, cabinFor } from './stylized/loft/cabin';
import { disc, lampLensMap, patch, rounded } from './stylized/loft/patches';
import { LoftAssets, LoftRig, loftRigBuilder } from './stylized/loft/rig';
import { ESPRIT_MATERIALS } from './stylized/esprit/materials';
import { ARCH_LIP, ESPRIT_CABIN, ESPRIT_HULL, WHEEL_TUCK } from './stylized/esprit/shape';
import {
  AMBER_X0,
  LAMP_X0,
  LAMP_X1,
  POD_LAMP_R,
  POD_LAMP_X,
  POD_LAMP_Y,
  REPEATER_Y,
  REPEATER_Z,
  REVERSE_X1,
  addClosedLids,
  addHood,
  addMirrors,
  addNose,
  addOpenPods,
  addSails,
  addSides,
  addTail,
  espritFrontWrap,
  frontTurnLens,
  podFaceMap,
  tailLampOutline,
  tailPanelMap,
  tailRedRows,
} from './stylized/esprit/details';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedEspritRig = LoftRig;

export const STYLIZED_ESPRIT_TYPES: readonly VehicleType[] = ['esprit'];

const DEFAULT_COLOR = 0xe8eaee;
const OVERLAY_LIFT = 0.013;

function blinkerGeometry(h: Hull, side: number): THREE.BufferGeometry {
  return mergeAll([
    patch(frontTurnLens(side), espritFrontWrap(h)(0.041), 3, 6),
    patch(tailLampOutline(side, AMBER_X0 + 0.004, LAMP_X1 - 0.010), tailPanelMap(h)(OVERLAY_LIFT), 3, 4),
    patch(rounded(REPEATER_Z - 0.045, REPEATER_Z + 0.045, REPEATER_Y - 0.016, REPEATER_Y + 0.016, 0.008), onSide(h, side, 0.008), 3, 5),
  ]);
}

function headOverlay(h: Hull): THREE.BufferGeometry {
  return mergeAll(SIDES.flatMap((s) => [-POD_LAMP_X, POD_LAMP_X].map((x) => {
    const face = (lift: number) => podFaceMap(h, s, lift);
    return patch(disc(POD_LAMP_Y, x, POD_LAMP_R * 0.86, 24), lampLensMap(face, POD_LAMP_Y, x, POD_LAMP_R, 0.003), 10, 10);
  })));
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): LoftAssets {
  const h = hullFor(spec, slots, ESPRIT_HULL);
  const cabin = cabinFor(h, ESPRIT_CABIN);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();
  const closed = new PartBin();
  const open = new PartBin();

  addHullSkin(body, h);
  addArchLips(body, trim, h, ARCH_LIP);
  addUnderbody(trim, h);
  addCabinSkin(body, cabin);
  addCabinGlass(trim, glass, cabin);
  addWipers(trim, cabin);
  addClosedLids(closed, h);
  addOpenPods(open, h);
  addNose(body, trim, h);
  addHood(body, trim, h);
  addSides(body, trim, h);
  addTail(body, trim, h);
  addMirrors(body, trim, cabin);
  addSails(body, trim, cabin);

  const panel = tailPanelMap(h)(OVERLAY_LIFT);
  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.25, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: headOverlay(h),
    tailOverlay: mergeAll(SIDES.flatMap((s) => tailRedRows().map(([y0, y1]) => patch(rounded(y0, y1, s * (REVERSE_X1 + 0.004), s * (AMBER_X0 - 0.004), 0.006), panel, 3, 8)))),
    reverseOverlay: mergeAll(SIDES.map((s) => patch(tailLampOutline(s, LAMP_X0 + 0.010, REVERSE_X1 - 0.004), panel, 3, 4))),
    blinkerL: blinkerGeometry(h, 1),
    blinkerR: blinkerGeometry(h, -1),
    popups: { closed: closed.build(), open: open.build() },
  };
}

export const ESPRIT_RIG = loftRigBuilder({
  name: 'esprit',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: ESPRIT_MATERIALS,
  assets: buildAssets,
});

export const buildStylizedEspritRig = ESPRIT_RIG.build;
export const disposeStylizedEspritAssets = ESPRIT_RIG.dispose;

export function espritArchLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return hullFor(spec, slots, ESPRIT_HULL).arches;
}
