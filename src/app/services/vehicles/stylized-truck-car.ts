import * as THREE from 'three';
import { mountTruckCab, truckCabLoaded } from './stylized/truck/glb';
import { VehicleType } from '../../models/types';
import { TRUCK_LIVERY_COLORS } from '../../models/vehicle-liveries';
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
import { Dims, dimsFor } from './stylized/truck/dims';
import {
  disposeTruckMaterials,
  getBodyMaterial,
  getSharedMaterials,
} from './stylized/truck/materials';
import { getWheelGeometry } from './stylized/heavy-wheel';
import {
  WHEEL_TUCK,
} from './stylized/truck/constants';
import {
  addCabFront,
  addCabMirrors,
  addCabShadow,
  addCabShell,
  addCabSideRepeater,
  addCabSideVent,
  addCabSteps,
  addCabWindows,
  addRoofDeflector,
  repeaterAnchor,
} from './stylized/truck/cab';
import { addArches } from './stylized/truck/arches';
import { frontBlinkerOverlay, headLampOverlay } from './stylized/truck/front-lamps';
import { addChassis, addRearFenders, addRunningGear, addSideGuards } from './stylized/truck/chassis';
import {
  addBoxBody,
  addBoxFrontMarkers,
  addBoxRoofBows,
  addBoxSideTrim,
  addRearDoors,
  addRearLights,
  TAIL_AMBER,
  TAIL_RED,
  TAIL_REVERSE,
  tailLensQuads,
} from './stylized/truck/box';

export type { StylizedWheelSlot } from './stylized/types';

export const STYLIZED_TRUCK_TYPES: readonly VehicleType[] = ['truck'];

export interface StylizedTruckMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  blinker: THREE.Material;
}

export interface StylizedTruckRig {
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

const REPEATER_PROUD = 0.006;
const REPEATER_W = 0.16;
const REPEATER_H = 0.09;

const assetCache = new AssetCache<StylizedAssets>();

function buildBlinkerGeometry(d: Dims, side: number): THREE.BufferGeometry {
  const at = repeaterAnchor(d);
  const flatSide = new THREE.PlaneGeometry(REPEATER_W, REPEATER_H).toNonIndexed()
    .rotateY(side * Math.PI / 2)
    .translate(side * (at.x + REPEATER_PROUD), at.y, at.z);
  return mergeAll([
    frontBlinkerOverlay(d, side),
    ...tailLensQuads(d, TAIL_AMBER, side),
    flatSide,
  ]);
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[], cargoOnly: boolean): StylizedAssets {
  const d = dimsFor(spec);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  if (!cargoOnly) {
    addCabShell(body, d, slots);
    addRoofDeflector(body, trim, d);
    addArches(body, trim, d, slots);
    addCabWindows(trim, glass, d, slots);
    addCabMirrors(trim, d);
    addCabFront(body, trim, glass, d);
    addCabSteps(trim, d, slots);
    addCabSideRepeater(trim, d);
    addCabSideVent(trim, d);
    addCabShadow(trim, d);
  }
  addBoxBody(body, d);
  addRearFenders(body, trim, slots);
  addChassis(trim, d, slots);
  addRunningGear(trim, d, slots);
  addSideGuards(trim, d, slots);
  addBoxSideTrim(trim, d);
  addBoxRoofBows(body, trim, d);
  addRearDoors(trim, d);
  addRearLights(trim, d);
  addBoxFrontMarkers(trim, d);

  const headOverlay = cargoOnly ? new THREE.BufferGeometry() : headLampOverlay(d);
  const tailOverlay = mergeAll(SIDES.flatMap((s) => tailLensQuads(d, TAIL_RED, s)));
  const reverseOverlay = mergeAll(SIDES.flatMap((s) => tailLensQuads(d, TAIL_REVERSE, s)));

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtStrength: 0.25, underside: 0.2 }),
    glass: cargoOnly ? new THREE.BufferGeometry() : glass.build(),
    headOverlay,
    tailOverlay,
    reverseOverlay,
    blinkerL: cargoOnly ? mergeAll(tailLensQuads(d, TAIL_AMBER, 1)) : buildBlinkerGeometry(d, 1),
    blinkerR: cargoOnly ? mergeAll(tailLensQuads(d, TAIL_AMBER, -1)) : buildBlinkerGeometry(d, -1),
  };
}

function getAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[], cargoOnly: boolean): StylizedAssets {
  return assetCache.get(assetKey(spec, slots) + cargoOnly, () => buildAssets(spec, slots, cargoOnly));
}

function makeBlinkerGroup(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeMesh(geo, mat, false, false));
  group.visible = false;
  return group;
}

export function buildProceduralTruckRig(
  spec: StylizedRigSpec,
  wheelSlots: readonly StylizedWheelSlot[],
  mats: StylizedTruckMaterials,
  bodyColor: number = TRUCK_LIVERY_COLORS[0],
  cargoOnly = false,
): StylizedTruckRig & { trim: THREE.Mesh; glass: THREE.Mesh } {
  const assets = getAssets(spec, wheelSlots, cargoOnly);
  const shared = getSharedMaterials();
  const bodyMat = getBodyMaterial(bodyColor);
  const wheelGeo = getWheelGeometry('truckNear');

  const root = new THREE.Group();
  root.name = 'stylized_truck_rig';
  const bodyMesh = makeMesh(assets.body, bodyMat, true, true);
  const trim = makeMesh(assets.trim, shared.trim, true, false);
  const glass = makeMesh(assets.glass, shared.glass, false, false);
  bodyMesh.name = 'cargo_shell';
  trim.name = 'cargo_trim';
  root.add(bodyMesh, trim, glass);

  const { wheels, frontWheelPivots } = addWheelSet(root, wheelSlots, wheelGeo, shared.wheel, WHEEL_TUCK);

  const { headLamp, tailLamp, reverseLamp } = addLampOverlays(
    root,
    { head: assets.headOverlay, tail: assets.tailOverlay, reverse: assets.reverseOverlay },
    { head: mats.head, tail: mats.tail, reverse: shared.reverse },
  );

  const blinkerL = makeBlinkerGroup(assets.blinkerL, mats.blinker);
  const blinkerR = makeBlinkerGroup(assets.blinkerR, mats.blinker);
  root.add(blinkerL, blinkerR);

  return { root, bodyMesh, trim, glass, wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp, blinkerL, blinkerR };
}

export function buildStylizedTruckRig(
  spec: StylizedRigSpec,
  wheelSlots: readonly StylizedWheelSlot[],
  mats: StylizedTruckMaterials,
  bodyColor: number = TRUCK_LIVERY_COLORS[0],
): StylizedTruckRig {
  const rig = buildProceduralTruckRig(spec, wheelSlots, mats, bodyColor, truckCabLoaded());
  mountTruckCab(rig.root, rig, wheelSlots.find(slot => slot.front)!.z, false, bodyColor, () => {
    const cargo = getAssets(spec, wheelSlots, true);
    rig.bodyMesh.geometry = cargo.body;
    rig.trim.geometry = cargo.trim;
    rig.glass.removeFromParent();
    rig.headLamp.geometry = cargo.headOverlay;
    (rig.blinkerL.children[0] as THREE.Mesh).geometry = cargo.blinkerL;
    (rig.blinkerR.children[0] as THREE.Mesh).geometry = cargo.blinkerR;
  });
  return rig;
}

export function disposeStylizedTruckAssets(): void {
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
  disposeTruckMaterials();
}

export { TRUCK_COVER_GAP, TRUCK_LIVERY_ASPECT, TRUCK_LIVERY_OFFSET } from './stylized/truck/constants';
export { truckBoxFloor, truckBoxFront, truckCabRear, truckCabRoof, truckUnderbodyBottom } from './stylized/truck/dims';
export {
  truckArchLayout,
  truckWheelClearance,
  truckWheelHalfWidth,
  truckWheelTuck,
} from './stylized/truck/arches';
export {
  truckLayering,
  truckLiveryOutline,
  truckLiverySegments,
} from './stylized/truck/livery';
export type { TruckArchLayout } from './stylized/truck/arches';
export type { TruckLayering, TruckLiveryLayout, TruckLiverySegment } from './stylized/truck/livery';
