import * as THREE from 'three';
import { TOLL_PRICE } from '../../../models/constants';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Buckets } from '../../city/buckets';
import { letterText } from '../../city/building-kit/signs';
import { LAYER } from '../../city/geometry';
import { buildFuelStation } from '../../city/fuel-station';
import { Lot } from '../../city/lot';
import { LATIN } from '../../city/styles/latin';
import { LANE_WIDTH, type RealRoad } from '../real-road/real-road';
import { surface } from '../real-road/road-mesh';
import type { Sp070Obb, Sp070Plaza, Sp070Sites, Sp070Station } from './sp070-sites';

export interface SitePlacement { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly pitch: number }

const turnOf = (at: SitePlacement): THREE.Matrix4 =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-at.pitch, at.yaw, 0, 'YXZ')).setPosition(at.x, at.y, at.z);
export type ArmState = 'down' | 'up' | 'broken';

const BOOTH_LENGTH_M = 2.2;
const BOOTH_WIDTH_M = 1.6;
const CANOPY_CLEAR_M = 5.8;
const CANOPY_HALF_Z = 4.5;
const COLUMN_Z = 3.4;
const ARM_Y = 1.05;
const ARM_CLEARANCE_M = 0.2;
const ARM_UP = -1.4;
const ARM_BROKEN = 0.2;
const ARM_TURN_RAD_S = 2.4;
const PAD_DROP_M = 0.03;
const PAD_SKIRT_M = 0.45;
const SIGN_POST_H = 4.4;
const LOT_ACROSS_M = 24;
const LOT_ALONG_M = 40;
const PYLON_X = 10;
const PYLON_Z = -17;

export function placeBuckets(bk: Buckets, at: SitePlacement): void {
  const turn = turnOf(at);
  for (const list of bk.b.values()) for (const entry of list) entry.matrix.premultiply(turn);
}

function localX(plaza: Sp070Plaza, box: Sp070Obb): number {
  return (box.cx - plaza.x) * plaza.tz - (box.cz - plaza.z) * plaza.tx;
}

function drawBooth(bk: Buckets, x: number, wide: number): void {
  const bw = Math.min(BOOTH_WIDTH_M, wide), bl = BOOTH_LENGTH_M, inner = bw - 0.1;
  bk.box('standConcrete', x, 0.5, 0, bw, 0.6, bl);
  bk.box('gasCanopy', x, 1.65, 0, inner, 1.7, bl - 0.1);
  bk.box('shopFrame', x - inner / 2 - 0.02, 1.7, 0, 0.05, 0.95, bl - 0.35);
  bk.box('shopGlass', x - inner / 2 - 0.045, 1.7, 0, 0.02, 0.8, bl - 0.5);
  bk.box('windowGlow', x - inner / 2 - 0.06, 1.7, 0, 0.01, 0.78, bl - 0.54);
  bk.box('shopSteel', x - bw / 2 - 0.12, 1.14, 0, 0.3, 0.06, 1.2);
  for (const end of [-1, 1]) bk.box('shopGlass', x, 1.7, end * (bl - 0.1) / 2, inner - 0.4, 0.7, 0.03);
  bk.box('shopWood', x + inner / 2 + 0.015, 1.4, 0.25, 0.03, 1.2, 0.7);
  bk.box('shopFrame', x + inner / 2 + 0.03, 1.4, 0.25, 0.02, 1.26, 0.78);
  bk.box('gasBlue', x, 2.58, 0, bw + 0.2, 0.14, bl + 0.2);
  bk.box('gasGold', x, 2.67, 0, bw + 0.24, 0.04, bl + 0.24);
  bk.box('gasDeck', x, 2.71, 0, bw - 0.1, 0.04, bl - 0.1);
}

function drawIsland(bk: Buckets, x: number, wide: number, length: number): void {
  bk.box('standConcrete', x, 0.1, 0, wide, 0.2, length);
  bk.box('shopTrimStone', x, 0.215, 0, wide - 0.2, 0.03, length - 0.3);
  for (const end of [-1, 1]) {
    bk.box('gasGold', x, 0.5, end * (length / 2 - 0.4), wide - 0.1, 0.6, 0.7);
    bk.box('shopFrame', x, 0.84, end * (length / 2 - 0.4), wide - 0.1, 0.08, 0.7);
    bk.box('gasCanopy', x, 0.6, end * (length / 2 - 0.4), wide - 0.12, 0.08, 0.72);
    bk.box('standConcrete', x, 3.0, end * COLUMN_Z, 0.55, 5.6, 0.55);
    bk.box('shopTrimStone', x, 5.76, end * COLUMN_Z, 0.72, 0.1, 0.72);
  }
}

