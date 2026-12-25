import * as THREE from 'three';
import { bindSceneInk } from '../../graphics/anime-light';
import type { CircuitGround } from './circuit-ground';
import { CircuitStrip } from './circuit-strip';
import { brakeBoards, catchMesh, circuitBanners } from './circuit-livery';
import type { CircuitRoute } from './circuit-track';
import { sectorPanels } from '../sector-boards';
import { LAP_SECTORS } from '../sectors';

const HEIGHT = 1.04;
const THICK = .32;
const FENCE = 3.12;
const POST_EVERY = 5.5;
const BRAKING = [
  [330, 'right'], [1400, 'right'], [2010, 'left'], [2320, 'left'],
  [2730, 'left'], [3240, 'right'],
] as const;

type Point = { x: number; z: number; y: number; top: number; nx: number; nz: number; s: number; i: number };
type Side = 'left' | 'right';
type Run = { points: Point[]; side: Side };

function level(run: Run, closed: boolean): Run {
  const { points, side } = run, n = points.length - 1;
  const dir = side === 'left' ? 1 : -1;
  const at = (i: number) => points[closed ? (i + n) % n : THREE.MathUtils.clamp(i, 0, n)];
  for (const [k, p] of points.entries()) {
    const a = at(k - 1), b = at(k + 1);
    const dx = b.x - a.x, dz = b.z - a.z;
    const normal = dir / Math.hypot(dx, dz);
    p.nx = dz * normal;
    p.nz = -dx * normal;
    let y = 0, total = 0;
    for (let d = -7; d <= 7; d++) {
      const weight = 8 - Math.abs(d);
      y += at(k + d).y * weight;
      total += weight;
    }
    p.top = Math.max(p.y - .33, y / total);
    if (k) p.s = points[k - 1].s + Math.hypot(p.x - a.x, p.z - a.z);
  }
  return run;
}

function runs(route: CircuitRoute, ground: CircuitGround) {
  const { track, pack } = route, n = track.segments, result: Run[] = [];
  for (const side of ['left', 'right'] as const) {
    const offsets = pack.track.walls[side], gap = offsets.indexOf(null);
    const sign = side === 'left' ? 1 : -1;
    let points: Point[] = [];
    for (let k = 0; k <= n; k++) {
      const i = (Math.max(gap, 0) + k) % n;
      const offset = offsets[i];
      if (offset === null) {
        if (points.length > 1) result.push(level({ points, side }, false));
        points = [];
        continue;
      }
      const [x, z] = track.point(i, sign * offset);
      const y = ground.height(x, z);
      points.push({ x, z, y, top: y, nx: 0, nz: 0, s: 0, i });
    }
    if (points.length > 1) result.push(level({ points, side }, true));
  }
  return result;
}

function vertex(strip: CircuitStrip, p: Point, d: number, h: number, tint: number, u = 0, v = 0) {
  strip.point(p.x + d * p.nx, p.top + h, p.z + d * p.nz, tint, u, v);
}

const beam = [
  [.105, .12, 0x34485a], [0, .20, 0x98afbf], [0, .27, 0xe0edf1],
  [.085, .36, 0x52667d], [0, .45, 0xa1b8c9], [0, .52, 0xe8f2f1],
  [.085, .61, 0x44596f], [0, .70, 0xa0b7c7], [0, .77, 0xe8f2f1],
  [.085, .86, 0x526881], [0, .95, 0xbccbd7], [0, HEIGHT, 0xf0f6f1],
] as const;

function walls(list: Run[], solid: THREE.Material, step: number) {
  const base = new CircuitStrip(), ads = new CircuitStrip(), steel = new CircuitStrip();
  for (const { points, side } of list) {
    const left = side === 'left';
    base.begin();
    for (const p of points) {
      const foot = Math.min(-.52, p.y - p.top - .48);
      vertex(base, p, .13, foot, 0x354458);
      vertex(base, p, .13, .09, 0x718192);
      vertex(base, p, .13, HEIGHT, 0xe4eaed);
      vertex(base, p, THICK, HEIGHT, 0xf3f2e7);
      vertex(base, p, THICK, foot, 0x717986);
    }
    base.end(5, left);
    for (let k = 1; k < points.length; k++) {
      const a = points[k - 1], b = points[k];
      const station = a.i * step;
      const concrete = station < 340 || station > 3800 || (station > 830 && station < 1390)
        || (station > 2920 && station < 3270) || (station > 1640 && station < 1880);
      if (concrete) {
        ads.begin();
        for (const p of [a, b]) {
          const u = (left ? 1 : -1) * p.s / 25.6;
          vertex(ads, p, 0, .15, 0xffffff, u, 0);
          vertex(ads, p, 0, .95, 0xffffff, u, 1);
        }
        ads.end(2, left);
      } else {
        steel.begin();
        for (const p of [a, b]) for (const [d, h, color] of beam) vertex(steel, p, d, h, color);
        steel.end(beam.length, left);
      }
    }
    for (const p of [points[0], points[points.length - 1]]) {
      base.begin();
      for (const d of [0, THICK]) {
        vertex(base, p, d, -.5, 0x37424b);
        vertex(base, p, d, HEIGHT, 0xfac52a);
      }
      base.end(2);
    }
  }
  const concrete = base.mesh(solid, 'Safety walls');
  concrete.castShadow = true;
  return [concrete, steel.mesh(solid, 'Guardrails'), ads.mesh(circuitBanners(), 'Interlagos panels')];
}

