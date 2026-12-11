import * as THREE from 'three';
import type { DistrictBounds, DistrictPoint } from '../../models/organic-district-geometry';
import { roadCrossSection } from '../../models/road-profile';
import {
  FLYOVER_BODY_Y, FLYOVER_CLEARANCE_M, FLYOVER_CREST_M, FLYOVER_CURVE_M, FLYOVER_GRADE, FLYOVER_RAMP_M, FLYOVER_WALL_M,
  flyoverProfile, flyoverToeM, type StreetFlyover,
} from '../../models/world-overpasses';
import { PILOT_TILE_M } from '../graphics/pilot-art';
import type { Buckets } from './buckets';
import { PILOT_G } from './pilot-flora';

export const TOP_LIFT = 0.02;
const PAINT_LIFT = 0.012;
const FOOT_Y = -0.35;
const COPING_H = 0.08;
const COPING_W = 0.6;
const PARAPET_H = 0.95;
const PARAPET_W = 0.3;
const PARAPET_EASE_M = 6;
const PARAPET_EASE_STEP_M = 1.5;
const CURVE_STEP_M = 3;
const STRAIGHT_STEP_M = 14;
const OVERLAP_M = 0.1;
const ABUTMENT_M = 0.6;
const PILASTER_M = 0.2;
const PILASTER_W = 1.2;
const SLAB_OVERHANG_M = 0.5;
const DRIP_M = 0.12;
const YELLOW_GAP_M = 0.16 * PILOT_G;
const YELLOW_W_M = 0.104 * PILOT_G;
const DASH_W_M = 0.11 * PILOT_G;
const DASH_LEN_M = 2.18 * PILOT_G;
const DASH_PERIOD_M = 5.9 * PILOT_G;
const BOX_TRIANGLES = 12;

interface Vertex { readonly x: number; readonly y: number; readonly z: number }

export type OverpassMaterial = 'pilotAsphaltTile' | 'pilotPaintYellow' | 'pilotPaintLane';
export interface OverpassPoly { readonly material: OverpassMaterial; readonly points: readonly Vertex[] }
export interface OverpassBox {
  readonly material: 'parkRock' | 'parkGravel';
  readonly x: number; readonly y: number; readonly z: number;
  readonly length: number; readonly height: number; readonly width: number;
  readonly yaw: number; readonly pitch: number;
}
export interface OverpassPiece { readonly at: DistrictPoint; readonly box: DistrictBounds; readonly polys: readonly OverpassPoly[]; readonly boxes: readonly OverpassBox[] }

interface Frame {
  readonly f: StreetFlyover;
  readonly yaw: number;
  readonly dividers: readonly number[];
  point(s: number, lateral: number): DistrictPoint;
}

function frameOf(f: StreetFlyover): Frame {
  const lanes = roadCrossSection('legacy-arterial-v1').lanes;
  const dividers = lanes.flatMap((lane, i) => lanes[i + 1]?.direction === lane.direction ? [(lane.offset + lanes[i + 1]!.offset) / 2] : []);
  return { f, yaw: Math.atan2(-f.dz, f.dx), dividers, point: (s, lateral) => ({ x: f.cx + f.dx * s - f.dz * lateral, z: f.cz + f.dz * s + f.dx * lateral }) };
}

const heightAt = (f: StreetFlyover, s: number): number => flyoverProfile(f.halfM, Math.abs(s)).y;

const parapetStartM = (halfM: number): number => halfM + FLYOVER_RAMP_M - Math.sqrt(2 * FLYOVER_CURVE_M * FLYOVER_BODY_Y / FLYOVER_GRADE);

function parapetLift(halfM: number, d: number): number {
  const t = Math.min(1, Math.max(0, (parapetStartM(halfM) - d) / PARAPET_EASE_M));
  return PARAPET_H * t * t * (3 - 2 * t);
}

function stationsOf(halfM: number): number[] {
  const marks: number[] = [halfM];
  const span = (a: number, b: number, step: number): void => {
    const count = Math.ceil((b - a) / step);
    for (let k = 1; k <= count; k++) marks.push(a + (b - a) * k / count);
  };
  span(halfM, halfM + FLYOVER_CURVE_M, CURVE_STEP_M);
  span(halfM + FLYOVER_CURVE_M, halfM + FLYOVER_RAMP_M - FLYOVER_CURVE_M, STRAIGHT_STEP_M);
  span(halfM + FLYOVER_RAMP_M - FLYOVER_CURVE_M, halfM + FLYOVER_RAMP_M, CURVE_STEP_M);
  const start = parapetStartM(halfM);
  for (let k = 0; k <= PARAPET_EASE_M / PARAPET_EASE_STEP_M; k++) marks.push(start - k * PARAPET_EASE_STEP_M);
  return marks.sort((a, b) => a - b);
}

