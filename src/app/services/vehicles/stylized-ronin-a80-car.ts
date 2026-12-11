import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CONFIG } from '../../models/constants';
import { PartBin, weatherGeometry } from './stylized/kit';
import { SIDES, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { PassengerAssets, passengerRigBuilder } from './stylized/passenger/rig';
import { passengerMaterials } from './stylized/passenger/materials';
import { drawRoninWheel } from './stylized/ronin-demo/wheel';
import { addShell } from './stylized/ronin-a80/shell';
import { addArchLiners } from './stylized/ronin-a80/arches';
import { addGlazing } from './stylized/ronin-a80/glazing';
import { addWing } from './stylized/ronin-a80/wing';
import { End, endZ } from './stylized/ronin-a80/surface';
import { WHEEL_TUCK } from './stylized/ronin-a80/constants';

const DEFAULT_COLOR = 0xf07a10;
const STEER_MAX = CONFIG.VEHICLES.ronin.steerMax;

// shortcut: lamp overlays are flat discs on the end surface until the ends pass adds lamps in openings.
function discs(end: End, points: readonly [number, number, number][]): THREE.BufferGeometry {
  const parts = points.flatMap(([x, y, r]) =>
    SIDES.map((s) => new THREE.CircleGeometry(r, 16).rotateY(end > 0 ? 0 : Math.PI).translate(s * x, y, endZ(end, x, y) + end * 0.004)),
  );
  return mergeGeometries(parts, false)!;
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): PassengerAssets {
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();
  addShell(body, slots, STEER_MAX);
  addArchLiners(trim, slots, STEER_MAX);
  addGlazing(body, glass);
  addWing(body);
  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.24, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: discs(1, [[0.6, 0.6, 0.06]]),
    tailOverlay: discs(-1, [[0.62, 0.78, 0.045], [0.5, 0.78, 0.045]]),
    reverseOverlay: discs(-1, [[0.38, 0.78, 0.03]]),
    blinkerL: discs(1, [[0.75, 0.48, 0.03]]),
    blinkerR: discs(1, [[0.75, 0.48, 0.03]]),
  };
}

export const RONIN_A80_TUCK = WHEEL_TUCK;

export const RONIN_A80_RIG = passengerRigBuilder({
  name: 'ronin-a80',
  defaultColor: DEFAULT_COLOR,
  tuck: WHEEL_TUCK,
  materials: passengerMaterials('ronin-a80', drawRoninWheel),
  assets: buildAssets,
});
