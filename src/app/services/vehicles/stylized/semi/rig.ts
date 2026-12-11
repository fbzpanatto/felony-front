import * as THREE from 'three';
import { mountTruckCab, preloadTruckCab } from '../truck/glb';
import { CONFIG } from '../../../../models/constants';
import { VehicleType } from '../../../../models/types';
import { wheelSlotsFor } from '../../factory/wheels';
import { AssetCache, PartBin, addBox, addWheelSet, makeMesh, mergeAll, sideShape, weatherGeometry } from '../kit';
import { truckLiverySegmentsFor } from '../truck/livery';
import { cabStripeGeometry } from '../truck/cab-stripe';
import { SIDES, StylizedLampMaterials, StylizedRig, StylizedRigModule, StylizedWheelSlot } from '../types';
import { Dims, dimsFor } from '../truck/dims';
import { C, disposeTruckMaterials, getBodyMaterial, getSharedMaterials } from '../truck/materials';
import { getWheelGeometry } from '../bus/materials';
import { CHASSIS_DROP, CHASSIS_H, CHASSIS_MEMBER_H, CHASSIS_MEMBER_PITCH, CHASSIS_RAIL_W, CHASSIS_RAIL_X, WHEEL_TUCK } from '../truck/constants';
import {
  addCabFront, addCabMirrors, addCabShell, addCabSideRepeater, addCabSideVent, addCabSteps, addCabWindows, addRoofDeflector, repeaterAnchor,
} from '../truck/cab';
import { addArches } from '../truck/arches';
import { frontBlinkerOverlay, headLampOverlay } from '../truck/front-lamps';
import { addChassis, addRearFenders, addRunningGear } from '../truck/chassis';
import {
  addBoxBody, addBoxFrontMarkers, addBoxRoofBows, addBoxSideTrim, addRearDoors, addRearLights, TAIL_AMBER, TAIL_RED, TAIL_REVERSE, tailLensQuads,
} from '../truck/box';

const SEMI = CONFIG.VEHICLES.semi;
const TRUCK = CONFIG.VEHICLES.truck;
const WHEELBASE = 4.1;
const FIFTH_WHEEL_AHEAD = 0.30;
const KINGPIN_INSET = 1.8;
const TRAILER_AXLE_FROM_REAR = 1.5;
const TRAILER_AXLE_PITCH = 1.32;
const LANDING_LEG_BEHIND_KINGPIN = 1.6;
const TRAILER_PAINT = 0xeeeeee;
const TRAILER_ROUGHNESS = 0.32;
export const SEMI_TRAILER_LEN = 12.0;
export const SEMI_TYPES: readonly VehicleType[] = ['semi'];

interface Layout {
  tractor: Dims;
  trailer: Dims;
  tractorSlots: StylizedWheelSlot[];
  trailerSlots: StylizedWheelSlot[];
  fifthZ: number;
  kingpinZ: number;
  trailerAxleZ: number;
}

function layout(): Layout {
  const tractor = dimsFor(SEMI);
  const truckSlots = wheelSlotsFor('truck', TRUCK);
  const frontAxle = tractor.cabFront - (dimsFor(TRUCK).cabFront - truckSlots.find((s) => s.front)!.z);
  const rearAxle = frontAxle - WHEELBASE;
  const tractorSlots = truckSlots.map((s) => ({ ...s, z: s.front ? frontAxle : rearAxle }));

  const base = dimsFor({ len: SEMI_TRAILER_LEN, wid: SEMI.wid, hgt: SEMI.hgt });
  const trailer: Dims = { ...base, boxFloor: base.boxFloor + CHASSIS_DROP + CHASSIS_H, boxFront: base.half - 0.02, cabRear: base.half - 0.45 };
  const rearSlots = truckSlots.filter((s) => !s.front);
  const axle0 = -base.half + TRAILER_AXLE_FROM_REAR;
  const trailerSlots = [axle0, axle0 + TRAILER_AXLE_PITCH].flatMap((z) => rearSlots.map((s) => ({ ...s, z })));
  return {
    tractor, trailer, tractorSlots, trailerSlots,
    fifthZ: rearAxle + FIFTH_WHEEL_AHEAD,
    kingpinZ: base.half - KINGPIN_INSET,
    trailerAxleZ: axle0 + TRAILER_AXLE_PITCH / 2,
  };
}