function drawCanopy(bk: Buckets, plaza: Sp070Plaza, xs: readonly number[], high: number): void {
  const left = high + 0.9, right = Math.min(...xs) - LANE_WIDTH - 0.3;
  const cx = (left + right) / 2, width = left - right;
  const deck = CANOPY_CLEAR_M + 0.15, lane = LANE_WIDTH;
  bk.box('gasCanopy', cx, deck, 0, width, 0.3, 2 * CANOPY_HALF_Z);
  bk.box('shopTrimStone', cx, deck + 0.17, 0, width - 0.3, 0.06, 2 * CANOPY_HALF_Z - 0.3);
  const word = letterText('TARIFA');
  for (const end of [-1, 1]) {
    bk.box('gasBlue', cx, deck + 0.3, end * CANOPY_HALF_Z, width + 0.1, 0.9, 0.2);
    bk.box('gasGold', cx, CANOPY_CLEAR_M - 0.02, end * (CANOPY_HALF_Z + 0.04), width + 0.12, 0.1, 0.12);
    bk.box('stationWhite', cx, CANOPY_CLEAR_M - 0.03, end * (CANOPY_HALF_Z - 2.2), width - 0.8, 0.03, 0.2);
    bk.geo('stationWhite', word, cx, deck + 0.3, end * (CANOPY_HALF_Z + 0.11), Math.min(5, width - 1), 0.6, 1, end < 0 ? Math.PI : 0);
  }
  const first = (plaza.lanes / 2 - 0.5) * lane;
  for (let i = 0; i < plaza.lanes; i++) {
    const x = first - i * lane;
    bk.box('kitMetal', x, CANOPY_CLEAR_M - 0.25, -CANOPY_HALF_Z + 0.3, 0.06, 0.5, 0.06);
    bk.box('shopFrame', x, CANOPY_CLEAR_M - 0.7, -CANOPY_HALF_Z + 0.3, 0.9, 0.45, 0.18);
    bk.box('pharmacyGreen', x, CANOPY_CLEAR_M - 0.7, -CANOPY_HALF_Z + 0.2, 0.6, 0.28, 0.02);
  }
}

export function drawTollPlaza(bk: Buckets, plaza: Sp070Plaza): void {
  bk.in(LAYER.construcao, () => {
    const xs = plaza.islands.map(box => localX(plaza, box));
    plaza.islands.forEach((box, k) => {
      drawIsland(bk, xs[k]!, box.hx * 2, box.hz * 2);
      drawBooth(bk, xs[k]!, box.hx * 2);
    });
    drawCanopy(bk, plaza, xs, Math.max(...xs.map((x, k) => x + plaza.islands[k]!.hx)));
  });
}

function worldBox(at: Sp070Station, lx: number, lz: number, hx: number, hz: number): Sp070Obb {
  const cos = Math.cos(at.yaw), sin = Math.sin(at.yaw);
  return { cx: at.x + cos * lx + sin * lz, cz: at.z - sin * lx + cos * lz, hx, hz, cos, sin: -sin };
}

/** Draws the eastbound service station in its own frame (x to the road, z along it) and returns its colliders in world space. */
export function drawStation(bk: Buckets, at: Sp070Station): Sp070Obb[] {
  const lot = new Lot(0, 0, LOT_ACROSS_M, LOT_ALONG_M, [0, 0], 5, false, false);
  const ctx = { b: lot.bounds, onZ: false, dir: 1, axis: 'x' as const, cx: 0, cy: 0, qi: 0 };
  buildFuelStation(bk, lot, lot.bounds, ctx, LATIN);
  bk.in(LAYER.mobiliario, () => {
    bk.box('kitMetal', PYLON_X, 3.4, PYLON_Z, 0.4, 6.8, 0.4);
    bk.box('gasBlue', PYLON_X, 6.4, PYLON_Z, 0.3, 1.7, 2.6);
    bk.box('gasGold', PYLON_X, 7.31, PYLON_Z, 0.34, 0.12, 2.7);
    const word = letterText('POSTO');
    for (const face of [-1, 1]) bk.geo('stationWhite', word, PYLON_X + face * 0.17, 6.5, PYLON_Z, 2.3, 0.7, 1, face * Math.PI / 2);
  });
  bk.solid(PYLON_X, PYLON_Z, 0.3, 1.3);
  return [
    ...bk.solids.map(solid => worldBox(at, solid.x, solid.z, solid.hw, solid.hd)),
    ...lot.taken.map(rect => worldBox(at, rect.x, rect.z, rect.sx / 2, rect.sz / 2)),
  ];
}

export function padMesh(road: RealRoad, sites: Sp070Sites): THREE.Mesh {
  const { from, to } = sites.station;
  const rows = road.sections.filter(s => s.meters >= from && s.meters <= to);
  const vertices: number[] = [], colors: number[] = [], indices: number[] = [];
  const top = new THREE.Color(0x45494a), edge = new THREE.Color(0x82796b);
  const at = (s: (typeof rows)[number], offset: number, y: number, tone: THREE.Color): void => {
    vertices.push(s.p.x + s.tz * offset, s.p.y + y, s.p.z - s.tx * offset);
    tone.toArray(colors, colors.length);
  };
  rows.forEach(s => {
    at(s, -(s.radius - 0.5), -PAD_DROP_M, top);
    at(s, -(s.radius + sites.padAt(s.meters)), -PAD_DROP_M, top);
  });
  const skirt = vertices.length / 3;
  rows.forEach(s => {
    const outer = -(s.radius + sites.padAt(s.meters));
    at(s, outer, -PAD_DROP_M - PAD_SKIRT_M, edge);
    at(s, outer, -PAD_DROP_M, edge);
  });
  for (let k = 0; k + 1 < rows.length; k++) {
    const a = k * 2, b = a + 2, c = skirt + k * 2, d = c + 2;
    indices.push(a, a + 1, b, a + 1, b + 1, b, c, d, c + 1, c + 1, d, d + 1);
  }
  return surface(vertices, indices, colors);
}

