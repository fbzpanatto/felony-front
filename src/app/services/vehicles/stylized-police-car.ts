import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { AssetCache, PartBin, addBox, addChamfer, addFlareSet, addLampOverlays, addWheelSet, assetKey, createGlassMaterial, createReverseMaterial, extrudeProfile, makeMesh, mergeAll, quad, sideDisc, weatherGeometry } from './stylized/kit';
import { Pt, SIDES, StylizedWheelSlot } from './stylized/types';
import { positionPoints } from "./shared/shared";

export type { StylizedWheelSlot } from './stylized/types';

export const STYLIZED_POLICE_TYPES: readonly VehicleType[] = ['interceptor'];

export interface StylizedPoliceSpec {
  len: number;
  wid: number;
  hgt: number;
}

export interface StylizedPoliceMaterials {
  head: THREE.Material;
  tail: THREE.Material;
  sirenR: THREE.Material;
  sirenB: THREE.Material;
}

export interface StylizedPoliceRig {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  wheels: THREE.Mesh[];
  frontWheelPivots: THREE.Group[];
  headLamp: THREE.Mesh;
  tailLamp: THREE.Mesh;
  reverseLamp: THREE.Object3D;
  sirenR: THREE.Mesh;
  sirenB: THREE.Mesh;
}

interface StylizedAssets {
  body: THREE.BufferGeometry;
  trim: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  decal: THREE.BufferGeometry;
  headOverlay: THREE.BufferGeometry;
  tailOverlay: THREE.BufferGeometry;
  reverseOverlay: THREE.BufferGeometry;
  lensR: THREE.BufferGeometry;
  lensB: THREE.BufferGeometry;
}

interface StylizedMaterials {
  body: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  decal: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
}

const BODY_BOTTOM = 0.30;
const BELT = 1.07;
const ROOF = 1.64;
const CABIN_FRONT_BOTTOM = 1.0;
const CABIN_FRONT_TOP = 0.30;
const CABIN_REAR_TOP = -1.20;
const CABIN_REAR_BOTTOM = -1.75;
const CABIN_BASE = 1.05;
const LENS_W = 0.56;
const LENS_H = 0.15;
const LENS_D = 0.34;
const BAR_Y = ROOF + 0.08 + LENS_H / 2;
const BAR_Z = -0.15;
const LENS_X = 0.56;
const WHEEL_TUCK = 0.12;
const FLARE_RIM = 0.07;
const FLARE_SEGMENTS = 4;
const NEUTRAL_GLASS = 0xffffff;

const C = {
  black: 0x1b1c21,
  white: 0xeef1f6,
  trim: 0x0e0f12,
  arch: 0x040405,
  frame: 0x050506,
  grilleBack: 0x07080a,
  grille: 0x8b9098,
  headlight: 0xf2f4fa,
  amber: 0xff9a1a,
  tailRed: 0xd01c1c,
  tailWhite: 0xf4f6ff,
  blue: 0x1f4dff,
  red: 0xff1d1d,
  barBlack: 0x0b0b0d,
  plateFrame: 0x0a0b0e,
  plate: 0x30343f,
  emblemRing: 0x9a9ea6,
  emblemCore: 0xd8dadf,
  flare: 0x0d0e11,
  barMid: 0x16171b,
  capRail: 0x050506,
  cellRed: 0x8f0f0f,
  cellBlue: 0x0f2a9e,
  chrome: 0xc9ced6,
  tire: 0x0f0f11,
  rim: 0x23252b,
  hub: 0xc7ccd4,
  lug: 0x08090b,
};

const assetCache = new AssetCache<StylizedAssets>();
let sharedMaterials: StylizedMaterials | null = null;
let sharedWheelGeometry: THREE.BufferGeometry | null = null;
let decalTexture: THREE.CanvasTexture | null = null;

function getDecalTexture(): THREE.CanvasTexture | null {
  if (decalTexture) return decalTexture;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const r = 14;
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = '#050506';
  ctx.beginPath();
  ctx.moveTo(r, 0);
  ctx.arcTo(256, 0, 256, 64, r);
  ctx.arcTo(256, 64, 0, 64, r);
  ctx.arcTo(0, 64, 0, 0, r);
  ctx.arcTo(0, 0, 256, 0, r);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 44px Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POLICE', 128, 35);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  decalTexture = tex;
  return tex;
}

