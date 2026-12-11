import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import {
  AssetCache,
  PartBin,
  addLampOverlays,
  addWheelSet,
  assetKey,
  makeMesh,
  weatherGeometry,
} from './stylized/kit';
import { StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { Dims, dimsFor } from './stylized/ronin-mk4/dims';
import {
  disposeRoninMaterials,
  getBodyMaterial,
  getSharedMaterials,
  getWheelGeometry,
} from './stylized/ronin-mk4/materials';
import { WHEEL_TUCK } from './stylized/ronin-mk4/constants';
import { addArches, addBody, addCabin, addSkirt } from './stylized/ronin-mk4/shell';
import {
  addFrontEnd,
  addRearEnd,
  addSideDetails,
  addWing,
  buildLampOverlays,
  frontFaceAt,
} from './stylized/ronin-mk4/details';

export type { StylizedWheelSlot } from './stylized/types';

export const STYLIZED_RONIN_TYPES: readonly VehicleType[] = ['ronin'];

export interface StylizedRoninMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  blinker: THREE.Material;
}

interface StylizedRoninAssets {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  headOverlay: THREE.BufferGeometry;
  tailOverlay: THREE.BufferGeometry;
  reverseOverlay: THREE.BufferGeometry;
}

export interface StylizedRoninRig {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  headLamp: THREE.Mesh;
  tailLamp: THREE.Mesh;
  reverseLamp: THREE.Mesh;
  blinkerL: THREE.Group;
  blinkerR: THREE.Group;
}

const assetCache = new AssetCache<StylizedRoninAssets>();

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): StylizedRoninAssets {
  const d: Dims = dimsFor(spec, slots);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  addBody(body, trim, d, slots);
  addArches(body, trim, d, slots);
  addSkirt(body, trim, d, slots);
  addCabin(body, glass, trim, d);
  addFrontEnd(body, trim, d);
  addRearEnd(body, trim, d);
  addWing(trim, d);
  addSideDetails(trim, d, slots);

  const overlays = buildLampOverlays(d);
  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.3, dirtStrength: 0.25, underside: 0.2 }),
    glass: glass.build(),
    headOverlay: overlays.head,
    tailOverlay: overlays.tail,
    reverseOverlay: overlays.reverse,
  };
}

function getAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): StylizedRoninAssets {
  return assetCache.get(assetKey(spec, slots), () => buildAssets(spec, slots));
}

function makeBlinkerGroup(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeMesh(geo, mat, false, false));
  group.visible = false;
  return group;
}

export function buildStylizedRoninRig(
  spec: StylizedRigSpec,
  wheelSlots: readonly StylizedWheelSlot[],
  mats: StylizedRoninMaterials,
  bodyColor = 0xf07a10,
): StylizedRoninRig {
  const assets = getAssets(spec, wheelSlots);
  const shared = getSharedMaterials();
  const bodyMat = getBodyMaterial(bodyColor);
  const wheelGeo = getWheelGeometry();
  const d = dimsFor(spec, wheelSlots);
  const frontZ = frontFaceAt(d)(0.5);

  const root = new THREE.Group();
  root.name = 'stylized_ronin_mk4_rig';
  const bodyMesh = makeMesh(assets.body, bodyMat, true, true);
  root.add(bodyMesh, makeMesh(assets.trim, shared.trim, true, false), makeMesh(assets.glass, shared.glass, false, false));

  const { wheels, frontWheelPivots } = addWheelSet(root, wheelSlots, wheelGeo, shared.wheel, WHEEL_TUCK);

  const { headLamp, tailLamp, reverseLamp } = addLampOverlays(
    root,
    { head: assets.headOverlay, tail: assets.tailOverlay, reverse: assets.reverseOverlay },
    { head: mats.head, tail: mats.tail, reverse: shared.reverse },
  );

  const blinkerGeo = new THREE.BoxGeometry(0.05, 0.055, 0.022);
  const blinkerL = makeBlinkerGroup(blinkerGeo.clone().translate(0.9, 0.5, frontZ - 0.002), mats.blinker);
  const blinkerR = makeBlinkerGroup(blinkerGeo.clone().translate(-0.9, 0.5, frontZ - 0.002), mats.blinker);
  root.add(blinkerL, blinkerR);

  return { root, bodyMesh, wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp, blinkerL, blinkerR };
}

export function disposeStylizedRoninAssets(): void {
  for (const assets of assetCache.values()) {
    assets.body.dispose();
    assets.trim.dispose();
    assets.glass.dispose();
    assets.headOverlay.dispose();
    assets.tailOverlay.dispose();
    assets.reverseOverlay.dispose();
  }
  assetCache.clear();
  disposeRoninMaterials();
}

export { WHEEL_TUCK };
