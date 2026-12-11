import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Pt, Pt3 } from '../types';
import { PartBin, polygonSpan } from '../kit';
import { WheelArch } from '../arches';
import { CapFrame, EndCap } from './cap';

const PLAN_STEPS = 16;
const FLANK_STEPS = 4;
const CREASE_DEG = 50;
const EMBED = -0.006;
const WALL_RISE = 0.2;
const ARC_DEG = [30, 60, 90] as const;

export interface BumperOptions {
  y0: number;
  y1: number;
  face: number;
  flank: number;
  topR: number;
  lip: number;
  gap: number;
  under: number;
  color: number;
}

interface Level {
  y: number;
  ox: number;
  oz: number;
}

interface Station {
  sign: number;
  plan: boolean;
  v: number;
}

/** Frame and cap of the bumper's outer face: patches placed on it follow the bumper, not the body. */
export function bumperSurface(frame: CapFrame, cap: EndCap, o: BumperOptions): { frame: CapFrame; cap: EndCap } {
  return { frame: { ...frame, shellX: frame.shellX + o.flank }, cap: { ...cap, tipZ: cap.tipZ + o.face } };
}

function levelsOf(o: BumperOptions): Level[] {
  const rad = (deg: number): number => (deg * Math.PI) / 180;
  const faceBottom = o.y0 + o.lip;
  return [
    { y: o.y1, ox: EMBED, oz: EMBED },
    ...ARC_DEG.map((a): Level => ({ y: o.y1 - o.topR * (1 - Math.cos(rad(a))), ox: o.flank * Math.sin(rad(a)), oz: o.face * Math.sin(rad(a)) })),
    { y: faceBottom, ox: o.flank, oz: o.face },
    ...ARC_DEG.map((a): Level => ({ y: faceBottom - o.lip * Math.sin(rad(a)), ox: o.flank - o.lip * (1 - Math.cos(rad(a))), oz: o.face - o.lip * (1 - Math.cos(rad(a))) })),
    { y: o.y0, ox: -o.under, oz: -o.under },
    { y: Math.min(o.y1 - 0.02, o.y0 + WALL_RISE), ox: -o.under, oz: -o.under },
  ];
}

function stationsOf(): Station[] {
  const half: Station[] = [];
  for (let i = 0; i <= PLAN_STEPS; i++) half.push({ sign: 1, plan: true, v: (Math.PI / 2) * (0.5 + 0.5 * Math.cos((Math.PI * i) / PLAN_STEPS)) });
  for (let k = 1; k <= FLANK_STEPS; k++) half.push({ sign: 1, plan: false, v: k / FLANK_STEPS });
  const left = half.slice(1).map((s): Station => ({ ...s, sign: -1 })).reverse();
  return [...left, ...half];
}

/** Where the bumper flank stops on this side: the arch edge nearest the cap at height y, minus the gap. */
function flankEnd(arch: WheelArch | undefined, dir: number, y: number, gap: number, fallback: number): number {
  if (!arch) return fallback;
  const span = polygonSpan(arch.outline.map(([z, h]): Pt => [h, z]), Math.min(y, arch.cy));
  if (!span) return dir * (Math.abs(arch.z) + arch.rx + gap);
  return dir > 0 ? span[1] + gap : span[0] - gap;
}

function toArray(points: readonly Pt3[]): number[] {
  return points.flatMap((p) => [p[0], p[1], p[2]]);
}

function faceDot(a: Pt3, b: Pt3, c: Pt3, dir: readonly [number, number, number]): number {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  return n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
}

function fan(ring: readonly Pt3[], outward: readonly [number, number, number]): number[] {
  const n = ring.length;
  const c: Pt3 = [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n, ring.reduce((s, p) => s + p[2], 0) / n];
  const flip = faceDot(c, ring[0], ring[1], outward) < 0;
  const out: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    out.push(...toArray(flip ? [c, b, a] : [c, a, b]));
  }
  return out;
}

function finish(positions: number[]): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return toCreasedNormals(geo, (CREASE_DEG * Math.PI) / 180);
}

/**
 * A black wrap bumper: a section swept along the plan of the end cap (same superellipse, so it never folds),
 * continued straight along the flank to the arch. The top edge is embedded in the body; the lower lip turns under
 * and closes on a shrunk contour.
 */
export function addBumper(bin: PartBin, frame: CapFrame, cap: EndCap, arches: readonly WheelArch[], o: BumperOptions): void {
  const levels = levelsOf(o);
  const stations = stationsOf();
  const exp = 2 / cap.power;
  const nearest = (side: number): WheelArch | undefined =>
    arches.filter((a) => a.side === side && a.z * cap.dir > 0).sort((a, b) => Math.abs(b.z) - Math.abs(a.z))[0];
  const archOf: Record<number, WheelArch | undefined> = { 1: nearest(1), [-1]: nearest(-1) };
  const grid: Pt3[][] = stations.map((s) =>
    levels.map((l): Pt3 => {
      const ax = frame.shellX + l.ox;
      if (s.plan) {
        const u = Math.pow(Math.cos(s.v), exp);
        const t = Math.pow(Math.sin(s.v), exp);
        return [s.sign * ax * u, l.y, cap.dir * (cap.startZ + (cap.tipZ + l.oz - cap.startZ) * t)];
      }
      const end = flankEnd(archOf[s.sign], cap.dir, l.y, o.gap, cap.dir * (cap.startZ + 0.1));
      return [s.sign * ax, l.y, cap.dir * cap.startZ + (end - cap.dir * cap.startZ) * s.v];
    }),
  );
  const mid = stations.findIndex((s) => s.plan && s.v === Math.PI / 2);
  const j = levels.findIndex((l) => l.ox === o.flank && l.oz === o.face && l.y === o.y0 + o.lip) - 1;
  const flip = faceDot(grid[mid][j], grid[mid + 1][j], grid[mid][j + 1], [0, 0, cap.dir]) < 0;
  const positions: number[] = [];
  for (let i = 0; i + 1 < grid.length; i++) {
    for (let k = 0; k + 1 < levels.length; k++) {
      const a = grid[i][k];
      const b = grid[i][k + 1];
      const c = grid[i + 1][k];
      const d = grid[i + 1][k + 1];
      positions.push(...toArray(flip ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
    }
  }
  positions.push(...fan(grid[0], [0, 0, -cap.dir]), ...fan(grid[grid.length - 1], [0, 0, -cap.dir]));
  bin.add(finish(positions), o.color);
}

/** A straight strip along the flank at `x`: `section` is [outward offset, y] points, first and last embedded in the body. */
export function addMolding(bin: PartBin, side: number, x: number, z0: number, z1: number, section: readonly Pt[], color: number): void {
  const row = (z: number): Pt3[] => section.map(([off, y]): Pt3 => [side * (x + off), y, z]);
  const rows = [row(z0), row(z1)];
  const probe = faceDot(rows[0][0], rows[1][0], rows[0][1], [side, 0, 0]) < 0;
  const positions: number[] = [];
  for (let k = 0; k + 1 < section.length; k++) {
    const [a, b, c, d] = [rows[0][k], rows[0][k + 1], rows[1][k], rows[1][k + 1]];
    positions.push(...toArray(probe ? [a, b, c, b, d, c] : [a, c, b, b, c, d]));
  }
  const dz = Math.sign(z1 - z0) || 1;
  positions.push(...fan(rows[0], [0, 0, -dz]), ...fan(rows[1], [0, 0, dz]));
  bin.add(finish(positions), color);
}
