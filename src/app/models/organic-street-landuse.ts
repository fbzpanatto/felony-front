import { hashSeed, STREET_HALF_EXTENT_CM, streetEdgeSamples, type StreetPointCm } from './organic-street-network';
import type { StreetTile } from './organic-street-region';
import { hash2 } from './utils';
import { inRiverBed } from './world-rivers';

export type StreetZone = 'downtown' | 'commercial' | 'residential' | 'suburb' | 'industrial' | 'civic';
export type StreetTier = 'full' | 'low' | 'small' | 'smallLow' | 'narrow' | 'yard' | 'villa' | 'corner' | 'garden' | 'muralLeft' | 'muralRight';

export const STREET_ZONES: readonly StreetZone[] = ['downtown', 'commercial', 'residential', 'suburb', 'industrial', 'civic'];
export const STREET_TIERS: readonly StreetTier[] = ['full', 'low', 'small', 'smallLow', 'narrow', 'yard', 'villa', 'corner', 'garden', 'muralLeft', 'muralRight'];

export type StreetUse = `street/${number}/${string}/${string}`;

export interface StreetLandUse { readonly zone: StreetZone; readonly styleSlot: number; readonly water?: true }
export type StreetLandUseAt = (p: StreetPointCm) => StreetLandUse;

const STYLE_SLOT_BASE = 4096;
const DOWNTOWN_RING_CM = 7500;
const DOWNTOWN_ARTERIAL_CM = 2500;
const DOWNTOWN_ARTERIAL_RING_CM = 12000;
const COMMERCIAL_RING_CM = 11000;
const COMMERCIAL_ARTERIAL_CM = 3000;
const INDUSTRIAL_FROM_CM = 11000;
const INDUSTRIAL_QUADRANT_SHARE = 0.17;
const SUBURB_FROM_CM = 15000;
const SUBURB_SHARE = 0.6;
const SUBURB_CELL_CM = 25000;
const SAMPLE_SPACING_CM = 1500;

interface TileInfo {
  readonly origin: StreetPointCm;
  readonly ring: StreetPointCm;
  readonly arterial: readonly StreetPointCm[];
  readonly industrialQuadrants: number;
}

const span = { x: STREET_HALF_EXTENT_CM.x * 2, z: STREET_HALF_EXTENT_CM.z * 2 };

function distance(a: StreetPointCm, b: StreetPointCm): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function tileIndex(p: StreetPointCm): { readonly i: number; readonly j: number } {
  return { i: Math.floor((p.x + STREET_HALF_EXTENT_CM.x) / span.x), j: Math.floor((p.z + STREET_HALF_EXTENT_CM.z) / span.z) };
}

export function styleSlotOf(worldSeed: string, i: number, j: number): number {
  return i + 2 * j + STYLE_SLOT_BASE + hashSeed(worldSeed) % 97;
}

export function styleSlotAt(worldSeed: string, p: StreetPointCm): number {
  const { i, j } = tileIndex(p);
  return styleSlotOf(worldSeed, i, j);
}

function arterialSamples(tile: StreetTile, origin: StreetPointCm): StreetPointCm[] {
  const kept: StreetPointCm[] = [];
  for (const edge of tile.network.edges) {
    if (edge.class !== 'P3' && edge.class !== 'P4') continue;
    for (const sample of streetEdgeSamples(tile.network, edge)) {
      const at = { x: sample.x + origin.x, z: sample.z + origin.z };
      if (kept.every(other => distance(other, at) >= SAMPLE_SPACING_CM)) kept.push(at);
    }
  }
  return kept;
}

function infoOf(worldSeed: string, tile: StreetTile): TileInfo {
  const origin = { x: tile.i * span.x, z: tile.j * span.z };
  const centre = tile.network.features.roundabout.center;
  const seed = hashSeed(`${worldSeed}/landuse`);
  const industrial = [0, 1, 2, 3].reduce((mask, q) => hash2(seed + tile.i * 131 + q * 7, tile.j * 197 + 11 + q) < INDUSTRIAL_QUADRANT_SHARE ? mask | 1 << q : mask, 0);
  return {
    origin, ring: { x: centre.x + origin.x, z: centre.z + origin.z }, arterial: arterialSamples(tile, origin),
    industrialQuadrants: industrial,
  };
}

function zoneOf(worldSeed: string, info: TileInfo, p: StreetPointCm): StreetZone {
  const ring = distance(p, info.ring);
  if (ring < DOWNTOWN_RING_CM) return 'downtown';
  const arterial = info.arterial.reduce((best, sample) => Math.min(best, distance(p, sample)), Infinity);
  if (arterial < DOWNTOWN_ARTERIAL_CM && ring < DOWNTOWN_ARTERIAL_RING_CM) return 'downtown';
  const quadrant = (p.x >= info.origin.x ? 1 : 0) + (p.z >= info.origin.z ? 2 : 0);
  if (ring > INDUSTRIAL_FROM_CM && (info.industrialQuadrants >> quadrant & 1) === 1 && arterial >= COMMERCIAL_ARTERIAL_CM) return 'industrial';
  if (arterial < COMMERCIAL_ARTERIAL_CM || ring < COMMERCIAL_RING_CM) return 'commercial';
  const seed = hashSeed(`${worldSeed}/suburb`);
  const patch = hash2(seed + Math.floor(p.x / SUBURB_CELL_CM) * 53, Math.floor(p.z / SUBURB_CELL_CM) * 59 + 7);
  return ring > SUBURB_FROM_CM && patch < SUBURB_SHARE ? 'suburb' : 'residential';
}

/** Zone depends only on the owning tile's own network, so it never changes with the loaded window. */
export function streetLandUse(worldSeed: string, tiles: readonly StreetTile[]): StreetLandUseAt {
  const infos = new Map(tiles.map(tile => [`${tile.i},${tile.j}`, infoOf(worldSeed, tile)]));
  const fallback = infos.values().next().value as TileInfo;
  return p => {
    const { i, j } = tileIndex(p);
    return { zone: zoneOf(worldSeed, infos.get(`${i},${j}`) ?? fallback, p), styleSlot: styleSlotOf(worldSeed, i, j), ...(inRiverBed(worldSeed, p) ? { water: true as const } : {}) };
  };
}

export function streetUse(slot: number, zone: StreetZone, tier: StreetTier, cornerTurn?: number): StreetUse {
  return `street/${slot}/${zone}/${cornerTurn === undefined ? tier : `corner-${cornerTurn}`}`;
}

export function parseStreetUse(use: string): { readonly slot: number; readonly zone: StreetZone; readonly tier: StreetTier; readonly cornerTurn?: number } | null {
  const [head, slot, zone, token, extra] = use.split('/');
  const zones: readonly string[] = STREET_ZONES, tiers: readonly string[] = STREET_TIERS;
  const match = /^corner-(\d{2,3})$/.exec(token ?? '');
  const cornerTurn = match ? Number(match[1]) : undefined;
  const tier = match ? 'corner' : token;
  if (head !== 'street' || extra !== undefined || !Number.isSafeInteger(Number(slot)) || !zones.includes(zone ?? '') || !tiers.includes(tier ?? '')) return null;
  if (cornerTurn !== undefined && (cornerTurn < 60 || cornerTurn > 120 || cornerTurn % 5 !== 0 || (zone !== 'residential' && zone !== 'suburb'))) return null;
  return { slot: Number(slot), zone: zone as StreetZone, tier: tier as StreetTier, ...(cornerTurn === undefined ? {} : { cornerTurn }) };
}
