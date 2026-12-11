import { VehicleType } from '../../models/types';
import { PartBin, weatherGeometry } from './stylized/kit';
import { StylizedLampMaterials, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { PassengerAssets, PassengerRig, PassengerRigBuilder, passengerRigBuilder } from './stylized/passenger/rig';
import { passengerMaterials } from './stylized/passenger/materials';
import { WHEEL_TUCK, dimsFor } from './stylized/taxi/dims';
import { addBody, archesFor, crownCarve } from './stylized/taxi/body';
import { TAXI_YELLOW, addCabin, tumblehomeCarve } from './stylized/taxi/cabin';
import { addNose, addTail, blinkerGeometry, headOverlay, reverseOverlay, tailOverlay } from './stylized/taxi/ends';
import { drawTaxiWheel } from './stylized/taxi/wheel';
import { WheelArch } from './stylized/arches';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedTaxiRig = PassengerRig;

export const STYLIZED_TAXI_TYPES: readonly VehicleType[] = ['taxi'];

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): PassengerAssets {
  const d = dimsFor(spec);
  const arches = archesFor(d, slots);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  for (const bin of [body, trim, glass]) bin.addCarve(tumblehomeCarve());
  const crown = crownCarve(d);
  body.addCarve(crown);

  addBody(body, trim, d, arches);
  addCabin(body, trim, glass, d, crown, arches);
  addNose(trim, d);
  addTail(trim, d);

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.24, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: headOverlay(d),
    tailOverlay: tailOverlay(d),
    reverseOverlay: reverseOverlay(d),
    blinkerL: blinkerGeometry(d, 1),
    blinkerR: blinkerGeometry(d, -1),
  };
}

const BASE_RIG = passengerRigBuilder({
  name: 'taxi',
  defaultColor: TAXI_YELLOW,
  tuck: WHEEL_TUCK,
  materials: passengerMaterials('taxi', drawTaxiWheel, true),
  assets: buildAssets,
});

/** The livery is fixed: the menu and cardex colours never reach a taxi. */
export const TAXI_RIG: PassengerRigBuilder = {
  build: (spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[], mats: StylizedLampMaterials): PassengerRig =>
    BASE_RIG.build(spec, slots, mats, TAXI_YELLOW),
  dispose: BASE_RIG.dispose,
};

export const buildStylizedTaxiRig = TAXI_RIG.build;
export const disposeStylizedTaxiAssets = TAXI_RIG.dispose;

export function taxiArchLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return archesFor(dimsFor(spec), slots);
}
