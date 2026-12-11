import { VehicleType } from '../../models/types';
import { PartBin, weatherGeometry } from './stylized/kit';
import { StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { PassengerAssets, PassengerRig, passengerRigBuilder } from './stylized/passenger/rig';
import { passengerMaterials } from './stylized/passenger/materials';
import { ApexArch, WHEEL_TUCK, addShell, archesFor, sculpt } from './stylized/apexlite/shell';
import { addTrim, blinkerGeometry, headOverlay, reverseOverlay, tailOverlay } from './stylized/apexlite/trim';
import { drawApexWheel } from './stylized/apexlite/wheel';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedApexRig = PassengerRig;

export const STYLIZED_APEX_TYPES: readonly VehicleType[] = ['apex'];

const DEFAULT_COLOR = 0xd32f2f;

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

const rig = passengerRigBuilder({
  name: 'apex',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: passengerMaterials('apex', drawApexWheel),
  assets: buildAssets,
});

export interface ApexRigBuilder {
  build: typeof rig.build;
  setPopups(open: boolean): void;
  dispose(): void;
}

export const APEX_RIG: ApexRigBuilder = { build: rig.build, dispose: rig.dispose, setPopups: () => undefined };

export const buildStylizedApexRig = APEX_RIG.build;
export const disposeStylizedApexAssets = APEX_RIG.dispose;

export function apexArchLayout(_spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): ApexArch[] {
  return archesFor(slots);
}
