import type { StreetTile, StreetTileResult } from '../../models/organic-street-region';
import type { StreetMemoEntries, StreetTileCityResult } from '../../models/organic-street-tile-city';
import type { StreetTileLanes } from '../traffic/street/lane-graph';
import type { NativeReservation } from './organic-district-native';

export type StreetStreamJob =
  | { readonly kind: 'net'; readonly id: number; readonly seed: string; readonly i: number; readonly j: number }
  | { readonly kind: 'patch'; readonly id: number; readonly seed: string; readonly i: number; readonly j: number; readonly nets: readonly StreetTile[] }
  | { readonly kind: 'city'; readonly id: number; readonly seed: string; readonly i: number; readonly j: number; readonly nets: readonly StreetTile[]; readonly memo: StreetMemoEntries };

export type StreetStreamReply =
  | { readonly kind: 'net'; readonly id: number; readonly net: StreetTileResult }
  | { readonly kind: 'patch'; readonly id: number; readonly memo: StreetMemoEntries }
  | { readonly kind: 'city'; readonly id: number; readonly city: StreetTileCityResult; readonly lanes: StreetTileLanes | null; readonly natives?: readonly (readonly [string, NativeReservation])[] };

export const isStreamJob = (job: { readonly kind: string }): job is StreetStreamJob => job.kind === 'net' || job.kind === 'patch' || job.kind === 'city';
