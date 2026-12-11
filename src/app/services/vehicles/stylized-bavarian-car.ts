import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { PartBin, mergeAll, weatherGeometry } from './stylized/kit';
import { SIDES, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { LoftAssets, LoftRig, loftRigBuilder } from './stylized/loft/rig';
import { BAVARIAN_MATERIALS } from './stylized/bavarian/materials';
import { Dims, dimsFor } from './stylized/bavarian/dims';
import { WHEEL_TUCK } from './stylized/bavarian/constants';
import { layeringFor } from './stylized/bavarian/layout';
import { addBody, addHoodDome, addHoodRails, addUnderbody } from './stylized/bavarian/body';
import { addArches, bavarianArchLayout } from './stylized/bavarian/arches';
import { addCabin } from './stylized/bavarian/greenhouse';
import { addFrontEnd, headlampCentres } from './stylized/bavarian/front';
import { addRearEnd, reverseOverlayOutline, tailRedOutline } from './stylized/bavarian/rear';
import { addSideDetails, addShoulderLine } from './stylized/bavarian/sides';
import { flatShape } from './stylized/bavarian/draw';

export type { StylizedWheelSlot } from './stylized/types';
export type StylizedBavarianRig = LoftRig;
export type { BavarianArchLayout } from './stylized/bavarian/arches';
export type { Dims as BavarianDims } from './stylized/bavarian/dims';

export const STYLIZED_BAVARIAN_TYPES: readonly VehicleType[] = ['bavarian'];

const DEFAULT_COLOR = 0xf2f4f7;

function buildBlinkerGeometry(d: Dims, side: number): THREE.BufferGeometry {
  const layer = layeringFor(d);
  return new THREE.PlaneGeometry(0.116, 0.032)
    .rotateY((side * Math.PI) / 2)
    .translate(side * (layer.panelX + 0.021), 0.622, d.half - 0.446);
}

function headOverlayGeometry(d: Dims): THREE.BufferGeometry {
  return mergeAll(
    SIDES.flatMap((side) =>
      headlampCentres().map((lamp) =>
        new THREE.CircleGeometry(lamp.r * 0.62, 24).translate(side * lamp.x, lamp.y, d.frontFace + 0.028),
      ),
    ),
  );
}

function tailOverlayGeometry(d: Dims): THREE.BufferGeometry {
  return mergeAll(SIDES.map((side) => flatShape(tailRedOutline(side), d.tailFace - 0.016, -1)));
}

function reverseOverlayGeometry(d: Dims): THREE.BufferGeometry {
  return mergeAll(SIDES.map((side) => flatShape(reverseOverlayOutline(side), d.tailFace - 0.017, -1)));
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): LoftAssets {
  const d = dimsFor(spec);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  addBody(body, d, slots);
  addHoodRails(body, d);
  addHoodDome(body, d);
  addUnderbody(trim, d);
  addArches(body, trim, d, slots);
  addCabin(body, trim, glass, d);
  addShoulderLine(body, d);
  addSideDetails(trim, d, slots);
  addFrontEnd(body, trim, d);
  addRearEnd(body, trim, d);

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt, dirtBelow: 0.50, dirtStrength: 0.30, underside: 0.45 }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.28, dirtStrength: 0.22, underside: 0.18 }),
    glass: glass.build(),
    headOverlay: headOverlayGeometry(d),
    tailOverlay: tailOverlayGeometry(d),
    reverseOverlay: reverseOverlayGeometry(d),
    blinkerL: buildBlinkerGeometry(d, 1),
    blinkerR: buildBlinkerGeometry(d, -1),
  };
}

export const BAVARIAN_RIG = loftRigBuilder({
  name: 'bavarian',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: BAVARIAN_MATERIALS,
  assets: buildAssets,
});

export const buildStylizedBavarianRig = BAVARIAN_RIG.build;
export const disposeStylizedBavarianAssets = BAVARIAN_RIG.dispose;

export { bavarianArchLayout };