const signs = new Map<string, THREE.MeshBasicMaterial>();
const signBoard = new THREE.PlaneGeometry(3.2, 1.6);
const signPost = new THREE.BoxGeometry(0.12, SIGN_POST_H, 0.12);
const signMetal = new THREE.MeshStandardMaterial({ color: 0x93989a, roughness: 0.75 });

function signFace(price: number): THREE.MeshBasicMaterial {
  const id = String(price);
  const hit = signs.get(id);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#184561';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = ctx.fillStyle = '#f2f2e6';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);
  ctx.textAlign = 'center';
  ctx.font = 'bold 84px sans-serif';
  ctx.fillText('PEDÁGIO', 256, 104);
  ctx.fillRect(30, 124, 452, 4);
  ctx.font = 'bold 72px sans-serif';
  ctx.fillText(`300 m   $${price}`, 256, 206);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
  signs.set(id, face);
  return face;
}

export function tollSign(plaza: Sp070Plaza): THREE.Group {
  const group = new THREE.Group(), board = new THREE.Mesh(signBoard, signFace(TOLL_PRICE));
  board.position.set(0, SIGN_POST_H - 0.6, 0.07);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(signPost, signMetal);
    post.position.set(side * 1.4, SIGN_POST_H / 2, 0);
    group.add(post);
  }
  group.add(board);
  group.position.set(plaza.sign.x, plaza.sign.y, plaza.sign.z);
  group.rotation.y = plaza.sign.yaw;
  return group;
}

let armGeometry: THREE.BufferGeometry | null = null;
const armMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
const SEGMENTS = 6;

function armShape(): THREE.BufferGeometry {
  if (armGeometry) return armGeometry;
  const red = new THREE.Color(0xb23a32), white = new THREE.Color(0xe8e4d8);
  const parts = Array.from({ length: SEGMENTS }, (_, k) => {
    const part = new THREE.BoxGeometry(1 / SEGMENTS, 0.14, 0.1).translate(-(k + 0.5) / SEGMENTS, 0, 0).toNonIndexed();
    const tone = k % 2 ? red : white, colors: number[] = [];
    for (let v = 0; v < part.getAttribute('position').count; v++) tone.toArray(colors, colors.length);
    part.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return part;
  });
  armGeometry = mergeGeometries(parts, false)!;
  return armGeometry;
}

/** One boom arm per lane, each on the right face of its booth island; instances are the only per-plaza geometry. */
export class TollArms {
  readonly mesh: THREE.InstancedMesh;
  private readonly pivots: readonly { readonly x: number; readonly length: number }[];
  private readonly placement: THREE.Matrix4;
  private readonly states: ArmState[];
  private readonly tilts: number[];

  constructor(plaza: Sp070Plaza) {
    const xs = plaza.islands.map(box => localX(plaza, box));
    this.pivots = xs.map((x, k) => {
      const right = x - plaza.islands[k]!.hx, next = k + 1 < xs.length ? xs[k + 1]! + plaza.islands[k + 1]!.hx : right - LANE_WIDTH + 0.8;
      return { x: right, length: right - next - ARM_CLEARANCE_M };
    });
    this.placement = turnOf(plaza);
    this.states = this.pivots.map((): ArmState => 'down');
    this.tilts = this.pivots.map(() => 0);
    this.mesh = new THREE.InstancedMesh(armShape(), armMaterial, this.pivots.length);
    this.mesh.frustumCulled = false;
    this.pivots.forEach((_, lane) => this.write(lane));
  }

  state(lane: number): ArmState | undefined { return this.states[lane]; }

  setArm(lane: number, state: ArmState, dt: number): void {
    if (this.states[lane] === undefined) return;
    this.states[lane] = state;
    const target = state === 'up' ? ARM_UP : state === 'broken' ? ARM_BROKEN : 0, tilt = this.tilts[lane]!;
    if (tilt === target) return;
    const step = state === 'broken' ? Infinity : ARM_TURN_RAD_S * dt;
    this.tilts[lane] = Math.abs(target - tilt) <= step ? target : tilt + Math.sign(target - tilt) * step;
    this.write(lane);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  private write(lane: number): void {
    const { x, length } = this.pivots[lane]!;
    const tilt = this.tilts[lane]!;
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, ARM_Y, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), tilt), new THREE.Vector3(length, 1, 1));
    this.mesh.setMatrixAt(lane, local.premultiply(this.placement));
  }
}
