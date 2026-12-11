import * as THREE from 'three';
import { Pt3, SIDES, StylizedRigSpec, StylizedWheelSlot } from '../types';
import { loftSurface, mergeAll, orientLoft } from '../kit';
import { Cabin, cabinFor, cabinSideAnchor, roofMap } from '../loft/cabin';
import { Hull, hullFor, hullTop, hullX } from '../loft/hull';
import { LiftMap, faceMap } from '../loft/patches';
import { FRONT_PLATE_Y, PLATE_LIFT, PLATE_X, REAR_PLATE_Y, frontBumperMap, rearBumperMap } from './details';
import { ROOF_FRONT_Z, SCREEN_TOP_Z, SHOGUN_CABIN, SHOGUN_HULL } from './shape';

export const ATLAS_SIZE = 2048;

export interface AtlasCell {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const CELLS = {
  doorLeft: { x: 0, y: 0, w: 1024, h: 440 },
  doorRight: { x: 1024, y: 0, w: 1024, h: 440 },
  fenderLeft: { x: 0, y: 440, w: 512, h: 200 },
  fenderRight: { x: 512, y: 440, w: 512, h: 200 },
  hood: { x: 1024, y: 440, w: 1024, h: 460 },
  trunk: { x: 0, y: 640, w: 768, h: 268 },
  band: { x: 1024, y: 910, w: 1024, h: 150 },
  quarter: { x: 0, y: 920, w: 384, h: 192 },
  plate: { x: 384, y: 920, w: 512, h: 112 },
  rally: { x: 1024, y: 1070, w: 512, h: 120 },
} as const satisfies Record<string, AtlasCell>;

const LIFT = 0.006;
const GLASS_LIFT = 0.016;
const DOOR_Z: readonly [number, number] = [0.11, -1.275];
const DOOR_Y: readonly [number, number] = [0.37, 0.97];
const FENDER_Z: readonly [number, number] = [1.84, 1.24];
const FENDER_Y: readonly [number, number] = [0.715, 0.875];
const HOOD_Z: readonly [number, number] = [2.13, 1.67];
const HOOD_X = 0.47;
const RALLY_Z: readonly [number, number] = [1.645, 1.525];
const RALLY_X = 0.29;
const TRUNK_Y: readonly [number, number] = [0.70, 0.975];
const TRUNK_X = 0.40;
const BAND_X = 0.33;
const QUARTER_Z: readonly [number, number] = [-0.60, -0.95];
const QUARTER_Y: readonly [number, number] = [1.07, 1.25];

type PlateMap = (u: number, v: number) => Pt3;

function plate(cell: AtlasCell, map: PlateMap, target: readonly [number, number, number], rows: number = 18, cols: number = 40): THREE.BufferGeometry {
  const grid: Pt3[][] = [];
  const uvs: number[] = [];
  for (let i = 0; i <= rows; i++) {
    const v = i / rows;
    const row: Pt3[] = [];
    for (let j = 0; j <= cols; j++) {
      const u = j / cols;
      row.push(map(u, v));
      uvs.push((cell.x + u * cell.w) / ATLAS_SIZE, 1 - (cell.y + (1 - v) * cell.h) / ATLAS_SIZE);
    }
    grid.push(row);
  }
  const geo = loftSurface(grid);
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return orientLoft(geo, target, -1);
}

const lerp = ([a, b]: readonly [number, number], t: number): number => a + (b - a) * t;

/** Do lado direito o carro aponta para a direita da imagem, então o `u` corre ao contrário. */
function sideMap(h: Hull, side: number, zs: readonly [number, number], ys: readonly [number, number]): PlateMap {
  return (u, v) => {
    const z = lerp(zs, side > 0 ? u : 1 - u);
    const y = lerp(ys, v);
    return [side * (hullX(h, z, y) + LIFT), y, z];
  };
}

function faceCell(map: LiftMap, lift: number, ys: readonly [number, number], x0: number, x1: number): PlateMap {
  const m = map(lift);
  return (u, v) => m(lerp(ys, v), x0 + (x1 - x0) * u);
}

function addBody(parts: THREE.BufferGeometry[], h: Hull): void {
  const center = [0, 0.55, 0] as const;
  for (const side of SIDES) {
    parts.push(plate(side > 0 ? CELLS.doorLeft : CELLS.doorRight, sideMap(h, side, DOOR_Z, DOOR_Y), center, 18, 48));
    parts.push(plate(side > 0 ? CELLS.fenderLeft : CELLS.fenderRight, sideMap(h, side, FENDER_Z, FENDER_Y), center, 12, 28));
  }
  const onHood = (x0: number, x1: number, zs: readonly [number, number]): PlateMap => (u, v) => {
    const x = x0 + (x1 - x0) * u;
    const z = lerp(zs, v);
    return [x, hullTop(h, z, x) + LIFT, z];
  };
  parts.push(plate(CELLS.hood, onHood(-HOOD_X, HOOD_X, HOOD_Z), center, 20, 36));
  parts.push(plate(CELLS.rally, onHood(-RALLY_X, RALLY_X, RALLY_Z), center, 8, 18));
  parts.push(plate(CELLS.trunk, faceCell(faceMap(h, -1), LIFT, TRUNK_Y, TRUNK_X, -TRUNK_X), center, 18, 28));
  parts.push(plate(CELLS.plate, faceCell(frontBumperMap(h), PLATE_LIFT + 0.002, FRONT_PLATE_Y, -PLATE_X, PLATE_X), center, 4, 12));
  parts.push(plate(CELLS.plate, faceCell(rearBumperMap(h), PLATE_LIFT - 0.006, REAR_PLATE_Y, PLATE_X, -PLATE_X), center, 4, 12));
}

function addCabin(parts: THREE.BufferGeometry[], c: Cabin): void {
  const center = [0, 0.9, 0] as const;
  const roof = roofMap(c, 0.008);
  parts.push(plate(CELLS.band, (u, v) => roof(lerp([SCREEN_TOP_Z - 0.035, ROOF_FRONT_Z + 0.035], v), -BAND_X + 2 * BAND_X * u), center, 8, 28));
  for (const side of SIDES) {
    parts.push(plate(CELLS.quarter, (u, v) => {
      const [x, y, z] = cabinSideAnchor(c, lerp(QUARTER_Z, side > 0 ? u : 1 - u), lerp(QUARTER_Y, v));
      return [side * (x + GLASS_LIFT), y, z];
    }, center, 6, 12));
  }
}

/** Pintura de rally em atlas único: todas as placas seguem a lataria e os vidros. */
export function shogunLiveryGeometry(spec: StylizedRigSpec, slots: readonly StylizedWheelSlot[]): THREE.BufferGeometry {
  const h = hullFor(spec, slots, SHOGUN_HULL);
  const parts: THREE.BufferGeometry[] = [];
  addBody(parts, h);
  addCabin(parts, cabinFor(h, SHOGUN_CABIN));
  return mergeAll(parts);
}