class PieceBuilder {
  readonly polys: OverpassPoly[] = [];
  readonly boxes: OverpassBox[] = [];
  private readonly xs: number[] = [];
  private readonly zs: number[] = [];

  constructor(private readonly frame: Frame) {}

  private vertex(s: number, lateral: number, y: number): Vertex {
    const { x, z } = this.frame.point(s, lateral);
    this.xs.push(x);
    this.zs.push(z);
    return { x, y, z };
  }

  strip(material: OverpassMaterial, s0: number, s1: number, lateral: number, width: number, lift: number): void {
    const { f } = this.frame;
    const y0 = heightAt(f, s0) + lift, y1 = heightAt(f, s1) + lift;
    this.polys.push({ material, points: [this.vertex(s0, lateral - width / 2, y0), this.vertex(s1, lateral - width / 2, y1), this.vertex(s1, lateral + width / 2, y1), this.vertex(s0, lateral + width / 2, y0)] });
  }

  box(material: OverpassBox['material'], s: number, lateral: number, yTop: number, length: number, height: number, width: number, pitch: number): void {
    const { x, z } = this.frame.point(s, lateral);
    const half = Math.hypot(length, width) / 2;
    this.xs.push(x - half, x + half);
    this.zs.push(z - half, z + half);
    this.boxes.push({ material, x, y: yTop - height * Math.cos(pitch) / 2, z, length, height, width, yaw: this.frame.yaw, pitch });
  }

  done(): OverpassPiece {
    const box: DistrictBounds = { minX: Math.min(...this.xs) - 1, maxX: Math.max(...this.xs) + 1, minZ: Math.min(...this.zs) - 1, maxZ: Math.max(...this.zs) + 1 };
    return { at: { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 }, box, polys: this.polys, boxes: this.boxes };
  }
}

function paintOf(piece: PieceBuilder, frame: Frame, s0: number, s1: number): void {
  const { f } = frame;
  for (const side of [-1, 1]) piece.strip('pilotPaintYellow', s0, s1, side * YELLOW_GAP_M, YELLOW_W_M, TOP_LIFT + PAINT_LIFT);
  const reach = flyoverToeM(f) - DASH_LEN_M / 2;
  for (let k = -Math.floor(reach / DASH_PERIOD_M); k <= Math.floor(reach / DASH_PERIOD_M); k++) {
    const centre = k * DASH_PERIOD_M;
    if (centre < s0 || centre >= s1) continue;
    for (const lateral of frame.dividers) piece.strip('pilotPaintLane', centre - DASH_LEN_M / 2, centre + DASH_LEN_M / 2, lateral, DASH_W_M, TOP_LIFT + PAINT_LIFT);
  }
}

function sidesOf(piece: PieceBuilder, f: StreetFlyover, s0: number, s1: number): void {
  const y0 = heightAt(f, s0), y1 = heightAt(f, s1);
  if ((y0 + y1) / 2 + TOP_LIFT <= FLYOVER_BODY_Y) return;
  const length = Math.hypot(s1 - s0, y1 - y0) + OVERLAP_M, pitch = Math.atan2(y1 - y0, s1 - s0);
  const yTop = (y0 + y1) / 2 + TOP_LIFT, mid = (s0 + s1) / 2;
  const t0 = y0 + TOP_LIFT + COPING_H + parapetLift(f.halfM, Math.abs(s0)), t1 = y1 + TOP_LIFT + COPING_H + parapetLift(f.halfM, Math.abs(s1));
  const railLength = Math.hypot(s1 - s0, t1 - t0) + OVERLAP_M, railPitch = Math.atan2(t1 - t0, s1 - s0);
  for (const side of [-1, 1]) {
    piece.box('parkRock', mid, side * (f.curbM + FLYOVER_WALL_M / 2), yTop, length, yTop - FOOT_Y, FLYOVER_WALL_M, pitch);
    piece.box('parkGravel', mid, side * (f.curbM + COPING_W / 2), yTop + COPING_H, length, COPING_H, COPING_W, pitch);
    piece.box('parkRock', mid, side * (f.curbM + PARAPET_W / 2), (t0 + t1) / 2, railLength, PARAPET_H, PARAPET_W, railPitch);
  }
}

function rampPieces(frame: Frame, side: -1 | 1): OverpassPiece[] {
  const { f } = frame;
  const marks = stationsOf(f.halfM);
  return marks.slice(1).map((d1, k) => {
    const [s0, s1] = [side * marks[k]!, side * d1].sort((a, b) => a - b) as [number, number];
    const piece = new PieceBuilder(frame);
    piece.strip('pilotAsphaltTile', s0, s1, 0, 2 * f.curbM, TOP_LIFT);
    paintOf(piece, frame, s0, s1);
    sidesOf(piece, f, s0, s1);
    return piece.done();
  });
}

