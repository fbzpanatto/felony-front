import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { districtCellBounds, freezeDistrict, type DistrictBounds } from '../../models/organic-district-geometry';
import { sliceOrganicDistrictParcels, type OrganicDistrictParcelPlan } from '../../models/organic-district-parcels';
import { buildOrganicDistrictPhysicalSurface, sliceOrganicSurfaces, type DistrictSurface,
  type OrganicDistrictPhysicalSurface } from '../../models/organic-district-surfaces';
import type { OrganicDistrictPlan } from '../../models/organic-district';
import type { RegionCoord } from '../../models/regional-plan';
import type { GraphicsService } from '../graphics.service';
import { Buckets } from './buckets';
import type { PreparoDeChunk } from './chunk-mesh';
import { materializeOrganicDistrictNative } from './organic-district-native';
import { organicDistrictPaint, organicSurfaceGeometry } from './organic-district-surfaces';

export interface OrganicChunkInspection {
  readonly cell: RegionCoord;
  readonly bounds: DistrictBounds;
  readonly surfaces: readonly DistrictSurface[];
  readonly ownedAssetIds: readonly string[];
  readonly referencedAssetIds: readonly string[];
}

export type OrganicChunkFeed = Pick<OrganicDistrictChunkSource, 'cells' | 'ownerKeys' | 'prepare'> & {
  directOwnerKeys?(key: string): readonly string[];
};

type Parcel = OrganicDistrictParcelPlan['parcels'][number];
const cellKey = ({ i, j }: RegionCoord): string => `${i},${j}`;

export class OrganicDistrictChunkSource {
  readonly cells: ReadonlyMap<string, RegionCoord>;
  readonly physical: OrganicDistrictPhysicalSurface;
  private readonly props = new Map<string, Parcel['placement']>();
  private readonly slices = new Map<string, OrganicChunkInspection>();
  private readonly owners = new Map<string, readonly string[]>();
  private readonly paint: ReturnType<typeof organicDistrictPaint>;

  constructor(private readonly graphics: GraphicsService, district: OrganicDistrictPlan, parcels: OrganicDistrictParcelPlan) {
    this.physical = buildOrganicDistrictPhysicalSurface(district, parcels);
    this.paint = organicDistrictPaint(district, this.physical, 'occupancy' in parcels.descriptor.recipe);
    const cells = new Map<string, RegionCoord>();
    const minI = Math.min(...parcels.cells.map(cell => cell.i)), maxI = Math.max(...parcels.cells.map(cell => cell.i));
    const minJ = Math.min(...parcels.cells.map(cell => cell.j)), maxJ = Math.max(...parcels.cells.map(cell => cell.j));
    for (let i = minI; i <= maxI; i++) for (let j = minJ; j <= maxJ; j++) {
      const cell = Object.freeze({ i, j });
      const key = cellKey(cell);
      const slice = sliceOrganicDistrictParcels(parcels, cell);
      cells.set(key, cell);
      this.owners.set(key, [...new Set(slice.references.filter(ref => !ref.owned).map(ref => cellKey(ref.owner)))]);
      this.slices.set(key, freezeDistrict({ cell, bounds: slice.bounds, surfaces: sliceOrganicSurfaces(this.physical, slice.bounds),
        ownedAssetIds: slice.references.filter(ref => ref.owned).map(ref => ref.id),
        referencedAssetIds: slice.references.filter(ref => !ref.owned).map(ref => ref.id) }));
    }
    this.cells = cells;
    for (const [key, direct] of this.owners) {
      const owners = new Set(direct);
      for (const owner of owners) for (const parent of this.ownerKeys(owner)) owners.add(parent);
      owners.delete(key);
      this.owners.set(key, [...owners]);
    }
    for (const { placement } of parcels.parcels) this.props.set(placement.id, placement);
  }

  inspect(i: number, j: number): OrganicChunkInspection | undefined {
    return this.slices.get(cellKey({ i, j }));
  }

  ownerKeys(key: string): readonly string[] {
    return this.owners.get(key) ?? [];
  }

  *prepare(cx: number, cy: number, key: string): Generator<void, PreparoDeChunk, void> {
    const inspection = this.slices.get(key);
    if (!inspection) throw new Error(`Organic preview cell is outside its descriptor: ${key}`);
    const origin = { x: cx * CONFIG.CHUNK, z: cy * CONFIG.CHUNK };
    const bk = new Buckets(this.graphics, true);
    const identity = new THREE.Matrix4();
    const ownedGeos: THREE.BufferGeometry[] = [];
    let delivered = false;
    try {
      for (const [key, geometry] of organicSurfaceGeometry(inspection.surfaces, this.physical.boundaries, this.paint, districtCellBounds(inspection.cell), origin)) {
        ownedGeos.push(geometry);
        geometry.userData['organicSupport'] = key === 'pilotPave' || key === 'pilotGrass' || key === 'pilotAsphaltTile';
        bk.add(key, geometry, identity);
      }
      yield;
      const toLocal = new THREE.Matrix4().makeTranslation(-origin.x, 0, -origin.z);
      for (const id of inspection.ownedAssetIds) {
        const placement = this.props.get(id)!;
        const placed = materializeOrganicDistrictNative(placement.use, placement.seed, placement.pose);
        if (!placed || placed.recipeId !== placement.recipeId) throw new Error('Organic preview native recipe mismatch');
        for (const part of placed.parts) {
          part.matrix.premultiply(toLocal);
          bk.addOwnedPart(part);
        }
        for (const { minX, maxX, minZ, maxZ } of placed.colliders) {
          bk.solids.push({ x: (minX + maxX) / 2 - origin.x, z: (minZ + maxZ) / 2 - origin.z,
            hw: (maxX - minX) / 2, hd: (maxZ - minZ) / 2 });
        }
        for (const seat of placed.seats) {
          bk.seats.push({ x: seat.x - origin.x, z: seat.z - origin.z, yaw: seat.yaw, h: seat.y,
            ax: seat.approach.x - origin.x, az: seat.approach.z - origin.z, brk: null });
        }
        yield;
      }
      delivered = true;
      return { key, cx, cy, arms: 0, bk, kinds: [], lots: [], chunkServices: [], organic: { inspection, ownedGeos } };
    } finally {
      if (!delivered) for (const geo of ownedGeos) geo.dispose();
    }
  }
}
