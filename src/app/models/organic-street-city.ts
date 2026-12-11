import { districtCellBounds, districtCellsFor, freezeDistrict, intersects } from './organic-district-geometry';
import type { NativeParcelMeasure } from './organic-district-parcels';
import { buildStreetGeometry, validateStreetGeometry, type StreetGeometry } from './organic-street-geometry';
import { generateStreetNetwork, validateStreetNetwork, type StreetBorderContract, type StreetNetwork } from './organic-street-network';
import type { StreetPocket } from './organic-street-pockets';
import { buildStreetParcels, validateStreetParcels, type StreetCollider, type StreetParcels } from './organic-street-parcels';
import type { RegionCoord } from './regional-plan';

export type StreetLandmarkKind = 'central' | 'football' | 'ibirapuera' | 'formal' | 'lake';

export interface StreetLandmark {
  readonly id: string;
  readonly kind: StreetLandmarkKind;
  readonly xCm: number;
  readonly zCm: number;
  readonly sizeCm: number;
  readonly ci: number;
  readonly cj: number;
  readonly qi: number;
}

export interface StreetCity {
  readonly network: StreetNetwork;
  readonly geometry: StreetGeometry;
  readonly parcels: StreetParcels;
  readonly landmarks: readonly StreetLandmark[];
  readonly pockets: readonly StreetPocket[];
}

export type StreetCityResult = StreetCity | { readonly status: 'no-fit'; readonly reason: string };

export function buildStreetCity(seed: string, measure: NativeParcelMeasure, contract?: StreetBorderContract): StreetCityResult {
  const generated = generateStreetNetwork(seed, contract);
  if (generated.status !== 'ok') return { status: 'no-fit', reason: `network: ${generated.status}` };
  const { network } = generated;
  const networkIssues = validateStreetNetwork(network);
  if (networkIssues.length) return { status: 'no-fit', reason: `network invalid: ${networkIssues[0]!.kind}` };
  const geometry = buildStreetGeometry(network);
  if ('status' in geometry) return { status: 'no-fit', reason: `geometry: ${geometry.reason}` };
  const geometryIssues = validateStreetGeometry(network, geometry);
  if (geometryIssues.length) return { status: 'no-fit', reason: `geometry invalid: ${geometryIssues[0]!.kind}` };
  const parcels = buildStreetParcels(network, geometry, measure);
  const parcelIssues = validateStreetParcels(network, geometry, parcels);
  if (parcelIssues.length) return { status: 'no-fit', reason: `parcels invalid: ${parcelIssues[0]!.kind}` };
  return { network, geometry, parcels, landmarks: [], pockets: [] };
}

export function sliceStreetParcels(parcels: StreetParcels, cell: RegionCoord) {
  if (!Number.isSafeInteger(cell.i) || !Number.isSafeInteger(cell.j)) throw new RangeError('Invalid Organic District cell');
  const coord = { i: cell.i || 0, j: cell.j || 0 };
  const bounds = districtCellBounds(coord);
  if (!Object.values(bounds).every(Number.isSafeInteger)) throw new RangeError('Unsupported Organic District cell');
  const references = parcels.colliders.flatMap(collider => {
    const { placementId, cell: owner } = collider;
    if (!intersects(colliderBounds(collider), bounds)) return [];
    return [{ id: placementId, owner, owned: owner.i === coord.i && owner.j === coord.j }];
  });
  return freezeDistrict({ seed: parcels.seed, cell: coord, bounds, references });
}

function colliderBounds({ center, half, yaw }: StreetCollider) {
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
  const ex = (c * half.x + s * half.z) / 100, ez = (s * half.x + c * half.z) / 100;
  return { minX: center.x / 100 - ex, maxX: center.x / 100 + ex, minZ: center.z / 100 - ez, maxZ: center.z / 100 + ez };
}

export function* streetParcelReferences(parcels: StreetParcels) {
  for (const collider of parcels.colliders) {
    const { placementId: id, cell: owner } = collider;
    const bounds = colliderBounds(collider);
    for (const cell of districtCellsFor(bounds)) {
      if (intersects(bounds, districtCellBounds(cell))) {
        yield { cell, id, owner, owned: owner.i === cell.i && owner.j === cell.j };
      }
    }
  }
}