function deckPiece(frame: Frame): OverpassPiece {
  const { f } = frame;
  const piece = new PieceBuilder(frame);
  const half = f.halfM, face = half, reach = face + PILASTER_M, wide = f.curbM + SLAB_OVERHANG_M, crest = FLYOVER_CREST_M;
  piece.strip('pilotAsphaltTile', -half, half, 0, 2 * f.curbM, TOP_LIFT);
  paintOf(piece, frame, -half, half);
  const slabDepth = FLYOVER_CREST_M - FLYOVER_CLEARANCE_M;
  piece.box('parkRock', 0, 0, crest, 2 * reach + OVERLAP_M, slabDepth, 2 * wide, 0);
  for (const side of [-1, 1]) {
    piece.box('parkRock', 0, side * (f.curbM + PARAPET_W / 2), crest + TOP_LIFT + COPING_H + PARAPET_H, 2 * half, PARAPET_H, PARAPET_W, 0);
    piece.box('parkGravel', 0, side * (f.curbM + COPING_W / 2), crest + TOP_LIFT + COPING_H, 2 * half, COPING_H, COPING_W, 0);
    piece.box('parkGravel', 0, side * (wide + DRIP_M / 2), FLYOVER_CLEARANCE_M + DRIP_M, 2 * half, DRIP_M, DRIP_M, 0);
  }
  for (const end of [-1, 1]) {
    piece.box('parkRock', end * (reach + ABUTMENT_M / 2), 0, crest - TOP_LIFT, ABUTMENT_M, crest - TOP_LIFT - FOOT_Y, 2 * wide, 0);
    for (const lateral of [-f.curbM + PILASTER_W, 0, f.curbM - PILASTER_W]) {
      piece.box('parkGravel', end * (face + PILASTER_M / 2), lateral, FLYOVER_CLEARANCE_M, PILASTER_M, FLYOVER_CLEARANCE_M - FOOT_Y, PILASTER_W, 0);
    }
  }
  return piece.done();
}

export function overpassTile(f: StreetFlyover): readonly OverpassPiece[] {
  const frame = frameOf(f);
  return [deckPiece(frame), ...rampPieces(frame, -1), ...rampPieces(frame, 1)];
}

export function overpassTriangles(pieces: readonly OverpassPiece[]): number {
  return pieces.reduce((sum, piece) => sum + piece.boxes.length * BOX_TRIANGLES + piece.polys.length * 2, 0);
}

export function overpassGeometry(pieces: readonly OverpassPiece[], origin: DistrictPoint): ReadonlyMap<OverpassMaterial, THREE.BufferGeometry> {
  const batches = new Map<OverpassMaterial, { vertices: number[]; normals: number[]; uv: number[]; indices: number[] }>();
  const edge = new THREE.Vector3(), other = new THREE.Vector3(), normal = new THREE.Vector3();
  for (const { polys } of pieces) for (const { material, points } of polys) {
    const batch = batches.get(material) ?? { vertices: [], normals: [], uv: [], indices: [] };
    batches.set(material, batch);
    const [a, b, c] = points as readonly [Vertex, Vertex, Vertex, Vertex];
    normal.crossVectors(edge.set(b.x - a.x, b.y - a.y, b.z - a.z), other.set(c.x - a.x, c.y - a.y, c.z - a.z));
    if (normal.lengthSq() < 1e-12) continue;
    normal.normalize();
    const flip = normal.y < 0;
    if (flip) normal.negate();
    const tile = PILOT_TILE_M[material] ?? 1;
    const start = batch.vertices.length / 3;
    for (const { x, y, z } of points) {
      batch.vertices.push(x - origin.x, y, z - origin.z);
      batch.normals.push(normal.x, normal.y, normal.z);
      batch.uv.push(x / tile, z / tile);
    }
    batch.indices.push(start, start + (flip ? 2 : 1), start + (flip ? 1 : 2), start, start + (flip ? 3 : 2), start + (flip ? 2 : 3));
  }
  return new Map([...batches].filter(([, batch]) => batch.indices.length > 0).map(([material, batch]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.vertices, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(batch.normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(batch.uv, 2));
    geometry.setIndex(batch.indices);
    return [material, geometry];
  }));
}

export function drawOverpass(bk: Buckets, piece: OverpassPiece, origin: DistrictPoint): void {
  for (const box of piece.boxes) bk.tiltedBox(box.material, box.x - origin.x, box.y, box.z - origin.z, box.length, box.height, box.width, box.yaw, box.pitch);
}
