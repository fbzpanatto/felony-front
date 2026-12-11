import { GREENERY } from '../../models/greenery';
import type { StreetPointCm } from '../../models/organic-street-network';
import { SQUARE_HUB_CM, SQUARE_PATH_CM, type CourtyardPlot } from '../../models/organic-street-pockets';
import { strictlyInside } from '../../models/organic-street-parcels';
import type { GraphicsService } from '../graphics.service';
import type { Buckets } from './buckets';
import { LAYER } from './geometry';
import { materializeOrganicDistrictNative } from './organic-district-native';
import { Lot } from './lot';
import { fountainGeo, fountainWater, nearPath, type Pt } from './park-kit';
import { GROUND, bench, lamp, lampToward, squareHash, type Frame } from './squares';

export interface StreetSquareSite {
  readonly faceOuter: readonly StreetPointCm[];
  readonly hub: StreetPointCm;
  readonly gates: readonly StreetPointCm[];
  readonly roll: number;
  readonly courtyard?: boolean;
  readonly localStreet?: boolean;
  readonly plots?: readonly CourtyardPlot[];
}

type Path = readonly [Pt, Pt];
type Origin = { readonly x: number; readonly z: number };

const PATH_W = SQUARE_PATH_CM / 100;
const HUB = SQUARE_HUB_CM / 100;
const PATH_STEP = 0.015;
const HUB_STEP = 0.03;
const TREE_GRID = 9;
const TREE_JITTER = 3;
const MAX_TREES = 12;
const TREE_EDGE_CM = 500;
const ROLL_STRIDE = 4096;
const S_JITTER_X = 100, S_JITTER_Z = 200, S_ORDER = 300, S_LOOK = 400;

function ringAround(x: number, z: number, size: number): StreetPointCm[] {
  const h = size / 2;
  return [{ x: x - h, z: z - h }, { x: x + h, z: z - h }, { x: x + h, z: z + h }, { x: x - h, z: z + h }];
}

function drawPaths(bk: Buckets, hub: Pt, paths: readonly Path[], courtyard: boolean): void {
  bk.in(LAYER.piso, () => {
    for (const [, [gx, gz]] of paths) {
      const dx = gx - hub[0], dz = gz - hub[1];
      bk.quad('sidewalk', hub[0] + dx / 2, GROUND + PATH_STEP, hub[1] + dz / 2, Math.hypot(dx, dz), PATH_W, Math.atan2(-dz, dx));
    }
    bk.quad('sidewalk', hub[0], GROUND + HUB_STEP, hub[1], HUB, HUB);
  });
  if (courtyard) return;
  bk.in(LAYER.mobiliario, () => {
    bk.geo('marble', fountainGeo(), hub[0], GROUND + 0.04, hub[1], 2, 1.6, 2, 0);
    bk.geo('parkWater', fountainWater(), hub[0], GROUND + 0.04, hub[1], 2, 1.6, 2, 0);
  });
  bk.solid(hub[0], hub[1], 2, 2);
}

function drawFurniture(bk: Buckets, gfx: GraphicsService, f: Frame, paths: readonly Path[]): void {
  const free = (u: number, v: number, reach: number): boolean => !paths.some(path => nearPath(f.cx + u, f.cz + v, path, reach));
  const lot = new Lot(f.cx, f.cz, HUB * 3, HUB * 3, [0, 0], 0, false, true);
  const corner = HUB / 2 + 1.2;
  for (const u of [-corner, corner]) {
    for (const v of [-corner, corner]) {
      if (!free(u, v, PATH_W / 2 + 0.8)) continue;
      const [dx, dz] = lampToward(f, u, v);
      lamp(bk, gfx, f.cx + u, f.cz + v, dx, dz);
    }
  }
  const side = HUB / 2 + 0.9;
  for (const v of [-side, side]) {
    for (const u of [-2.6, 2.6]) if (free(u, v, PATH_W / 2 + 1)) bench(bk, lot, f, u, v, -Math.sign(v));
  }
}

function treeSpots(site: StreetSquareSite, origin: Origin, hub: Pt, paths: readonly Path[], roll: (salt: number) => number): Pt[] {
  const xs = site.faceOuter.map(p => p.x / 100 - origin.x), zs = site.faceOuter.map(p => p.z / 100 - origin.z);
  const [hx, hz] = hub;
  const spots: { readonly at: Pt; readonly order: number }[] = [];
  for (let i = Math.ceil((Math.min(...xs) - hx) / TREE_GRID); i <= Math.floor((Math.max(...xs) - hx) / TREE_GRID); i++) {
    for (let j = Math.ceil((Math.min(...zs) - hz) / TREE_GRID); j <= Math.floor((Math.max(...zs) - hz) / TREE_GRID); j++) {
      const salt = (i + 64) * 131 + j + 64;
      const x = hx + i * TREE_GRID + (roll(S_JITTER_X + salt) - 0.5) * TREE_JITTER, z = hz + j * TREE_GRID + (roll(S_JITTER_Z + salt) - 0.5) * TREE_JITTER;
      if (Math.max(Math.abs(x - hx), Math.abs(z - hz)) < HUB / 2 + 2.5) continue;
      if (paths.some(path => nearPath(x, z, path, PATH_W / 2 + 2))) continue;
      if (!strictlyInside(ringAround((x + origin.x) * 100, (z + origin.z) * 100, TREE_EDGE_CM), site.faceOuter)) continue;
      spots.push({ at: [x, z], order: roll(S_ORDER + salt) });
    }
  }
  return spots.sort((a, b) => a.order - b.order).slice(0, MAX_TREES).map(spot => spot.at);
}