const L = layout();
/** Quinta roda, no referencial do cavalo (centro do cavalo = origem). */
export const SEMI_FIFTH_Z = L.fifthZ;
/** Cabine do cavalo, no referencial do cavalo: centro e meio comprimento da caixa que colide com carretas. */
export const SEMI_CAB_BOX = { z: (L.tractor.half + L.tractor.cabRear) / 2, halfLen: (L.tractor.half - L.tractor.cabRear) / 2 };
/** Pino-rei e centro do tandem, no referencial da carreta (centro da carreta = origem). */
export const SEMI_KINGPIN_Z = L.kingpinZ;
export const SEMI_TRAILER_AXLE_Z = L.trailerAxleZ;
/** Tandem traseiro da carreta (da traseira até a frente do pneu dianteiro): limite traseiro do vão central. */
export const SEMI_TRAILER_BOGIE_BOX = (() => {
  const front = Math.max(...L.trailerSlots.map((s) => s.z + s.r)) + 0.2;
  return { z: (front - L.trailer.half) / 2, halfLen: (front + L.trailer.half) / 2 };
})();
/** Altura livre sob as longarinas no vão central. */
export const SEMI_TRAILER_CLEARANCE = L.trailer.boxFloor - (CHASSIS_DROP + CHASSIS_H);
const legZ = L.kingpinZ - LANDING_LEG_BEHIND_KINGPIN;
const legTop = L.trailer.boxFloor - 0.06;
const pinBottom = SEMI_TRAILER_CLEARANCE - 0.14;

type BoxVector = [number, number, number];
export interface TrailerPart { center: BoxVector; size: BoxVector }
export const SEMI_SUPPORTS: TrailerPart[] = SIDES.flatMap<TrailerPart>(side => [
  { center: [side * 0.85, (legTop + 0.25) / 2, legZ], size: [0.12, legTop - 0.25, 0.12] },
  { center: [side * 0.85, 0.20, legZ], size: [0.20, 0.10, 0.30] },
]);
SEMI_SUPPORTS.push(
  { center: [0, 0.55, legZ], size: [1.7, 0.06, 0.06] },
  { center: [0, (legTop + pinBottom) / 2, L.kingpinZ], size: [0.10, legTop - pinBottom, 0.10] },
);
/** Comprimento do conjunto reto e o deslocamento que centra o conjunto na bancada. */
export const SEMI_TRAIN_LEN = SEMI.len / 2 - (SEMI_FIFTH_Z - SEMI_KINGPIN_Z - SEMI_TRAILER_LEN / 2);
export const SEMI_BENCH_SHIFT = SEMI_TRAIN_LEN / 2 - SEMI.len / 2;

interface SemiAssets {
  tBody: THREE.BufferGeometry;
  tTrim: THREE.BufferGeometry;
  tGlass: THREE.BufferGeometry;
  rBody: THREE.BufferGeometry;
  rTrim: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tTail: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  reverse: THREE.BufferGeometry;
  blinkL: THREE.BufferGeometry;
  blinkR: THREE.BufferGeometry;
  trailerBlinkL: THREE.BufferGeometry;
  trailerBlinkR: THREE.BufferGeometry;
}

const assetCache = new AssetCache<SemiAssets>();

function tractorChassis(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  const railTop = d.boxFloor - CHASSIS_DROP;
  const railY = railTop - CHASSIS_H / 2;
  const z0 = -d.half + 0.05;
  const z1 = d.cabRear + 0.02;
  for (const side of SIDES) addBox(trim, C.chassis, [side * CHASSIS_RAIL_X, railY, (z0 + z1) / 2], [CHASSIS_RAIL_W, CHASSIS_H, z1 - z0]);
  for (let z = z0 + CHASSIS_MEMBER_PITCH; z < z1 - 0.2; z += CHASSIS_MEMBER_PITCH) {
    addBox(trim, C.chassis, [0, railY, z], [2 * CHASSIS_RAIL_X, CHASSIS_MEMBER_H, 0.10]);
  }
  const rear = slots.find((s) => !s.front)!;
  addBox(trim, C.chassis, [0, rear.y, rear.z], [2 * (CHASSIS_RAIL_X + 0.35), 0.18, 0.18]);
  addBox(trim, C.chassis, [0, railY - 0.04, z0 + 0.05], [2 * (CHASSIS_RAIL_X + 0.45), 0.16, 0.10]);
  addBox(trim, C.frame, [0, railTop + 0.05, L.fifthZ], [1.10, 0.10, 0.95]);
  addBox(trim, C.chassis, [0, railTop + 0.11, L.fifthZ - 0.25], [0.30, 0.02, 0.45]);
}

