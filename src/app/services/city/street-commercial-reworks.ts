import { Matrix4, Vector3 } from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import type { DistrictPoint } from '../../models/organic-district-geometry';
import type { StreetPlacement } from '../../models/organic-street-parcels';
import { nearestOnPaths, type PathHit, type StreetLaneGraph } from '../traffic/street/lane-graph';
import type { Buckets } from './buckets';
import { COMMERCIAL_REWORKS, commercialReworkMeshes, type CommercialModel } from './commercial-reworks';
import { LAYER } from './geometry';
import { materializeOrganicDistrictNative } from './organic-district-native';

interface CommercialVariant {
  readonly name: string;
  readonly model: CommercialModel;
  readonly architectural: boolean;
}

export interface StreetCommercialRework extends CommercialVariant {
  readonly placementId: string;
  readonly target: DistrictPoint;
}

const VARIANTS: readonly CommercialVariant[] = [
  { model: 'hotel', architectural: false, name: 'Hotel Vila' },
  { model: 'hotel', architectural: true, name: 'Hotel Vila · Art déco' },
  { model: 'tower', architectural: false, name: 'Edifício Mirante' },
  { model: 'tower', architectural: true, name: 'Edifício Mirante · Modernista' },
  { model: 'mall', architectural: false, name: 'Galeria Vila' },
  { model: 'mall', architectural: true, name: 'Galeria Vila · Industrial' },
];

const COMPATIBLE_TYPES: Readonly<Record<CommercialModel, readonly string[]>> = {
  hotel: ['hotel', 'office', 'setbackTower'],
  tower: ['tower', 'setbackTower', 'office'],
  mall: ['mall', 'shoppingParade', 'supermarket', 'warehouse'],
};

function approach(placement: StreetPlacement, lanes: StreetLaneGraph): DistrictPoint | null {
  const front = placement.halfDepthCm / 100 + 1;
  const x = placement.xCm / 100 + Math.sin(placement.yaw) * front;
  const z = placement.zCm / 100 + Math.cos(placement.yaw) * front;
  const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
  if (!nearestOnPaths(lanes, x, z, true, 18, 0, 0, hit)) return null;
  const path = lanes.paths[hit.path], step = hit.s - path.cum[hit.seg];
  return { x: path.xs[hit.seg] + step * path.fx[hit.seg], z: path.zs[hit.seg] + step * path.fz[hit.seg] };
}

export function selectStreetCommercialReworks(
  placements: readonly StreetPlacement[], spawn: DistrictPoint, lanes: StreetLaneGraph, centralId?: string,
): readonly StreetCommercialRework[] {
  const occupied = new Set([centralId]);
  const selection: StreetCommercialRework[] = [];
  const candidates = placements.flatMap(placement => {
    const [, type, floors] = /\/([A-Za-z]+)\/(\d+)$/.exec(placement.recipeId) ?? [];
    if (!type || placement.zone !== 'commercial' && placement.zone !== 'downtown') return [];
    return [{ placement, type, floors: Number(floors), distance: Math.hypot(placement.xCm / 100 - spawn.x, placement.zCm / 100 - spawn.z) }];
  });
  for (const variant of VARIANTS) {
    const { model, architectural } = variant;
    const plan = COMMERCIAL_REWORKS[model], types = COMPATIBLE_TYPES[model];
    const nearby = candidates.filter(({ placement, type, floors }) => !occupied.has(placement.id)
      && types.includes(type) && floors >= plan.floors - (model === 'tower' ? 0 : 1)
      && placement.halfWidthCm >= plan.rect.sx * 33 && placement.halfDepthCm >= plan.rect.sz * 33);
    nearby.sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type) || a.distance - b.distance
      || a.placement.id.localeCompare(b.placement.id));
    const mesh = commercialReworkMeshes(model, architectural);
    const triangles = [...mesh.values()].reduce((total, geometry) => total + geometry.getIndex()!.count / 3, 0);
    for (const { placement } of nearby) {
      const target = approach(placement, lanes);
      if (!target) continue;
      const original = materializeOrganicDistrictNative(placement.use, placement.seed);
      if (!original || original.parts.length < mesh.size) continue;
      const budget = original.parts.reduce((total, { geo }) => total + geo.getIndex()!.count / 3, 0);
      if (triangles > budget) continue;
      occupied.add(placement.id);
      selection.push({ ...variant, placementId: placement.id, target });
      break;
    }
  }
  return selection;
}

export function drawStreetCommercialRework(
  bk: Buckets, placement: StreetPlacement, origin: DistrictPoint, { model, architectural }: StreetCommercialRework,
): void {
  const { yaw } = placement;
  const x = placement.xCm / 100 - origin.x, z = placement.zCm / 100 - origin.z;
  const footprint = COMMERCIAL_REWORKS[model].rect;
  const meshes = commercialReworkMeshes(model, architectural);
  let extentX = footprint.sx / 2, extentZ = footprint.sz / 2;
  for (const geometry of meshes.values()) {
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    extentX = Math.max(extentX, -min.x, max.x);
    extentZ = Math.max(extentZ, -min.z, max.z);
  }
  const scaleX = (placement.halfWidthCm / 100 - 0.12) / extentX;
  const scaleZ = (placement.halfDepthCm / 100 - 0.12) / extentZ;
  const transform = new Matrix4().makeRotationY(yaw).scale(new Vector3(scaleX, 1, scaleZ)).setPosition(x, SIDEWALK_H, z);
  bk.in(LAYER.construcao, () => {
    for (const [material, geometry] of meshes) bk.add(material, geometry, transform);
  });
  bk.solids.push({ x, z, hw: footprint.sx * scaleX / 2, hd: footprint.sz * scaleZ / 2, yaw });
}