function getMaterials(): StylizedMaterials {
  if (sharedMaterials) return sharedMaterials;
  sharedMaterials = {
    body: new THREE.MeshStandardMaterial({ name: 'stylized_police_body', vertexColors: true, roughness: 0.4, metalness: 0.25, envMapIntensity: 1.1 }),
    trim: new THREE.MeshStandardMaterial({ name: 'stylized_police_trim', vertexColors: true, roughness: 0.6, metalness: 0.1 }),
    glass: createGlassMaterial('stylized_police_glass'),
    decal: new THREE.MeshStandardMaterial({
      name: 'stylized_police_decal',
      map: getDecalTexture(),
      roughness: 0.8,
      metalness: 0,
      transparent: true,
      alphaTest: 0.5,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    wheel: new THREE.MeshStandardMaterial({ name: 'stylized_police_wheel', vertexColors: true, roughness: 0.9, metalness: 0 }),
    reverse: createReverseMaterial('stylized_police_reverse'),
  };
  return sharedMaterials;
}

function getWheelGeometry(): THREE.BufferGeometry {
  if (sharedWheelGeometry) return sharedWheelGeometry;
  const bin = new PartBin();
  bin.add(new THREE.CylinderGeometry(1, 1, 1, 20, 1, false).rotateZ(Math.PI / 2), C.tire);
  for (const side of SIDES) {
    bin.add(sideDisc(0.66, 14, side, 0.52, 0, 0), C.rim);
    bin.add(sideDisc(0.28, 10, side, 0.54, 0, 0), C.hub);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const lug = new THREE.PlaneGeometry(0.13, 0.13).rotateY(side * Math.PI / 2).translate(side * 0.56, Math.cos(a) * 0.46, Math.sin(a) * 0.46);
      bin.add(lug, C.lug);
    }
  }
  sharedWheelGeometry = bin.build();
  return sharedWheelGeometry;
}

function addBodyShell(bin: PartBin, spec: StylizedPoliceSpec, front: number): void {
  const lower: Pt[] = [
    [-front, BODY_BOTTOM], [front, BODY_BOTTOM], [front, 0.88], [front - 0.12, 1.0],
    [CABIN_FRONT_BOTTOM, BELT], [CABIN_REAR_BOTTOM, BELT], [-front + 0.08, 1.05], [-front, 1.0],
  ];
  bin.add(extrudeProfile(lower, spec.wid, 0.07), C.black);
  const cabin: Pt[] = [
    [CABIN_FRONT_BOTTOM, CABIN_BASE], [CABIN_FRONT_TOP, ROOF], [CABIN_REAR_TOP, ROOF], [CABIN_REAR_BOTTOM, CABIN_BASE],
  ];
  bin.add(extrudeProfile(cabin, spec.wid - 0.24, 0.035), C.white);
}

function addDoors(bin: PartBin, hw: number): void {
  for (const s of SIDES) {
    addBox(bin, C.white, [s * (hw + 0.01), 0.72, 0.5725], [0.03, 0.60, 1.295]);
    addBox(bin, C.white, [s * (hw + 0.01), 0.72, -0.6725], [0.03, 0.60, 1.095]);
    addBox(bin, C.barBlack, [s * (hw + 0.0375), 0.93, 0.15], [0.025, 0.04, 0.16]);
    addBox(bin, C.barBlack, [s * (hw + 0.0375), 0.93, -0.40], [0.025, 0.04, 0.16]);
    bin.add(sideDisc(0.15, 16, s, hw + 0.035, 0.72, 0.60), C.emblemRing);
    bin.add(sideDisc(0.095, 14, s, hw + 0.038, 0.72, 0.60), C.emblemCore);
  }
}

function addFront(body: PartBin, trim: PartBin, hw: number, front: number): void {
  addBox(body, C.headlight, [0.80, 0.80, front], [0.42, 0.15, 0.04]);
  addBox(body, C.headlight, [-0.80, 0.80, front], [0.42, 0.15, 0.04]);
  addBox(body, C.amber, [hw - 0.095, 0.80, front], [0.11, 0.15, 0.05]);
  addBox(body, C.amber, [-(hw - 0.095), 0.80, front], [0.11, 0.15, 0.05]);

  addBox(trim, C.grilleBack, [0, 0.79, front], [0.94, 0.26, 0.04]);
  for (let i = 0; i < 5; i++) {
    addBox(trim, C.grille, [0, 0.715 + i * 0.0425, front + 0.03], [0.88, 0.026, 0.03]);
  }
  addChamfer(trim, C.trim, [0, 0.46, front - 0.07], [hw * 2 - 0.04, 0.30, 0.22], 0.04);
  const barZ = front + 0.04;
  addChamfer(trim, C.trim, [0, 0.60, barZ], [1.26, 0.11, 0.11], 0.02);
  addChamfer(trim, C.trim, [0, 0.42, barZ], [1.26, 0.06, 0.11], 0.015);
  for (const s of SIDES) addChamfer(trim, C.trim, [s * 0.54, 0.665, barZ], [0.12, 0.52, 0.11], 0.02);
}

function addRear(body: PartBin, trim: PartBin, hw: number, front: number): void {
  for (const s of SIDES) {
    addBox(body, C.tailRed, [s * 0.86, 0.91, -front], [0.50, 0.12, 0.04]);
    addBox(body, C.tailWhite, [s * 0.86, 0.82, -front], [0.50, 0.03, 0.04]);
    addBox(body, C.amber, [s * 0.86, 0.74, -front], [0.50, 0.08, 0.04]);
    addBox(trim, C.trim, [s * 0.55, 0.46, -front - 0.06], [0.09, 0.36, 0.09]);
  }
  addBox(body, C.plateFrame, [0, 0.84, -front - 0.005], [0.60, 0.30, 0.02]);
  addBox(body, C.plate, [0, 0.84, -front - 0.013], [0.50, 0.20, 0.02]);
  addChamfer(trim, C.trim, [0, 0.46, -front + 0.07], [hw * 2 - 0.04, 0.30, 0.22], 0.04);
}

function addLightBar(body: PartBin): void {
  for (const s of SIDES) addBox(body, C.barBlack, [s * 0.62, ROOF + 0.025, BAR_Z], [0.12, 0.05, 0.16]);
  addBox(body, C.barBlack, [0, ROOF + 0.065, BAR_Z], [1.76, 0.03, 0.40]);
  addChamfer(body, C.blue, [-LENS_X, BAR_Y, BAR_Z], [LENS_W, LENS_H, LENS_D], 0.025);
  addChamfer(body, C.barMid, [0, BAR_Y, BAR_Z], [LENS_W, LENS_H, LENS_D], 0.025);
  addChamfer(body, C.red, [LENS_X, BAR_Y, BAR_Z], [LENS_W, LENS_H, LENS_D], 0.025);
  addBox(body, C.capRail, [0, BAR_Y + LENS_H / 2 + 0.012, BAR_Z], [1.5, 0.025, 0.10]);
  for (const s of SIDES) {
    const cell = s > 0 ? C.cellRed : C.cellBlue;
    for (const face of SIDES) {
      for (const dx of [-0.165, 0, 0.165]) {
        body.add(quad(0.12, 0.08, s * LENS_X + dx, BAR_Y, BAR_Z + face * (LENS_D / 2 + 0.002), face), cell);
      }
    }
  }
}

function addRakedGlass(body: PartBin, glass: PartBin, from: Pt, to: Pt): void {

  const { theta, midZ, midY, len, nz, ny } = positionPoints(from, to)

  const frame = new THREE.BoxGeometry(1.86, 0.016, len - 0.06).rotateX(theta).translate(0, midY + ny * 0.008, midZ + nz * 0.008);
  body.add(frame, C.frame);
  const pane = new THREE.BoxGeometry(1.76, 0.016, len - 0.2).rotateX(theta).translate(0, midY + ny * 0.026, midZ + nz * 0.026);
  glass.add(pane, NEUTRAL_GLASS);
}

function addGlass(body: PartBin, glass: PartBin, spec: StylizedPoliceSpec): void {
  addRakedGlass(body, glass, [CABIN_FRONT_BOTTOM, CABIN_BASE], [CABIN_FRONT_TOP, ROOF]);
  addRakedGlass(body, glass, [CABIN_REAR_TOP, ROOF], [CABIN_REAR_BOTTOM, CABIN_BASE]);
  const sideX = (spec.wid - 0.24) / 2 + 0.014;
  const frontWindow: Pt[] = [[0.82, 1.12], [0.25, 1.58], [0.0, 1.58], [0.0, 1.12]];
  const rearWindow: Pt[] = [[-0.20, 1.12], [-0.20, 1.58], [-1.14, 1.58], [-1.57, 1.12]];
  for (const s of SIDES) {
    glass.add(extrudeProfile(frontWindow, 0.016, 0).translate(s * sideX, 0, 0), NEUTRAL_GLASS);
    glass.add(extrudeProfile(rearWindow, 0.016, 0).translate(s * sideX, 0, 0), NEUTRAL_GLASS);
  }
}

function addMirrorsAndSpot(trim: PartBin, hw: number): void {
  for (const s of SIDES) {
    addChamfer(trim, C.trim, [s * (hw + 0.07), 1.13, 0.80], [0.17, 0.14, 0.24], 0.025);
    addBox(trim, C.trim, [s * (hw - 0.02), 1.10, 0.84], [0.15, 0.04, 0.06]);
  }
  addBox(trim, C.trim, [1.10, 1.17, 0.84], [0.03, 0.12, 0.03]);
  trim.add(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 8).rotateX(Math.PI / 2).translate(1.10, 1.25, 0.90), C.chrome);
}