function trailerUnderframe(trim: PartBin, d: Dims, slots: readonly StylizedWheelSlot[]): void {
  addChassis(trim, d, slots);
  for (const part of SEMI_SUPPORTS) addBox(trim, C.chassis, part.center, part.size);
  for (const z of new Set(slots.map((s) => s.z))) addRearFenders(trim, trim, slots.filter((s) => s.z === z));
}

function tractorTailQuads(d: Dims): THREE.BufferGeometry {
  const y = d.boxFloor - CHASSIS_DROP - CHASSIS_H / 2 - 0.04;
  return mergeAll(SIDES.map((side) => new THREE.PlaneGeometry(0.22, 0.10).toNonIndexed()
    .rotateY(Math.PI).translate(side * (CHASSIS_RAIL_X + 0.3), y, -d.half + 0.04)));
}

function buildAssets(): SemiAssets {
  const d = L.tractor;
  const r = L.trailer;
  const tBody = new PartBin();
  const tTrim = new PartBin();
  const tGlass = new PartBin();
  addCabShell(tBody, d, L.tractorSlots);
  addRoofDeflector(tBody, tTrim, d);
  addArches(tBody, tTrim, d, L.tractorSlots);
  addRearFenders(tBody, tTrim, L.tractorSlots);
  addCabWindows(tTrim, tGlass, d, L.tractorSlots);
  addCabMirrors(tTrim, d);
  addCabFront(tBody, tTrim, tGlass, d);
  addCabSteps(tTrim, d, L.tractorSlots);
  addCabSideRepeater(tTrim, d);
  addCabSideVent(tTrim, d);
  tractorChassis(tTrim, d, L.tractorSlots);
  addRunningGear(tTrim, d, L.tractorSlots);

  const rBody = new PartBin();
  const rTrim = new PartBin();
  addBoxBody(rBody, r);
  addBoxSideTrim(rTrim, r);
  addBoxRoofBows(rBody, rTrim, r);
  addRearDoors(rTrim, r);
  addRearLights(rTrim, r);
  addBoxFrontMarkers(rTrim, r);
  trailerUnderframe(rTrim, r, L.trailerSlots);

  const at = repeaterAnchor(d);
  const repeater = (side: number): THREE.BufferGeometry => new THREE.PlaneGeometry(0.16, 0.09).toNonIndexed()
    .rotateY(side * Math.PI / 2).translate(side * (at.x + 0.006), at.y, at.z);
  const trimWeather = { height: SEMI.hgt, dirtStrength: 0.25, underside: 0.2 };
  return {
    tBody: weatherGeometry(tBody.build(), { height: SEMI.hgt }),
    tTrim: weatherGeometry(tTrim.build(), trimWeather),
    tGlass: tGlass.build(),
    rBody: weatherGeometry(rBody.build(), { height: SEMI.hgt }),
    rTrim: weatherGeometry(rTrim.build(), trimWeather),
    head: headLampOverlay(d),
    tTail: tractorTailQuads(d),
    tail: mergeAll(SIDES.flatMap((s) => tailLensQuads(r, TAIL_RED, s))),
    reverse: mergeAll(SIDES.flatMap((s) => tailLensQuads(r, TAIL_REVERSE, s))),
    blinkL: mergeAll([frontBlinkerOverlay(d, 1), repeater(1)]),
    blinkR: mergeAll([frontBlinkerOverlay(d, -1), repeater(-1)]),
    trailerBlinkL: mergeAll(tailLensQuads(r, TAIL_AMBER, 1)),
    trailerBlinkR: mergeAll(tailLensQuads(r, TAIL_AMBER, -1)),
  };
}

function blinker(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeMesh(geo, mat, false, false));
  group.visible = false;
  return group;
}

const emptyLamp = new THREE.BufferGeometry();
const rearLensZ = L.tractorSlots[0].z - (0.652 + 0.21515) * 5.5;
function rearLens(x: number, width: number): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(width, 0.14).toNonIndexed().rotateY(Math.PI).translate(x, 0.87, rearLensZ);
}
const tractorTail = mergeAll(SIDES.map(side => rearLens(side * 0.85, 0.37)));
const tractorBlinkL = rearLens(1.17, 0.13);
const tractorBlinkR = rearLens(-1.17, 0.13);

