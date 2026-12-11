import * as THREE from 'three';
import { VehicleType } from '../../models/types';
import { AssetCache, PartBin, addBox, addChamfer, addLampOverlays, addWheelSet, assetKey, chamferBox, createReverseMaterial, extrudeProfile, loftSurface, makeMesh, mergeAll, orientLoft, quad, sideShape } from './stylized/kit';
import { PlateMap, addPlate, addShell, archPoints, cutCorners, facetGlassMaterial, facetMaterial, facetWheelGeometry, offsetOutline, planMap, planeMap, plate, sideMap } from './stylized/facet/kit';
import { Pt, Pt3, SIDES, StylizedRig, StylizedRigContext, StylizedRigModule, StylizedRigSpec, StylizedWheelSlot, Vec3 } from './stylized/types';

export const STYLIZED_FACET_POLICE_TYPES: readonly VehicleType[] = ['interceptor'];

const HULL_END = 2.48;
const WALL_BOTTOM = 0.38;
const WELL_X = 0.5;
const CORNER_X = 1.0;
const CORNER_PULL = 0.15;
const TAIL_PULL = 0.09;
const CABIN_BASE_Y = 1.15;
const CABIN_BASE_X = 1.06;
const CABIN_ROOF_X = 0.90;
const SCREEN_Y = 1.23;
const ROOF = 1.78;
const ROOF_EDGE = ROOF - 0.04;
const SCREEN_BASE = 0.79;
const SCREEN_TOP = 0.17;
const BACKLIGHT_BASE = -1.68;
const BACKLIGHT_TOP = -0.98;
const DOOR_TOP = 1.11;
const DOOR_BOTTOM = 0.40;
const DOOR_SEAM = -0.26;
const WHEEL_TUCK = 0.19;
const ARCH_GAP = 0.13;
const ARCH_BAND = 0.06;
const ARCH_FACETS = 16;
const BAR_Z = -0.33;
const BAR_Y = ROOF + 0.18;
const LENS_X = 0.57;
const LENS_W = 0.55;
const LENS_H = 0.2;
const LENS_D = 0.38;
const HEAD_X = 0.8;
const HEAD_Y = 0.895;
const TAIL_X = 0.8;
const DROP_BY_COLUMN = [0, 0.6, 1, 1, 1, 1, 0.7, 0];
const PULL_BY_COLUMN = [1, 1, 1, 0, 0, 1, 1, 1];
const NEUTRAL = 0xffffff;

const C = {
  black: 0x17181c,
  white: 0xe6e8ec,
  trim: 0x0d0e11,
  arch: 0x040405,
  under: 0x08090b,
  rubber: 0x08090b,
  grilleBack: 0x050506,
  chrome: 0xaab0b8,
  slat: 0x26282e,
  lensShade: 0xc3c7cf,
  amber: 0xf08a10,
  tailWhite: 0xcfd2d8,
  blue: 0x1436e0,
  red: 0xe01616,
  cellRed: 0x9c1010,
  cellBlue: 0x0c2096,
  barMid: 0x202227,
  disc: 0xb4b7bd,
  tire: 0x101114,
  sidewall: 0x17181b,
  rim: 0x0f1013,
  bolt: 0x030304,
  hubBase: 0x83878e,
  hubMid: 0xdfe2e7,
  hubTop: 0xb4b8bf,
};

interface FacetAssets {
  body: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  decal: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  reverse: THREE.BufferGeometry;
  blinkerL: THREE.BufferGeometry;
  blinkerR: THREE.BufferGeometry;
  lensR: THREE.BufferGeometry;
  lensB: THREE.BufferGeometry;
}

interface FacetMaterials {
  body: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  decal: THREE.MeshStandardMaterial;
  wheel: THREE.MeshStandardMaterial;
  reverse: THREE.MeshBasicMaterial;
}

const assetCache = new AssetCache<FacetAssets>();
let sharedMaterials: FacetMaterials | null = null;
let sharedWheel: THREE.BufferGeometry | null = null;
let decalTexture: THREE.CanvasTexture | null = null;

