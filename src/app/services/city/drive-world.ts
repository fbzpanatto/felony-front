import type { Vector2 } from 'three';
import type { Signal } from '@angular/core';
import type { DistrictBounds, DistrictPoint } from '../../models/organic-district-geometry';
import type { DistrictSurface, OrganicDistrictPhysicalSurface } from '../../models/organic-district-surfaces';
import type { StreetPlacement } from '../../models/organic-street-parcels';
import type { DeckSample } from '../../models/world-bridges';
import type { OverpassSample, StreetFlyover } from '../../models/world-overpasses';
import type { StreetLaneGraph } from '../traffic/street/lane-graph';
import type { OrganicChunkFeed } from './chunk-feed';
import type { Sidewalks } from '../pedestrians/sidewalks';
import type { GroundSampler } from './street-ground';
import type { StreetServiceSpot } from './street-services';
import type { StreetSignalsApi } from './street-signals';

interface PreviewSource extends OrganicChunkFeed {
  readonly physical: Pick<OrganicDistrictPhysicalSurface, 'coverage' | 'surfaces'>;
  readonly loadedFlyovers: readonly StreetFlyover[];
  collideLotBoundary(pos: Vector2, radius: number, out: Vector2): Vector2 | null;
  riverDeckAt(x: number, z: number, out: DeckSample): boolean;
  overpassAt(x: number, z: number, out: OverpassSample): boolean;
}

export interface PreviewWorld extends DriveWorld {
  readonly source: PreviewSource;
}

export interface StreetSpawn { readonly x: number; readonly z: number; readonly angle: number }
export interface StreetTileView {
  readonly key: string;
  readonly extent: DistrictBounds;
  readonly surfaces: readonly DistrictSurface[];
  readonly buildings: readonly StreetPlacement[];
}

interface MapLandmark {
  readonly placementId: string;
  readonly target: DistrictPoint;
}

export interface DriveWorld {
  readonly sidewalks?: Sidewalks;
  readonly centralOffice?: MapLandmark | null;
  readonly commercialReworks?: readonly (MapLandmark & { readonly name: string })[];
  readonly seed: string;
  readonly river?: boolean;
  readonly source?: PreviewSource;
  readonly spawn: StreetSpawn;
  readonly extent: DistrictBounds;
  readonly ground: GroundSampler;
  readonly lanes: StreetLaneGraph;
  readonly signals: StreetSignalsApi;
  readonly services: readonly StreetServiceSpot[];
  readonly buildings: readonly StreetPlacement[];
  readonly tiles?: ReadonlyMap<string, StreetTileView>;
  readonly servicesMoved?: Signal<number>;
}