function hoodY(z: number, front: number): number {
  const z0 = front - 0.12;
  return 1.0 + ((z - z0) / (CABIN_FRONT_BOTTOM - z0)) * (BELT - 1.0);
}

function addHood(bin: PartBin, spec: StylizedPoliceSpec, front: number): void {
  const z0 = front - 0.25;
  const z1 = CABIN_FRONT_BOTTOM + 0.08;
  const y0 = hoodY(z0, front);
  const y1 = hoodY(z1, front);
  const half = spec.wid * 0.225;
  const bulge: Pt[] = [[z0, y0 - 0.02], [z0, y0 + 0.05], [z1, y1 + 0.05], [z1, y1 - 0.02]];
  bin.add(extrudeProfile(bulge, half * 2, 0.03), C.black);
  const crease: Pt[] = [[z0, y0 - 0.02], [z0, y0 + 0.035], [z1, y1 + 0.035], [z1, y1 - 0.02]];
  for (const s of SIDES) bin.add(extrudeProfile(crease, 0.05, 0.01).translate(s * (half + 0.005), 0, 0), C.trim);
}

function buildDecalGeometry(hw: number): THREE.BufferGeometry {
  const list: THREE.BufferGeometry[] = [];
  for (const s of SIDES) {
    list.push(new THREE.PlaneGeometry(1.10, 0.275).toNonIndexed().rotateY(s * Math.PI / 2).translate(s * (hw + 0.037), 0.66, -0.67));
  }
  return mergeAll(list);
}