function post(strip: CircuitStrip, p: Point) {
  const shape = [[.16, HEIGHT], [.16, HEIGHT + FENCE - .55], [-.19, HEIGHT + FENCE + .04]];
  for (let j = 1; j < shape.length; j++) {
    strip.begin();
    for (const [u, v] of [[-1,-1], [1,-1], [1,1], [-1,1], [-1,-1]]) {
      for (const [d, h] of [shape[j - 1], shape[j]]) {
        const depth = d + .042 * u, along = .042 * v;
        strip.point(p.x + depth * p.nx - along * p.nz, p.top + h, p.z + depth * p.nz + along * p.nx,
          u === 1 ? 0x334656 : 0x637883);
      }
    }
    strip.end(2);
  }
}

function fence(list: Run[], solid: THREE.Material) {
  const sheet = new CircuitStrip(), frame = new CircuitStrip();
  for (const { points, side } of list) {
    sheet.begin();
    frame.begin();
    for (const p of points) {
      const height = HEIGHT + FENCE;
      vertex(sheet, p, .16, HEIGHT, 0xffffff, p.s, 0);
      vertex(sheet, p, .16, height - .55, 0xffffff, p.s, FENCE - .55);
      vertex(sheet, p, -.17, height, 0xffffff, p.s, FENCE);
      vertex(frame, p, -.17, height, 0x314252);
      vertex(frame, p, -.17, height + .054, 0x8fa9b2);
    }
    sheet.end(3, side === 'left');
    frame.end(2, side === 'left');
    let next = 0;
    for (const p of points) {
      if (p.s < next) continue;
      post(frame, p);
      next += POST_EVERY;
    }
    post(frame, points[points.length - 1]);
  }
  return [frame.mesh(solid, 'Fence posts'), sheet.mesh(catchMesh(), 'Catch fencing')];
}

/** A board on the front of the wall at `station`, showing third `slot` of its sheet. */
function hang(boards: CircuitStrip, list: Run[], side: Side, index: number, slot: number, width: number, low: number, high: number) {
  const p = list.find(r => r.side === side && r.points.some(q => q.i === index))?.points.find(q => q.i === index);
  if (!p) return;
  boards.begin();
  for (const d of [.14 - width, .14]) {
    const u = (slot + ((d < 0) === (side === 'left') ? 1 : 0)) / 3;
    vertex(boards, p, d, low, 0xffffff, u, 0);
    vertex(boards, p, d, high, 0xffffff, u, 1);
  }
  boards.end(2);
}

function markers(list: Run[], route: CircuitRoute) {
  const boards = new CircuitStrip(), sectors = new CircuitStrip();
  const { step } = route.pack.track;
  for (const [corner, side] of BRAKING) {
    for (const [slot, distance] of [150, 100, 50].entries()) {
      hang(boards, list, side, Math.round((corner - distance) / step), slot, 1.75, 2.02, 3.31);
    }
  }
  for (const [slot, end] of LAP_SECTORS.entries()) for (const side of ['left', 'right'] as const) {
    hang(sectors, list, side, Math.round(end / step), slot, 3.6, 2.02, 3.37);
  }
  return [boards.mesh(brakeBoards(), 'Braking markers'), sectors.mesh(sectorPanels(), 'Placas de setor')];
}

export function circuitWalls(route: CircuitRoute, ground: CircuitGround): THREE.Group {
  const list = runs(route, ground), group = new THREE.Group();
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .76, side: THREE.DoubleSide });
  solid.onBeforeCompile = shader => bindSceneInk(shader);
  group.add(...walls(list, solid, route.pack.track.step), ...fence(list, solid), ...markers(list, route));
  return group;
}
