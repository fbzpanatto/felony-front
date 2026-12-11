import { VehicleType } from '../../models/types';
import { PartBin, weatherGeometry } from './stylized/kit';
import { StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { PassengerAssets, PassengerRig, passengerRigBuilder } from './stylized/passenger/rig';
import { passengerMaterials } from './stylized/passenger/materials';
import { WHEEL_TUCK, addSedan, blinkerGeometry, headOverlay, reverseOverlay, sculpt, sedanArches, tailOverlay } from './stylized/sedan/simple';
import { drawSedanWheel } from './stylized/sedan/wheel';
import { HatchArch } from './stylized/hatch/shell';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedSedanRig = PassengerRig;

export const STYLIZED_SEDAN_TYPES: readonly VehicleType[] = ['sedan'];

const DEFAULT_COLOR = 0x8b9096;

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): PassengerAssets {
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();
  for (const bin of [body, trim, glass]) bin.addCarve(sculpt);

  addSedan(body, trim, glass, slots);

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.24, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: headOverlay(),
    tailOverlay: tailOverlay(),
    reverseOverlay: reverseOverlay(),
    blinkerL: blinkerGeometry(1),
    blinkerR: blinkerGeometry(-1),
  };
}

export const SEDAN_RIG = passengerRigBuilder({
  name: 'sedan',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: passengerMaterials('sedan', drawSedanWheel),
  assets: buildAssets,
});

export const buildStylizedSedanRig = SEDAN_RIG.build;
export const disposeStylizedSedanAssets = SEDAN_RIG.dispose;

export function sedanArchLayout(_spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): HatchArch[] {
  return sedanArches(slots);
}