function buildAssets(spec: StylizedPoliceSpec, slots: readonly StylizedWheelSlot[]): StylizedAssets {
  const hw = spec.wid / 2;
  const front = spec.len / 2 - 0.11;
  const body = new PartBin();
  const trim = new PartBin();
  const glass = new PartBin();

  addBodyShell(body, spec, front);
  addHood(body, spec, front);
  addDoors(body, hw);
  addFront(body, trim, hw, front);
  addRear(body, trim, hw, front);
  addLightBar(body);
  addGlass(body, glass, spec);
  addMirrorsAndSpot(trim, hw);
  addFlareSet({
    slots,
    panelX: hw + 0.01,
    innerScale: 1.18,
    rim: FLARE_RIM,
    segments: FLARE_SEGMENTS,
    holeInset: 0.02,
    holeWidth: 0.02,
    rimWidth: 0.06,
    rimBevel: 0.01,
    bottomY: BODY_BOTTOM,
    clipArcToBottom: false,
    holeBottomCorners: true,
    rimBottomCorners: true,
    centerY: 'slot',
    holeTarget: body,
    rimTarget: body,
    holeColor: C.arch,
    rimColor: C.flare,
  });

  const headOverlay = mergeAll(SIDES.map((s) => quad(0.40, 0.13, s * 0.80, 0.80, front + 0.027, 1)));
  const tailOverlay = mergeAll(SIDES.map((s) => quad(0.48, 0.105, s * 0.86, 0.91, -front - 0.027, -1)));
  const reverseOverlay = mergeAll(SIDES.map((s) => quad(0.48, 0.026, s * 0.86, 0.82, -front - 0.027, -1)));

  return {
    body: weatherGeometry(body.build(), { height: spec.hgt }),
    trim: weatherGeometry(trim.build(), { height: spec.hgt, dirtStrength: 0.25, underside: 0.2 }),
    glass: glass.build(),
    decal: buildDecalGeometry(hw),
    headOverlay,
    tailOverlay,
    reverseOverlay,
    lensR: new THREE.BoxGeometry(LENS_W + 0.02, LENS_H + 0.02, LENS_D + 0.02).translate(LENS_X, BAR_Y, BAR_Z),
    lensB: new THREE.BoxGeometry(LENS_W + 0.02, LENS_H + 0.02, LENS_D + 0.02).translate(-LENS_X, BAR_Y, BAR_Z),
  };
}