function drawTrees(bk: Buckets, spots: readonly Pt[], roll: (salt: number) => number): void {
  if (!GREENERY) return;
  spots.forEach(([x, z], k) => {
    const h = roll(S_LOOK + k);
    bk.tree(Math.floor(h * 3), x, GROUND + 0.02, z, 2.1 + h * 0.5, 2.5 + h * 0.8, 2.5 + h * 0.6, h * Math.PI * 2);
    bk.solid(x, z, 0.25, 0.25);
  });
}

function drawGardenKiosk(bk: Buckets, x: number, z: number, yaw: number): { x: number; z: number } {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const box = (material: string, u: number, v: number, y: number, w: number, h: number, d: number): void => {
    bk.box(material, x + cos * u + sin * v, GROUND + y, z - sin * u + cos * v, w, h, d, yaw);
  };
  box('shopCream', 0, 0, 1.4, 6.4, 2.8, 5.6);
  box('shopRoof', 0, 0.22, 2.93, 7, 0.26, 6.5);
  box('shopWood', 0, 2.84, 1.58, 4.9, 1.55, 0.12);
  box('shopGlass', -0.7, 2.92, 1.68, 2.85, 1.12, 0.08);
  box('houseDoor', 1.55, 2.92, 1.02, 0.94, 2.04, 0.08);
  box('shopWood', -0.7, 3.15, 1.05, 3, 0.14, 0.65);
  box('shopRoof', 0, 3.52, 2.53, 5.4, 0.18, 1.6);
  bk.solids.push({ x, z, hw: 3.2, hd: 2.8, yaw });
  return { x: x + sin * 2.96 + cos * 1.55, z: z + cos * 2.96 - sin * 1.55 };
}

function drawCourtyardHouse(bk: Buckets, x: number, z: number, yaw: number, seed: number,
  certifyBuildings: (start: number) => void): Pt | null {
  const placed = materializeOrganicDistrictNative('residential', seed, { x, y: GROUND, z, yaw });
  if (!placed?.frontage) return null;
  for (const part of placed.parts) bk.addOwnedPart(part);
  const start = bk.solids.length;
  bk.solids.push(...placed.oriented);
  if (placed.firstBuildingCollider !== undefined) certifyBuildings(start + placed.firstBuildingCollider);
  return [placed.frontage.point.x, placed.frontage.point.z];
}

function drawCourtyardPlots(bk: Buckets, plots: readonly CourtyardPlot[], origin: Origin,
  certifyBuildings: (start: number) => void): void {
  plots.forEach(({ center, path, yaw }, index) => {
    const x = center.x / 100 - origin.x, z = center.z / 100 - origin.z;
    const start = bk.solids.length;
    const kiosk = index === 1 ? drawGardenKiosk(bk, x, z, yaw) : null;
    if (kiosk) certifyBuildings(start);
    const entry = kiosk ? [kiosk.x, kiosk.z] as const : drawCourtyardHouse(bk, x, z, yaw, index, certifyBuildings);
    if (!entry) return;
    const [frontX, frontZ] = entry;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const reach = (path.x / 100 - origin.x - frontX) * sin + (path.z / 100 - origin.z - frontZ) * cos;
    const garden = Math.sin(yaw) * 6.8, gardenZ = Math.cos(yaw) * 6.8;
    bk.in(LAYER.piso, () => {
      bk.quad('sidewalk', frontX + sin * reach / 2, GROUND + PATH_STEP + 0.004,
        frontZ + cos * reach / 2, 1.8, reach, yaw);
      for (const side of [-1, 1]) {
        bk.quad('parkGravel', x + garden + cos * 4.2 * side, GROUND + PATH_STEP,
          z + gardenZ - sin * 4.2 * side, 4.8, 4, yaw);
      }
    });
    if (GREENERY) {
      for (const side of [-1, 1]) {
        bk.bush(index % 3, x + garden + cos * 4.2 * side, GROUND + 0.04,
          z + gardenZ - sin * 4.2 * side, 1.2, 1, 1.2, yaw);
      }
    }
  });
}

export function buildStreetSquare(bk: Buckets, gfx: GraphicsService, site: StreetSquareSite, origin: Origin,
  certifyBuildings: (start: number) => void): void {
  const hub: Pt = [site.hub.x / 100 - origin.x, site.hub.z / 100 - origin.z];
  const toLocal = (p: StreetPointCm): Pt => [p.x / 100 - origin.x, p.z / 100 - origin.z];
  const paths = site.gates.map((gate): Path => [hub, toLocal(gate)]);
  const roll = (salt: number): number => squareHash(site.roll % ROLL_STRIDE, Math.floor(site.roll / ROLL_STRIDE), 0, salt);
  if (site.localStreet) {
    drawCourtyardPlots(bk, site.plots ?? [], origin, certifyBuildings);
    return;
  }
  drawPaths(bk, hub, paths, !!site.courtyard);
  if (site.courtyard) {
    drawCourtyardPlots(bk, site.plots ?? [], origin, certifyBuildings);
    const lot = new Lot(hub[0], hub[1], HUB, HUB, [0, 0], 0, false, true);
    for (const side of [-1, 1]) {
      const z = side * (HUB / 2 - 1);
      if (!paths.some(path => nearPath(hub[0], hub[1] + z, path, PATH_W / 2 + 1))) {
        bench(bk, lot, { cx: hub[0], cz: hub[1], alongX: true }, 0, z, -side);
      }
    }
    return;
  }
  drawFurniture(bk, gfx, { cx: hub[0], cz: hub[1], alongX: true }, paths);
  drawTrees(bk, treeSpots(site, origin, hub, paths, roll), roll);
}
