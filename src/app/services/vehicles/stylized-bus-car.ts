import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { BUS_LIVERY_COLORS } from '../../models/vehicle-liveries';
import {
  AssetCache,
  PartBin,
  addLampOverlays,
  addWheelSet,
  assetKey,
  makeMesh,
  mergeAll,
  weatherGeometry,
} from './stylized/kit';
import { SIDES, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { Dims, dimsFor } from './stylized/bus/dims';
import {
  C,
  disposeBusMaterials,
  getBodyMaterial,
  getSharedMaterials,
  getWheelGeometry,
} from './stylized/bus/materials';
import { WHEEL_TUCK } from './stylized/bus/constants';
import { addRoofSkin, addShell, addSkirt } from './stylized/bus/shell';
import { addArches } from './stylized/bus/arches';
import { addDoor, addSideWindows, doorSpans } from './stylized/bus/windows';
import {
  addFrontEnd,
  frontLampLens,
  rearLampLens,
  addRearEnd,
  addRoofAndMirrors,
  sideRepeater,
} from './stylized/bus/ends';

export type { StylizedWheelSlot } from './stylized/types';

export const STYLIZED_BUS_TYPES: readonly VehicleType[] = ['bus'];

export interface StylizedBusMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  blinker: THREE.Material;
}

export interface StylizedBusRig {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  headLamp: THREE.Mesh;
  tailLamp: THREE.Mesh;
  reverseLamp: THREE.Object3D;
  blinkerL: THREE.Group;
  blinkerR: THREE.Group;
}

interface StylizedAssets {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  headOverlay: THREE.BufferGeometry;
  tailOverlay: THREE.BufferGeometry;
  reverseOverlay: THREE.BufferGeometry;
  blinkerL: THREE.BufferGeometry;
  blinkerR: THREE.BufferGeometry;
}

const assetCache = new AssetCache<StylizedAssets>();

function buildBlinkerGeometry(d: Dims, side: number, repeaters: readonly number[]): THREE.BufferGeometry {
  return mergeAll([
    frontLampLens(d, side, 'turn', true),
    rearLampLens(d, side, 'turn', true),
    ...repeaters.map(z => sideRepeater(d, side, z, true)),
  ]);
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): StylizedAssets {
  const d = dimsFor(spec);
  const doors = doorSpans(d, slots);
  const body = new PartBin();
  const trim = new PartBin();
  const backing = new PartBin();
  const glass = new PartBin();

  addShell(body, d, slots);
  addRoofSkin(body, d);
  addArches(trim, d, slots);
  addSkirt(trim, d, slots);
  addSideWindows(trim, backing, glass, d, doors);
  for (const [z0, z1] of doors) addDoor(trim, backing, glass, d, z0, z1);
  const repeaters = slots.filter(slot => slot.x > 0).map(slot => slot.z + (slot.front ? -1.23 : 1.18));
  for (const side of SIDES) {
    for (const z of repeaters) trim.add(sideRepeater(d, side, z), C.amber);
  }
  addFrontEnd(trim, backing, glass, d);
  addRearEnd(body, trim, backing, glass, d);
  addRoofAndMirrors(trim, d);

  const headOverlay = mergeAll(SIDES.map((side) => frontLampLens(d, side, 'head', true)));
  const tailOverlay = mergeAll(SIDES.map((side) => rearLampLens(d, side, 'tail', true)));
  const reverseOverlay = mergeAll(SIDES.map((side) => rearLampLens(d, side, 'reverse', true)));

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt, streakStrength: 0 }),
    trim: mergeAll([weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.25, underside: 0.2 }), backing.build()]),
    glass: glass.build(),
    headOverlay,
    tailOverlay,
    reverseOverlay,
    blinkerL: buildBlinkerGeometry(d, 1, repeaters),
    blinkerR: buildBlinkerGeometry(d, -1, repeaters),
  };
}

function getAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): StylizedAssets {
  return assetCache.get(assetKey(spec, slots), () => buildAssets(spec, slots));
}

function makeBlinkerGroup(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeMesh(geo, mat, false, false));
  group.visible = false;
  return group;
}

export function buildStylizedBusRig(
  spec: StylizedRigSpec,
  wheelSlots: readonly StylizedWheelSlot[],
  mats: StylizedBusMaterials,
  bodyColor: number = BUS_LIVERY_COLORS[0],
): StylizedBusRig {
  const assets = getAssets(spec, wheelSlots);
  const shared = getSharedMaterials();
  const bodyMat = getBodyMaterial(bodyColor);
  const wheelGeo = getWheelGeometry();

  const root = new THREE.Group();
  root.name = 'stylized_bus_rig';
  const bodyMesh = makeMesh(assets.body, bodyMat, true, true);
  root.add(
    bodyMesh,
    makeMesh(assets.trim, shared.trim, true, false),
    makeMesh(assets.glass, shared.glass, false, true),
  );

  const { wheels, frontWheelPivots } = addWheelSet(root, wheelSlots, wheelGeo, shared.wheel, WHEEL_TUCK);

  const { headLamp, tailLamp, reverseLamp } = addLampOverlays(
    root,
    { head: assets.headOverlay, tail: assets.tailOverlay, reverse: assets.reverseOverlay },
    { head: mats.head, tail: mats.tail, reverse: shared.reverse },
  );

  const blinkerL = makeBlinkerGroup(assets.blinkerL, mats.blinker);
  const blinkerR = makeBlinkerGroup(assets.blinkerR, mats.blinker);
  root.add(blinkerL, blinkerR);

  return { root, bodyMesh, wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp, blinkerL, blinkerR };
}

export function disposeStylizedBusAssets(): void {
  for (const assets of assetCache.values()) {
    assets.body.dispose();
    assets.trim.dispose();
    assets.glass.dispose();
    assets.headOverlay.dispose();
    assets.tailOverlay.dispose();
    assets.reverseOverlay.dispose();
    assets.blinkerL.dispose();
    assets.blinkerR.dispose();
  }
  assetCache.clear();
  disposeBusMaterials();
}

export { BUS_COVER_GAP, BUS_LIVERY_OFFSET } from './stylized/bus/constants';
export { busLayering } from './stylized/bus/layout';
export {
  busArchLayout,
  busWheelClearance,
  busWheelHalfWidth,
  busWheelTuck,
} from './stylized/bus/arches';
export { busLiveryOutline, busLiverySegments } from './stylized/bus/livery';
export type { BusLayering } from './stylized/bus/layout';
export type { BusArchLayout } from './stylized/bus/arches';
export type { BusLiveryLayout, BusLiverySegment } from './stylized/bus/livery';