const cabinX = (y: number): number => CABIN_BASE_X + ((y - CABIN_BASE_Y) * (CABIN_ROOF_X - CABIN_BASE_X)) / (ROOF_EDGE - CABIN_BASE_Y);

function getDecalTexture(): THREE.CanvasTexture | null {
  if (decalTexture) return decalTexture;
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 185;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#08090b';
  ctx.fillRect(0, 0, 512, 185);
  ctx.fillStyle = '#f2f3f5';
  ctx.font = '900 128px "Arial Black", Impact, Arial, Helvetica, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POLICE', 256, 98, 470);
  decalTexture = new THREE.CanvasTexture(canvas);
  decalTexture.colorSpace = THREE.SRGBColorSpace;
  decalTexture.anisotropy = 4;
  return decalTexture;
}

function getMaterials(): FacetMaterials {
  if (sharedMaterials) return sharedMaterials;
  sharedMaterials = {
    body: facetMaterial('facet_police_body'),
    glass: facetGlassMaterial('facet_police_glass'),
    decal: new THREE.MeshStandardMaterial({ name: 'facet_police_decal', map: getDecalTexture(), roughness: 0.7, metalness: 0 }),
    wheel: facetMaterial('facet_police_wheel'),
    reverse: createReverseMaterial('facet_police_reverse'),
  };
  return sharedMaterials;
}

function getWheel(): THREE.BufferGeometry {
  sharedWheel ??= facetWheelGeometry({ tire: C.tire, sidewall: C.sidewall, rim: C.rim, bolt: C.bolt, hub: [C.hubBase, C.hubMid, C.hubTop] });
  return sharedWheel;
}

const HULL_COLUMNS: readonly Pt[] = [
  [HULL_END, 0.5], [HULL_END, 1.08], [HULL_END - 0.1, 1.155], [0.77, 1.23],
  [-1.7, 1.23], [-HULL_END + 0.1, 1.18], [-HULL_END, 1.12], [-HULL_END, 0.5],
];

function hullRow(x: number, drop: number, pull: number): Pt3[] {
  return HULL_COLUMNS.map(([z, y], i) => [x, y - drop * DROP_BY_COLUMN[i], z + (z > 0 ? -pull : (pull * TAIL_PULL) / CORNER_PULL) * PULL_BY_COLUMN[i]]);
}

function addHull(bin: PartBin, hw: number, slots: readonly StylizedWheelSlot[]): void {
  const wall = hullRow(hw, 0.12, CORNER_PULL);
  const corner = (x: number): Pt3[] => hullRow(x, 0.05, 0);
  const crease = (x: number): Pt3[] => hullRow(x, 0.012, 0);
  const crown = (x: number): Pt3[] => hullRow(x, -0.02, 0);
  const mirrored = (row: readonly Pt3[]): Pt3[] => row.map(([x, y, z]) => [-x, y, z]);
  addShell(bin, C.black, [wall, corner(CORNER_X), crease(0.70), crown(0.64), crown(-0.64), crease(-0.70), corner(-CORNER_X), mirrored(wall)], [0, 0.7, 0]);

  const [front, rear] = [slots.find((s) => s.front && s.x > 0)!, slots.find((s) => !s.front && s.x > 0)!];
  const outline: Pt[] = [
    ...wall.map(([, y, z]): Pt => [z, y]),
    ...[rear, front].flatMap((s) => archPoints(s.z, s.y, s.r + ARCH_GAP, ARCH_FACETS, WALL_BOTTOM)),
  ];
  for (const s of SIDES) {
    bin.add(sideShape(outline, s * hw, s), C.black);
    for (const slot of [front, rear]) addArch(bin, slot, hw, s);
  }
  addBox(bin, C.under, [0, 0.37, 0], [WELL_X * 2, 0.1, HULL_END * 2]);
  addBox(bin, C.under, [0, 0.37, 0], [hw * 2 - 0.02, 0.1, 1.8]);
  for (const s of SIDES) addBox(bin, C.under, [0, 0.44, s * (HULL_END - 0.1)], [hw * 2 - 0.3, 0.16, 0.2]);
}

