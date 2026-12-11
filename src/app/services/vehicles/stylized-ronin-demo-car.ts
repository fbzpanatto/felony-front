import { VehicleType } from '../../models/types';
import { PartBin, weatherGeometry } from './stylized/kit';
import { StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { PassengerAssets, PassengerRig, passengerRigBuilder } from './stylized/passenger/rig';
import { passengerMaterials } from './stylized/passenger/materials';
import { RoninArch, WHEEL_TUCK, addShell, archesFor, sculpt } from './stylized/ronin-demo/shell';
import { addTrim, blinkerGeometry, headOverlay, reverseOverlay, tailOverlay } from './stylized/ronin-demo/trim';
import { drawRoninWheel } from './stylized/ronin-demo/wheel';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedRoninDemoRig = PassengerRig;

export const STYLIZED_RONIN_DEMO_TYPES: readonly VehicleType[] = ['ronin'];

const DEFAULT_COLOR = 0xf07a10;

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): PassengerAssets {
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();
  for (const bin of [body, trim, glass]) bin.addCarve(sculpt);

  addShell(body, trim, slots);
  addTrim(body, trim, glass);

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

export const RONIN_DEMO_RIG = passengerRigBuilder({
  name: 'ronin-demo',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: passengerMaterials('ronin-demo', drawRoninWheel),
  assets: buildAssets,
});

export const buildStylizedRoninDemoRig = RONIN_DEMO_RIG.build;
export const disposeStylizedRoninDemoAssets = RONIN_DEMO_RIG.dispose;

export function roninArchLayout(slots: readonly StylizedWheelSlot[]): RoninArch[] {
  return archesFor(slots);
}
