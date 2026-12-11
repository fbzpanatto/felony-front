import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { VehicleType } from '../../models/types';
import { VAN_ORANGE } from '../../models/vehicle-liveries';
import {
  AssetCache,
  PartBin,
  addLampOverlays,
  addWheelSet,
  assetKey,
  makeMesh,
  mergeAll,
  quad,
  weatherGeometry,
} from './stylized/kit';
import { SIDES, StylizedRigSpec, StylizedWheelSlot } from './stylized/types';
import { Dims, dimsFor, flankPanelFor, layeringFor, WHEEL_TUCK } from './stylized/van/constants';
import { disposeVanMaterials, getBodyMaterial, getSharedMaterials } from './stylized/van/materials';
import { getWheelGeometry } from './stylized/bus/materials';
import { addRoofRibs, addShell, addSkirt } from './stylized/van/shell';
import { addArches } from './stylized/van/arches';
import { addBumper, rearBumperTop } from './stylized/van/bumper';
import { frontBlinkerOverlay, headLampOverlay } from './stylized/van/front-lamps';
import { addSideDetails } from './stylized/van/sides';
import { addCabWindows } from './stylized/van/glazing';
import {
  addFrontEnd,
  addMirrors,
  addRearEnd,
  addRoofKit,
  rearLayout,
} from './stylized/van/ends';

export type { StylizedWheelSlot } from './stylized/types';
export type { VanArchLayout } from './stylized/van/arches';

export const STYLIZED_VAN_TYPES: readonly VehicleType[] = ['van'];

export interface StylizedVanMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  blinker: THREE.Material;
}

export interface StylizedVanRig {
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

interface VanAssets {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  headOverlay: THREE.BufferGeometry;
  tailOverlay: THREE.BufferGeometry;
  reverseOverlay: THREE.BufferGeometry;
  blinkerL: THREE.BufferGeometry;
  blinkerR: THREE.BufferGeometry;
}

const assetCache = new AssetCache<VanAssets>();

function buildOverlays(d: Dims): Pick<VanAssets, 'headOverlay' | 'tailOverlay' | 'reverseOverlay'> {
  const r = rearLayout(d);
  const tailH = r.lampY1 - r.lampY0;
  return {
    headOverlay: headLampOverlay(d),
    tailOverlay: mergeAll(SIDES.map((side) => quad(
      r.lampW - 0.04,
      tailH * 0.36,
      side * r.lampX,
      r.lampY1 - tailH * 0.20,
      r.lensZ - 0.004,
      -1,
    ))),
    reverseOverlay: mergeAll(SIDES.map((side) => quad(
      r.lampW - 0.04,
      tailH * 0.30,
      side * r.lampX,
      r.lampY0 + tailH * 0.17,
      r.lensZ - 0.004,
      -1,
    ))),
  };
}

function buildBlinkerGeometry(d: Dims, side: number): THREE.BufferGeometry {
  const r = rearLayout(d);
  const tailH = r.lampY1 - r.lampY0;
  const repeaterZ = d.frontSurf - 0.42;
  const repeaterY = d.hgt * 0.355;
  const repeaterX = d.l1 + 0.019;
  return mergeAll([
    frontBlinkerOverlay(d, side),
    quad(r.lampW - 0.04, tailH * 0.22, side * r.lampX, r.lampY1 - tailH * 0.50, r.lensZ - 0.006, -1),
    new THREE.PlaneGeometry(0.20, 0.06).toNonIndexed().rotateY((side * Math.PI) / 2).translate(side * repeaterX, repeaterY, repeaterZ),
  ]);
}

function buildAssets(
  spec: StylizedRigSpec,
  slots: readonly StylizedWheelSlot[],
  steerMax: number,
): VanAssets {
  const d = dimsFor(spec);
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  addShell(body, d, slots, steerMax);
  addArches(body, trim, d, slots, steerMax);
  addRoofRibs(body, d);
  addSkirt(trim, d, slots, steerMax);
  addSideDetails(trim, d, slots, steerMax);
  addBumper(trim, d, slots, steerMax, 1, d.bumperTop);
  addBumper(trim, d, slots, steerMax, -1, rearBumperTop(d));
  addCabWindows(trim, glass, d);
  addFrontEnd(trim, glass, d);
  addRearEnd(trim, glass, d);
  addRoofKit(trim, d);
  addMirrors(trim, d);

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtBelow: 0.32, dirtStrength: 0.26, underside: 0.2 }),
    glass: glass.build(),
    ...buildOverlays(d),
    blinkerL: buildBlinkerGeometry(d, 1),
    blinkerR: buildBlinkerGeometry(d, -1),
  };
}

function getAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[], steerMax: number): VanAssets {
  const key = `${steerMax.toFixed(3)}|${assetKey(spec, slots)}`;
  return assetCache.get(key, () => buildAssets(spec, slots, steerMax));
}

function makeBlinkerGroup(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeMesh(geo, mat, false, false));
  group.visible = false;
  return group;
}

export function buildStylizedVanRig(
  spec: StylizedRigSpec,
  wheelSlots: readonly StylizedWheelSlot[],
  mats: StylizedVanMaterials,
  bodyColor: number = VAN_ORANGE,
): StylizedVanRig {
  const steerMax = CONFIG.VEHICLES.van.steerMax;
  const assets = getAssets(spec, wheelSlots, steerMax);
  const shared = getSharedMaterials();
  const bodyMat = getBodyMaterial(bodyColor);
  const wheelGeo = getWheelGeometry();

  const root = new THREE.Group();
  root.name = 'stylized_van_rig';
  const bodyMesh = makeMesh(assets.body, bodyMat, true, true);
  root.add(
    bodyMesh,
    makeMesh(assets.trim, shared.trim, true, false),
    makeMesh(assets.glass, shared.glass, false, false),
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

/** Retângulo da livery no flanco, usado pelos decalques de textura. */
export function vanFlankPanel(spec: StylizedRigSpec) {
  return flankPanelFor(dimsFor(spec));
}

export function vanLayering(spec: StylizedRigSpec) {
  return layeringFor(dimsFor(spec));
}

export function vanDims(spec: StylizedRigSpec): Dims {
  return dimsFor(spec);
}

export function vanCabWindow(spec: StylizedRigSpec) {
  const d = dimsFor(spec);
  return { belt: d.belt, winTop: d.winTop };
}

export function disposeStylizedVanAssets(): void {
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
  disposeVanMaterials();
}

export { VAN_COVER_GAP, VAN_LIVERY_OFFSET, flankPanelFor, dimsFor } from './stylized/van/constants';