function addArch(bin: PartBin, slot: StylizedWheelSlot, hw: number, s: number): void {
  const arc = archPoints(slot.z, slot.y, slot.r + ARCH_GAP, ARCH_FACETS, WALL_BOTTOM);
  const liner = (x: number): Pt3[] => arc.map(([z, y]) => [x, y, z]);
  const center: Vec3 = [s * hw * 0.85, slot.y, slot.z];
  bin.add(orientLoft(loftSurface([liner(s * hw), liner(s * WELL_X)]), center, 1), C.arch);
  bin.add(sideShape(arc, s * WELL_X, s), C.arch);
  const r = slot.r + ARCH_GAP - 0.01;
  const band: Pt[] = [...archPoints(slot.z, slot.y, r + ARCH_BAND, ARCH_FACETS, 0.33), ...archPoints(slot.z, slot.y, r, ARCH_FACETS, 0.33).reverse()];
  addPlate(bin, C.black, band, 0.12, 0.035, sideMap(() => hw, s));
}

function addCabin(bin: PartBin): void {
  const y = CABIN_BASE_Y;
  const low = CABIN_BASE_X;
  const top = CABIN_ROOF_X;
  const cap = 0.84;
  const base: Pt3[] = [[low, y, 0.74], [low, y, 0.68], [low, y, 0.64], [low, y, -1.30], [low, y, -1.36], [low, y, BACKLIGHT_BASE]];
  const edge: Pt3[] = [[0.97, SCREEN_Y, SCREEN_BASE], [top, ROOF_EDGE, SCREEN_TOP - 0.04], [top, ROOF_EDGE, SCREEN_TOP - 0.08], [top, ROOF_EDGE, BACKLIGHT_TOP + 0.06], [top, ROOF_EDGE, BACKLIGHT_TOP + 0.02], [1.0, SCREEN_Y, BACKLIGHT_BASE]];
  const rail = (x: number, screen: number): Pt3[] => [[screen, SCREEN_Y, SCREEN_BASE], [x, ROOF - 0.02, SCREEN_TOP], [x, ROOF, SCREEN_TOP - 0.09], [x, ROOF, BACKLIGHT_TOP + 0.09], [x, ROOF - 0.02, BACKLIGHT_TOP], [screen, SCREEN_Y, BACKLIGHT_BASE]];
  const flip = (row: readonly Pt3[]): Pt3[] => row.map(([x, py, z]) => [-x, py, z]);
  const rows = [base, edge, rail(cap, 0.91), flip(rail(cap, 0.91)), flip(edge), flip(base)];
  addShell(bin, C.white, rows.map((row) => row.slice(0, 5)), [0, 1.45, -0.4]);
  addShell(bin, C.black, rows.map((row) => row.slice(4)), [0, 1.3, -0.4]);
}

function addBeltBand(bin: PartBin, hw: number): void {
  const col = (x: number, y: number): Pt3[] => [[x, y, 0.8], [x, y, -1.36]];
  for (const s of SIDES) addShell(bin, C.white, [col(s * (hw + 0.008), DOOR_TOP), col(s * (CABIN_BASE_X - 0.005), CABIN_BASE_Y + 0.012)], [0, 0.7, -0.2]);
}