export function buildSemiRig(lamps: StylizedLampMaterials, color: number): StylizedRig {
  const a = assetCache.get('semi', buildAssets);
  const shared = getSharedMaterials();
  const paint = getBodyMaterial(color);

  const root = new THREE.Group();
  root.name = 'stylized_semi_rig';
  const bodyMesh = makeMesh(a.tBody, paint, true, true);
  root.add(bodyMesh, makeMesh(a.tTrim, shared.trim, true, false), makeMesh(a.tGlass, shared.glass, false, false));
  const oldCab = [...root.children];
  const front = addWheelSet(root, L.tractorSlots, getWheelGeometry('truckNear'), shared.wheel, WHEEL_TUCK);

  const headLamp = makeMesh(a.head, lamps.head, false, false);
  const tailLamp = makeMesh(a.tTail, lamps.tail, false, false);
  root.add(headLamp, tailLamp);

  const blinkerL = blinker(a.blinkL, lamps.blinker);
  const blinkerR = blinker(a.blinkR, lamps.blinker);
  root.add(blinkerL, blinkerR);

  const refs = {
    wheels: front.wheels, frontWheelPivots: front.frontWheelPivots, headLamp, tailLamp,
    reverseLamp: new THREE.Group(), blinkerL, blinkerR,
  };
  mountTruckCab(root, refs, L.tractorSlots[0].z, true, color, () => {
    root.remove(...oldCab);
    headLamp.geometry = emptyLamp;
    tailLamp.geometry = tractorTail;
    (blinkerL.children[0] as THREE.Mesh).geometry = tractorBlinkL;
    (blinkerR.children[0] as THREE.Mesh).geometry = tractorBlinkR;
  });
  return { root, bodyMesh, refs, baseColor: color };
}

export interface SemiTrailerRig {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheels: THREE.Mesh[];
  tailLamp: THREE.Mesh;
  reverseLamp: THREE.Mesh;
  blinkerL: THREE.Group;
  blinkerR: THREE.Group;
}

export function buildSemiTrailerRig(lamps: StylizedLampMaterials): SemiTrailerRig {
  const a = assetCache.get('semi', buildAssets);
  const shared = getSharedMaterials();

  const root = new THREE.Group();
  root.name = 'stylized_semi_trailer';
  const bodyMesh = makeMesh(a.rBody, getBodyMaterial(TRAILER_PAINT, TRAILER_ROUGHNESS), true, true);
  root.add(bodyMesh, makeMesh(a.rTrim, shared.trim, true, false));
  const back = addWheelSet(root, L.trailerSlots, getWheelGeometry('truckNear'), shared.wheel, WHEEL_TUCK);

  const tailLamp = makeMesh(a.tail, lamps.tail, false, false);
  const reverseLamp = makeMesh(a.reverse, shared.reverse, false, false);
  reverseLamp.visible = false;
  const blinkerL = blinker(a.trailerBlinkL, lamps.blinker);
  const blinkerR = blinker(a.trailerBlinkR, lamps.blinker);
  root.add(tailLamp, reverseLamp, blinkerL, blinkerR);

  return { root, bodyMesh, wheels: back.wheels, tailLamp, reverseLamp, blinkerL, blinkerR };
}

let liveryGeo: THREE.BufferGeometry | null = null;
let cabGeo: THREE.BufferGeometry | null = null;

export function semiCabStripeGeometry(): THREE.BufferGeometry {
  cabGeo ??= cabStripeGeometry(L.tractorSlots);
  return cabGeo;
}

/** Faixa da marca nas duas laterais do baú, no referencial da carreta. */
export function semiTrailerLiveryGeometry(): THREE.BufferGeometry {
  if (liveryGeo) return liveryGeo;
  const { zLo, zHi, y0, y1, segments } = truckLiverySegmentsFor(L.trailer);
  const outline: [number, number][] = [[zLo, y0], [zHi, y0], [zHi, y1], [zLo, y1]];
  liveryGeo = mergeAll(segments.map(({ side, x }) => {
    const geo = sideShape(outline, side * x, side);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) {
      const u = side > 0 ? (zHi - pos.getZ(i)) / (zHi - zLo) : (pos.getZ(i) - zLo) / (zHi - zLo);
      uv.setXY(i, u, (pos.getY(i) - y0) / (y1 - y0));
    }
    return geo;
  }));
  return liveryGeo;
}

export function disposeSemiAssets(): void {
  liveryGeo?.dispose();
  liveryGeo = null;
  cabGeo?.dispose();
  cabGeo = null;
  for (const a of assetCache.values()) {
    for (const geo of Object.values(a)) geo.dispose();
  }
  assetCache.clear();
  disposeTruckMaterials();
}

export const SEMI_MODULE: StylizedRigModule = {
  types: SEMI_TYPES,
  ready: preloadTruckCab,
  hideOriginalBlinkers: true,
  build: (ctx) => buildSemiRig(ctx.lamps, ctx.bodyColor),
  disposeAssets: disposeSemiAssets,
};
