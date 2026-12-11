import { BoxGeometry, Matrix4, Quaternion, Vector3, type BufferGeometry } from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import type { DistrictPoint } from '../../models/organic-district-geometry';
import type { StreetPlacement } from '../../models/organic-street-parcels';
import { nearestOnPaths, type PathHit, type StreetLaneGraph } from '../traffic/street/lane-graph';
import type { Buckets } from './buckets';
import { CENTRAL_OFFICE_CHAMFER, CENTRAL_OFFICE_FLOORS, CENTRAL_OFFICE_RECT } from './central-office';
import { LAYER } from './geometry';
import { buildUnit } from './shophouse';
import { LATIN } from './styles/latin';

export interface StreetCentralOffice {
  readonly placementId: string;
  readonly target: DistrictPoint;
}

const LOT_MARGIN = 0.16;
const BOX = new BoxGeometry();

export function selectStreetCentralOffice(
  placements: readonly StreetPlacement[], spawn: DistrictPoint, lanes: StreetLaneGraph,
): StreetCentralOffice | null {
  let best: StreetCentralOffice | null = null;
  let bestDistance = Infinity;
  for (const placement of placements) {
    if (placement.halfWidthCm < 900 || placement.halfDepthCm < 760
      || !/\/(office|tower|setbackTower)\/\d+$/.test(placement.recipeId)) continue;
    const front = placement.halfDepthCm / 100 + 1;
    const x = placement.xCm / 100 + Math.sin(placement.yaw) * front;
    const z = placement.zCm / 100 + Math.cos(placement.yaw) * front;
    const distance = Math.hypot(x - spawn.x, z - spawn.z);
    if (distance > bestDistance || distance === bestDistance && best && placement.id >= best.placementId) continue;
    const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
    if (!nearestOnPaths(lanes, x, z, true, 18, 0, 0, hit)) continue;
    const path = lanes.paths[hit.path];
    const segment = hit.seg;
    const step = hit.s - path.cum[segment];
    best = { placementId: placement.id, target: {
      x: path.xs[segment] + step * path.fx[segment],
      z: path.zs[segment] + step * path.fz[segment],
    } };
    bestDistance = distance;
  }
  return best;
}

export function drawStreetCentralOffice(bk: Buckets, placement: StreetPlacement, origin: DistrictPoint): void {
  const { yaw } = placement;
  const x = placement.xCm / 100 - origin.x, z = placement.zCm / 100 - origin.z;
  const halfWidth = placement.halfWidthCm / 100 - LOT_MARGIN, halfDepth = placement.halfDepthCm / 100 - LOT_MARGIN;
  const scaleX = 2 * halfWidth / CENTRAL_OFFICE_RECT.sx, scaleZ = 2 * halfDepth / CENTRAL_OFFICE_RECT.sz;
  const site = new Matrix4().makeRotationY(yaw)
    .scale(new Vector3(scaleX, 1, scaleZ)).setPosition(x, SIDEWALK_H, z);
  const axis = new Vector3(0, 1, 0);
  const place = (key: string, geometry: BufferGeometry, u: number, y: number, v: number, w: number, h: number, d: number, ry: number): void =>
    bk.add(key, geometry, new Matrix4().compose(new Vector3(u, y, v),
      new Quaternion().setFromAxisAngle(axis, ry), new Vector3(w, h, d)).premultiply(site));
  bk.in(LAYER.construcao, () => buildUnit({
    proceduralOnly: true,
    box: (key, u, y, v, w, h, d) => place(key, BOX, u, y, v, w, h, d, 0),
    geo: place,
  }, { type: 'office', zone: placement.zone, rect: CENTRAL_OFFICE_RECT, floors: CENTRAL_OFFICE_FLOORS, centralOfficePilot: true },
  true, 1, placement.seed, true, true, true, LATIN));

  const cutW = CENTRAL_OFFICE_CHAMFER * scaleX, cutD = CENTRAL_OFFICE_CHAMFER * scaleZ;
  const solid = (minX: number, maxX: number, minZ: number, maxZ: number): void => {
    const u = (minX + maxX) / 2, v = (minZ + maxZ) / 2;
    bk.solids.push({ x: x + Math.cos(yaw) * u + Math.sin(yaw) * v, z: z - Math.sin(yaw) * u + Math.cos(yaw) * v,
      hw: (maxX - minX) / 2, hd: (maxZ - minZ) / 2, yaw });
  };
  solid(-halfWidth, halfWidth, -halfDepth, halfDepth - cutD);
  for (let i = 0; i < 8; i++) {
    const from = i / 8, to = (i + 1) / 8;
    solid(-halfWidth, halfWidth - to * cutW, halfDepth - cutD + from * cutD, halfDepth - cutD + to * cutD);
  }
}
