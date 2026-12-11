import { VehicleType } from '../../models/types';
import { PartBin, weatherGeometry } from './stylized/kit';
import { StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { PassengerAssets, PassengerRig, passengerRigBuilder } from './stylized/passenger/rig';
import { passengerMaterials } from './stylized/passenger/materials';
import { WheelArch, wheelArches } from './stylized/arches';
import { addClassicBody } from './stylized/classic/shell';
import { addClassicCabin, greenhouseTumblehome } from './stylized/classic/cabin';
import { dimsFor, WHEEL_TUCK, ARCH_STYLE } from './stylized/dmc/dims';
import { DMC_SHELL, crownCarve, flankCarve, sliceDmc } from './stylized/dmc/body';
import { DMC_GREENHOUSE } from './stylized/dmc/cabin';
import { addNose, addTail, blinkerGeometry, headOverlay, reverseOverlay, tailOverlay } from './stylized/dmc/ends';
import { drawDmcWheel } from './stylized/dmc/wheel';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedDmcRig = PassengerRig;
export const STYLIZED_DMC_TYPES: readonly VehicleType[] = ['dmc'];

const DEFAULT_COLOR = 0xc2c7cc;
const materials = passengerMaterials('dmc', drawDmcWheel);

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): PassengerAssets {
  const d = dimsFor(spec);
  const arches = wheelArches(slots, d.bottom, ARCH_STYLE);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  const tumblehome = greenhouseTumblehome(DMC_GREENHOUSE);
  const crown = crownCarve(d);
  const flank = flankCarve(d, arches);
  const slice = sliceDmc(d, arches);
  for (const bin of [body, trim, glass]) {
    bin.addCarve(tumblehome);
    bin.addCarve(flank);
    bin.addCarve(slice);
  }
  body.addCarve(crown);
  trim.addCarve(crown);

  addClassicBody(body, trim, d, arches, DMC_SHELL);
  addClassicCabin(body, trim, glass, d, DMC_GREENHOUSE, crown);
  addNose(trim, d);
  addTail(trim, d);

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.22, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: flank(crown(headOverlay(d))),
    tailOverlay: flank(crown(tailOverlay(d))),
    reverseOverlay: flank(crown(reverseOverlay(d))),
    blinkerL: flank(crown(blinkerGeometry(d, 1))),
    blinkerR: flank(crown(blinkerGeometry(d, -1))),
  };
}

export const DMC_RIG = passengerRigBuilder({
  name: 'dmc',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials,
  assets: buildAssets,
});

export const buildStylizedDmcRig = DMC_RIG.build;
export const disposeStylizedDmcAssets = DMC_RIG.dispose;

export function dmcArchLayout(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): WheelArch[] {
  return wheelArches(slots, dimsFor(spec).bottom, ARCH_STYLE);
}