function addDoors(bin: PartBin, hw: number, rearSlot: StylizedWheelSlot): void {
  const front: Pt[] = [[0.86, DOOR_TOP], [0.84, DOOR_BOTTOM], [DOOR_SEAM + 0.012, DOOR_BOTTOM], [DOOR_SEAM + 0.012, DOOR_TOP]];
  const r = rearSlot.r + ARCH_GAP + ARCH_BAND + 0.012;
  const rearArc: Pt[] = [0.06, 0.26, 0.48, 0.7, 0.92, 1.14].map((a) => [rearSlot.z + Math.cos(a) * r, rearSlot.y + Math.sin(a) * r]);
  const rear: Pt[] = [[DOOR_SEAM - 0.012, DOOR_TOP], [DOOR_SEAM - 0.012, DOOR_BOTTOM], ...rearArc, [-1.38, DOOR_TOP]];
  for (const s of SIDES) {
    const map = sideMap(() => hw, s);
    addPlate(bin, C.white, front, 0.05, 0.012, map);
    addPlate(bin, C.white, rear, 0.05, 0.012, map);
    addChamfer(bin, C.black, [s * (hw - 0.01), 0.37, 0], [0.11, 0.09, 1.86], 0.028);
    addChamfer(bin, C.trim, [s * (hw + 0.03), 1.0, -0.11], [0.05, 0.055, 0.22], 0.014);
    addChamfer(bin, C.trim, [s * (hw + 0.03), 1.0, -1.03], [0.05, 0.055, 0.22], 0.014);
    addPlate(bin, C.disc, ellipseOutline(0.52, 0.72, 0.17, 0.21), 0.056, 0, map);
  }
}

function ellipseOutline(z: number, y: number, rz: number, ry: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    out.push([z + Math.cos(a) * rz, y + Math.sin(a) * ry]);
  }
  return out;
}

function addWindows(body: PartBin, glass: PartBin): void {
  const frontPane = cutCorners([[0.46, 1.25], [0.05, 1.69], [-0.18, 1.69], [-0.18, 1.25]], 0.014);
  const rearPane = cutCorners([[-0.33, 1.25], [-0.33, 1.69], [-0.89, 1.69], [-1.19, 1.25]], 0.014);
  const divider: Pt[] = [[-0.70, 1.69], [-0.66, 1.69], [-0.88, 1.25], [-0.92, 1.25]];
  for (const s of SIDES) {
    const map = sideMap(cabinX, s);
    for (const pane of [frontPane, rearPane]) {
      addPlate(body, C.rubber, offsetOutline(pane, 0.032), 0.03, 0.012, map);
      glass.add(plate(pane, 0.036, 0, map), NEUTRAL);
    }
    addPlate(body, C.rubber, divider, 0.05, 0.004, map);
  }

  const screenUp: Vec3 = [0, ROOF - 0.02 - SCREEN_Y, SCREEN_TOP - SCREEN_BASE];
  const backUp: Vec3 = [0, ROOF - 0.02 - SCREEN_Y, BACKLIGHT_TOP - BACKLIGHT_BASE];
  const screen = planeMap([0, SCREEN_Y, SCREEN_BASE], screenUp, [0, -screenUp[2], screenUp[1]]);
  const back = planeMap([0, SCREEN_Y, BACKLIGHT_BASE], backUp, [0, backUp[2], -backUp[1]]);
  const span = Math.hypot(screenUp[1], screenUp[2]);
  const backSpan = Math.hypot(backUp[1], backUp[2]);
  addPane(body, glass, cutCorners([[-0.86, 0.08], [0.86, 0.08], [0.77, span - 0.05], [-0.77, span - 0.05]], 0.02), screen);
  addPane(body, glass, cutCorners([[-0.8, 0.08], [0.8, 0.08], [0.7, backSpan - 0.05], [-0.7, backSpan - 0.05]], 0.02), back);
}

function addPane(body: PartBin, glass: PartBin, pane: readonly Pt[], map: PlateMap): void {
  addPlate(body, C.rubber, offsetOutline(pane, 0.035), 0.03, 0.012, map);
  glass.add(plate(pane, 0.036, 0, map), NEUTRAL);
}

function cornerMap(s: number, y: number, facing: number, hw: number, at: number): PlateMap {
  const dx = hw - CORNER_X;
  const pull = facing > 0 ? CORNER_PULL : TAIL_PULL;
  const norm = Math.hypot(dx, pull);
  return planeMap([s * (CORNER_X + dx * at), y, facing * (HULL_END - pull * at)], [0, 1, 0], [(s * pull) / norm, 0, (facing * dx) / norm]);
}