function getAssets(spec: StylizedPoliceSpec, slots: readonly StylizedWheelSlot[]): StylizedAssets {
  return assetCache.get(assetKey(spec, slots), () => buildAssets(spec, slots));
}

export function buildStylizedPoliceRig(
  spec: StylizedPoliceSpec,
  wheelSlots: readonly StylizedWheelSlot[],
  mats: StylizedPoliceMaterials,
): StylizedPoliceRig {
  const assets = getAssets(spec, wheelSlots);
  const shared = getMaterials();
  const wheelGeo = getWheelGeometry();

  const root = new THREE.Group();
  root.name = 'stylized_police_rig';
  const bodyMesh = makeMesh(assets.body, shared.body, true, true);
  root.add(
    bodyMesh,
    makeMesh(assets.trim, shared.trim, true, false),
    makeMesh(assets.glass, shared.glass, false, false),
    makeMesh(assets.decal, shared.decal, false, false),
  );

  const { wheels, frontWheelPivots } = addWheelSet(root, wheelSlots, wheelGeo, shared.wheel, WHEEL_TUCK);

  const { headLamp, tailLamp, reverseLamp } = addLampOverlays(
    root,
    { head: assets.headOverlay, tail: assets.tailOverlay, reverse: assets.reverseOverlay },
    { head: mats.head, tail: mats.tail, reverse: shared.reverse },
  );
  const sirenR = makeMesh(assets.lensR, mats.sirenR, false, false);
  const sirenB = makeMesh(assets.lensB, mats.sirenB, false, false);
  sirenR.visible = false;
  sirenB.visible = false;
  root.add(sirenR, sirenB);

  return { root, bodyMesh, wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp, sirenR, sirenB };
}

export function disposeStylizedPoliceAssets(): void {
  for (const assets of assetCache.values()) {
    assets.body.dispose();
    assets.trim.dispose();
    assets.glass.dispose();
    assets.decal.dispose();
    assets.headOverlay.dispose();
    assets.tailOverlay.dispose();
    assets.reverseOverlay.dispose();
    assets.lensR.dispose();
    assets.lensB.dispose();
  }
  assetCache.clear();
  sharedWheelGeometry?.dispose();
  sharedWheelGeometry = null;
  if (sharedMaterials) {
    sharedMaterials.body.dispose();
    sharedMaterials.trim.dispose();
    sharedMaterials.glass.dispose();
    sharedMaterials.decal.dispose();
    sharedMaterials.wheel.dispose();
    sharedMaterials.reverse.dispose();
    sharedMaterials = null;
  }
  decalTexture?.dispose();
  decalTexture = null;
}
