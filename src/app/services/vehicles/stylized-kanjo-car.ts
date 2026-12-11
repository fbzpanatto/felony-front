import { VehicleType } from '../../models/types';
import { PartBin, mergeAll, weatherGeometry } from './stylized/kit';
import { StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { PassengerAssets, PassengerRig, passengerRigBuilder } from './stylized/passenger/rig';
import { passengerMaterials } from './stylized/passenger/materials';
import { WHEEL_TUCK, dimsFor } from './stylized/kanjo/dims';
import { addBody, archesFor, crownCarve, flankCarve, sliceKanjo } from './stylized/kanjo/body';
import { addCabin, tumblehomeCarve } from './stylized/kanjo/cabin';
import { addNose, addTail, addAero, blinkerGeometry, headOverlay, reverseOverlay, tailOverlay } from './stylized/kanjo/ends';
import { drawKanjoWheel } from './stylized/kanjo/wheel';
import { WheelArch } from './stylized/arches';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedKanjoRig = PassengerRig;

export const STYLIZED_KANJO_TYPES: readonly VehicleType[] = ['kanjo'];

const DEFAULT_COLOR = 0xf5f5f5;

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): PassengerAssets {
  const d = dimsFor(spec);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();
  const fascia = new PartBin();

  const arches = archesFor(d, slots);
  const flank = flankCarve(d, arches);
  const crown = crownCarve(d);
  for (const bin of [body, trim, fascia]) bin.addCarve(sliceKanjo(d, arches));
  for (const bin of [body, trim, glass, fascia]) bin.addCarve(tumblehomeCarve());
  body.addCarve(crown);
  fascia.addCarve(crown);
  for (const bin of [body, trim, glass, fascia]) bin.addCarve(flank);

  addBody(body, trim, d, arches);
  addCabin(body, trim, glass, d, crown);
  addNose(fascia, d);
  addTail(fascia, d);
  addAero(body, trim, d);

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(mergeAll([trim.build(),fascia.build()]), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.24, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: flank(crown(headOverlay(d))),
    tailOverlay: flank(crown(tailOverlay(d))),
    reverseOverlay: flank(crown(reverseOverlay(d))),
    blinkerL: flank(crown(blinkerGeometry(d, 1))),
    blinkerR: flank(crown(blinkerGeometry(d, -1))),
  };
}

export const KANJO_RIG = passengerRigBuilder({
  name: 'kanjo',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: passengerMaterials('kanjo', drawKanjoWheel),
  assets: buildAssets,
});

export const buildStylizedKanjoRig = KANJO_RIG.build;
export const disposeStylizedKanjoAssets = KANJO_RIG.dispose;

export function kanjoArchLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return archesFor(dimsFor(spec), slots);
}