function amberCorner(s: number, hw: number, grow: number): THREE.BufferGeometry {
  const outline = cutCorners([[-0.082, -0.12], [0.082, -0.12], [0.082, 0.12], [-0.082, 0.12]], 0.012);
  return plate(grow > 0 ? offsetOutline(outline, grow) : outline, 0.05 + grow * 2, 0.012, cornerMap(s, HEAD_Y, 1, hw, 0.42));
}

function headLens(s: number): THREE.BufferGeometry {
  return chamferBox([s * HEAD_X, HEAD_Y, HULL_END + 0.022], [0.335, 0.235, 0.05], 0.016);
}

function bumperPlan(hw: number, tip: number, sign: number): Pt[] {
  const flip = (x: number, z: number): Pt => [x, sign * z];
  return [flip(hw + 0.03, 2.27), flip(hw + 0.03, tip - 0.15), flip(hw - 0.14, tip), flip(-(hw - 0.14), tip), flip(-(hw + 0.03), tip - 0.15), flip(-(hw + 0.03), 2.27)];
}

function addFront(bin: PartBin, hw: number): void {
  const end = HULL_END;
  addPlate(bin, C.black, bumperPlan(hw, end + 0.12, 1), 0.32, 0.055, planMap(0.56));

  addChamfer(bin, C.trim, [0, HEAD_Y, end + 0.005], [hw * 2 - 0.34, 0.34, 0.05], 0.016);
  addBox(bin, C.grilleBack, [0, HEAD_Y, end + 0.02], [1.08, 0.28, 0.04]);
  for (const y of [HEAD_Y + 0.155, HEAD_Y - 0.155]) addChamfer(bin, C.chrome, [0, y, end + 0.04], [1.16, 0.024, 0.03], 0.006);
  for (const s of SIDES) addChamfer(bin, C.chrome, [s * 0.57, HEAD_Y, end + 0.04], [0.024, 0.33, 0.03], 0.006);
  for (let i = 0; i < 4; i++) addChamfer(bin, C.slat, [0, HEAD_Y - 0.095 + i * 0.0633, end + 0.034], [1.1, 0.03, 0.03], 0.008);
  for (const x of [-0.27, 0, 0.27]) addBox(bin, C.slat, [x, HEAD_Y, end + 0.034], [0.03, 0.28, 0.026]);

  for (const s of SIDES) {
    addChamfer(bin, C.chrome, [s * HEAD_X, HEAD_Y, end + 0.006], [0.37, 0.27, 0.04], 0.012);
    for (const dx of [-0.08, 0.08]) bin.add(quad(0.1, 0.07, s * HEAD_X + dx, HEAD_Y - 0.02, end + 0.0485, 1), C.lensShade);
    bin.add(amberCorner(s, hw, 0), C.amber);
    addChamfer(bin, C.trim, [s * 0.54, 0.68, end + 0.165], [0.13, 0.58, 0.09], 0.032);
    addChamfer(bin, C.trim, [s * 0.54, 0.5, end + 0.1], [0.09, 0.08, 0.1], 0.02);
  }
  addChamfer(bin, C.trim, [0, 0.76, end + 0.165], [1.2, 0.09, 0.085], 0.024);
  addChamfer(bin, C.trim, [0, 0.5, end + 0.165], [1.2, 0.08, 0.085], 0.024);
}

function addRear(bin: PartBin, hw: number): void {
  const end = HULL_END;
  addPlate(bin, C.black, bumperPlan(hw, end + 0.12, -1), 0.38, 0.06, planMap(0.6));
  for (const s of SIDES) {
    addChamfer(bin, C.trim, [s * 0.6, 0.6, -end - 0.15], [0.19, 0.46, 0.12], 0.04);
    addChamfer(bin, C.trim, [s * TAIL_X, 0.945, -end - 0.002], [0.44, 0.33, 0.04], 0.012);
    bin.add(chamferBox([s * TAIL_X, 0.91, -end - 0.02], [0.4, 0.045, 0.05], 0.008), C.tailWhite);
    bin.add(chamferBox([s * TAIL_X, 0.843, -end - 0.02], [0.4, 0.08, 0.05], 0.008), C.amber);
    bin.add(tailWrap(s, hw, 0.91, 0.045, 0), C.tailWhite);
    bin.add(tailWrap(s, hw, 0.843, 0.08, 0), C.amber);
    bin.add(quad(0.28, 0.065, s * TAIL_X, 1.015, -end - 0.0465, -1), C.cellRed);
  }
  addChamfer(bin, C.trim, [0, 0.95, -end - 0.004], [0.68, 0.26, 0.04], 0.014);
  addBox(bin, C.under, [0, 0.95, -end - 0.022], [0.58, 0.18, 0.01]);
}

function tailLens(s: number): THREE.BufferGeometry {
  return chamferBox([s * TAIL_X, 1.015, -HULL_END - 0.02], [0.4, 0.15, 0.05], 0.008);
}

function tailWrap(s: number, hw: number, y: number, h: number, grow: number): THREE.BufferGeometry {
  const a = 0.082 + grow;
  const b = h / 2 + grow;
  return plate([[-a, -b], [a, -b], [a, b], [-a, b]], 0.05 + grow * 2, 0.008, cornerMap(s, y, -1, hw, 0.5));
}

function barLens(x: number, width: number, grow: number): THREE.BufferGeometry {
  const d = LENS_D / 2 + grow;
  const h = LENS_H / 2 + grow;
  const outline: Pt[] = [[d, -h], [d, h * 0.2], [d * 0.62, h], [-d * 0.62, h], [-d, h * 0.2], [-d, -h]];
  return extrudeProfile(outline, width + grow * 2, 0.014).translate(x, BAR_Y, BAR_Z);
}

function addLightBar(bin: PartBin): void {
  for (const s of SIDES) {
    addPlate(bin, C.trim, [[0.2, ROOF - 0.01], [0.13, ROOF + 0.08], [-0.13, ROOF + 0.08], [-0.2, ROOF - 0.01]], 0.2, 0.02, (a, b, d) => [s * 0.68 + d, b, BAR_Z + a]);
  }
  addChamfer(bin, C.trim, [0, ROOF + 0.07, BAR_Z], [1.74, 0.045, 0.42], 0.016);
  bin.add(barLens(-LENS_X, LENS_W, 0), C.blue);
  bin.add(barLens(0, 0.6, 0), C.barMid);
  bin.add(barLens(LENS_X, LENS_W, 0), C.red);
  for (const s of SIDES) {
    const cell = s > 0 ? C.cellRed : C.cellBlue;
    for (const face of SIDES) {
      for (const dx of [-0.13, 0.13]) bin.add(quad(0.18, 0.075, s * LENS_X + dx, BAR_Y - 0.025, BAR_Z + face * (LENS_D / 2 + 0.002), face), cell);
    }
  }
}

function addMirrorsAndSpots(bin: PartBin, hw: number): void {
  for (const s of SIDES) {
    addChamfer(bin, C.trim, [s * (hw + 0.1), 1.28, 0.6], [0.22, 0.17, 0.3], 0.032);
    addChamfer(bin, C.trim, [s * (hw - 0.04), 1.21, 0.6], [0.24, 0.05, 0.09], 0.012);
    addBox(bin, C.trim, [s * 1.05, 1.33, 0.42], [0.03, 0.28, 0.03]);
    bin.add(new THREE.CylinderGeometry(0.09, 0.105, 0.12, 12).rotateX(Math.PI / 2).translate(s * 1.05, 1.47, 0.42), C.trim);
    bin.add(new THREE.CircleGeometry(0.085, 12).translate(s * 1.05, 1.47, 0.482), C.hubMid);
  }
}

function buildDecal(hw: number): THREE.BufferGeometry {
  return mergeAll(SIDES.map((s) => new THREE.PlaneGeometry(1.2, 0.37).rotateY((s * Math.PI) / 2).translate(s * (hw + 0.0265), 0.76, -0.33)));
}

function buildAssets(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): FacetAssets {
  const hw = spec.wid / 2;
  const body = new PartBin();
  const glass = new PartBin();
  addHull(body, hw, slots);
  addCabin(body);
  addBeltBand(body, hw);
  addDoors(body, hw, slots.find((s) => !s.front && s.x > 0)!);
  addWindows(body, glass);
  addFront(body, hw);
  addRear(body, hw);
  addMirrorsAndSpots(body, hw);
  addLightBar(body);

  const blinker = (s: number): THREE.BufferGeometry => mergeAll([amberCorner(s, hw, 0.004), chamferBox([s * TAIL_X, 0.843, -HULL_END - 0.022], [0.408, 0.088, 0.05], 0.008), tailWrap(s, hw, 0.843, 0.08, 0.004)]);
  return {
    body: body.build(),
    glass: glass.build(),
    decal: buildDecal(hw),
    head: mergeAll(SIDES.map((s) => headLens(s))),
    tail: mergeAll(SIDES.flatMap((s) => [tailLens(s), tailWrap(s, hw, 1.015, 0.15, 0)])),
    reverse: mergeAll(SIDES.flatMap((s) => [chamferBox([s * TAIL_X, 0.91, -HULL_END - 0.022], [0.408, 0.053, 0.05], 0.008), tailWrap(s, hw, 0.91, 0.045, 0.004)])),
    blinkerL: blinker(1),
    blinkerR: blinker(-1),
    lensR: barLens(LENS_X, LENS_W, 0.008),
    lensB: barLens(-LENS_X, LENS_W, 0.008),
  };
}

function blinkerGroup(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  group.add(makeMesh(geo, mat, false, false));
  group.visible = false;
  return group;
}

function build(ctx: StylizedRigContext): StylizedRig {
  const sirens = ctx.sirens;
  if (!sirens) throw new Error('facet police rig requires siren materials');
  const assets = assetCache.get(assetKey(ctx.spec, ctx.slots), () => buildAssets(ctx.spec, ctx.slots));
  const shared = getMaterials();

  const root = new THREE.Group();
  root.name = 'facet_police_rig';
  const bodyMesh = makeMesh(assets.body, shared.body, true, true);
  root.add(bodyMesh, makeMesh(assets.glass, shared.glass, false, false), makeMesh(assets.decal, shared.decal, false, false));

  const { wheels, frontWheelPivots } = addWheelSet(root, ctx.slots, getWheel(), shared.wheel, WHEEL_TUCK);
  const { headLamp, tailLamp, reverseLamp } = addLampOverlays(
    root,
    { head: assets.head, tail: assets.tail, reverse: assets.reverse },
    { head: ctx.lamps.head, tail: ctx.lamps.tail, reverse: shared.reverse },
  );
  const sirenR = makeMesh(assets.lensR, sirens.sirenR, false, false);
  const sirenB = makeMesh(assets.lensB, sirens.sirenB, false, false);
  sirenR.visible = false;
  sirenB.visible = false;
  const blinkerL = blinkerGroup(assets.blinkerL, ctx.lamps.blinker);
  const blinkerR = blinkerGroup(assets.blinkerR, ctx.lamps.blinker);
  root.add(sirenR, sirenB, blinkerL, blinkerR);

  return { root, bodyMesh, refs: { wheels, frontWheelPivots, headLamp, tailLamp, reverseLamp, sirenR, sirenB, blinkerL, blinkerR } };
}

function disposeAssets(): void {
  for (const assets of assetCache.values()) {
    for (const geo of Object.values(assets)) geo.dispose();
  }
  assetCache.clear();
  sharedWheel?.dispose();
  sharedWheel = null;
  if (sharedMaterials) {
    for (const mat of Object.values(sharedMaterials)) mat.dispose();
    sharedMaterials = null;
  }
  decalTexture?.dispose();
  decalTexture = null;
}

export const FACET_POLICE_RIG: StylizedRigModule = {
  types: STYLIZED_FACET_POLICE_TYPES,
  hideOriginalBlinkers: true,
  build,
  disposeAssets,
};
