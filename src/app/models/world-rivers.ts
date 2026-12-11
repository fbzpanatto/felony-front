import { hashSeed, STREET_HALF_EXTENT_CM, streetHalfWidthsCm, type StreetBorderRiver, type StreetPointCm } from './organic-street-network';
import { mulberry32 } from './utils';

export const RIVER_VERSION = 'world-river-v1';
export const RIVER_STEP_CM = 6000;
export const RIVER_HALF_SPAN_CM = 10 * STREET_HALF_EXTENT_CM.x;
export const RIVER_WATER_HALF_CM = 2000;
export const RIVER_MARGINAL_OFFSET_CM = 4600;
export const RIVER_BAND_HALF_CM = RIVER_MARGINAL_OFFSET_CM - 300;
export const RIVER_BANK_TOP_CM = RIVER_MARGINAL_OFFSET_CM - streetHalfWidthsCm('P3').b;
export const RIVER_CORRIDOR_HALF_CM = RIVER_MARGINAL_OFFSET_CM + streetHalfWidthsCm('P3').b;
export const RIVER_LOCAL_CLEAR_CM = 3200;

const MEANDER_CM = [{ amplitude: 450, wave: 160000 }, { amplitude: 150, wave: 62000 }] as const;
const STUB_CM = 2000;

export type RiverBank = -1 | 0 | 1;

export interface WorldRiver {
  readonly seamZCm: number;
  readonly points: readonly StreetPointCm[];
}

const memo = new Map<string, WorldRiver>();

export function worldRiver(worldSeed: string): WorldRiver {
  const known = memo.get(worldSeed);
  if (known) return known;
  const rng = mulberry32(hashSeed(`${RIVER_VERSION}/${worldSeed}`));
  const seamZCm = rng() < 0.5 ? -STREET_HALF_EXTENT_CM.z : STREET_HALF_EXTENT_CM.z;
  const phases = MEANDER_CM.map(() => rng() * Math.PI * 2);
  const points = Array.from({ length: 2 * RIVER_HALF_SPAN_CM / RIVER_STEP_CM + 1 }, (_, k): StreetPointCm => {
    const x = -RIVER_HALF_SPAN_CM + k * RIVER_STEP_CM;
    const bend = MEANDER_CM.reduce((sum, { amplitude, wave }, n) => sum + amplitude * Math.sin(x / wave * Math.PI * 2 + phases[n]!), 0);
    return { x, z: seamZCm + Math.round(bend) };
  });
  const river = Object.freeze({ seamZCm, points: Object.freeze(points) });
  memo.set(worldSeed, river);
  return river;
}

export function riverCentreZ(worldSeed: string, x: number): number {
  const { points } = worldRiver(worldSeed);
  const at = Math.min(points.length - 1, Math.max(0, (x + RIVER_HALF_SPAN_CM) / RIVER_STEP_CM));
  const k = Math.min(points.length - 2, Math.floor(at));
  const a = points[k]!, b = points[k + 1]!;
  return Math.round(a.z + (b.z - a.z) * (at - k)) || 0;
}

export function riverOffsetCm(worldSeed: string, p: StreetPointCm): number {
  return p.z - riverCentreZ(worldSeed, p.x);
}

export function inRiverWater(worldSeed: string, p: StreetPointCm): boolean {
  return Math.abs(riverOffsetCm(worldSeed, p)) < RIVER_WATER_HALF_CM;
}

export function inRiverBed(worldSeed: string, p: StreetPointCm): boolean {
  return Math.abs(riverOffsetCm(worldSeed, p)) < RIVER_MARGINAL_OFFSET_CM;
}

export function inRiverCorridor(worldSeed: string, p: StreetPointCm): boolean {
  return Math.abs(riverOffsetCm(worldSeed, p)) < RIVER_CORRIDOR_HALF_CM;
}

export function ringInRiverBed(worldSeed: string, ring: readonly StreetPointCm[]): boolean {
  return ring.every(p => Math.abs(riverOffsetCm(worldSeed, p)) <= RIVER_MARGINAL_OFFSET_CM);
}

export function riverBankOfRow(worldSeed: string, j: number): RiverBank {
  const { seamZCm } = worldRiver(worldSeed);
  const centre = j * 2 * STREET_HALF_EXTENT_CM.z;
  if (seamZCm === centre + STREET_HALF_EXTENT_CM.z) return -1;
  return seamZCm === centre - STREET_HALF_EXTENT_CM.z ? 1 : 0;
}

export function riverOnCornerRow(worldSeed: string, cj: number): boolean {
  return worldRiver(worldSeed).seamZCm === (cj + 0.5) * 2 * STREET_HALF_EXTENT_CM.z;
}

export function riverMarginalZ(worldSeed: string, x: number, bank: RiverBank): number {
  return riverCentreZ(worldSeed, x) + bank * RIVER_MARGINAL_OFFSET_CM;
}

function tileXs(): readonly number[] {
  const { x: hx } = STREET_HALF_EXTENT_CM;
  const inner: number[] = [];
  for (let x = -hx + RIVER_STEP_CM; x < hx; x += RIVER_STEP_CM) inner.push(x);
  return [-hx, -hx + STUB_CM, ...inner, hx - STUB_CM, hx];
}

const TILE_XS = tileXs();

export function riverTileContract(worldSeed: string, i: number, j: number): StreetBorderRiver | null {
  const bank = riverBankOfRow(worldSeed, j);
  if (bank === 0) return null;
  const origin = { x: i * 2 * STREET_HALF_EXTENT_CM.x, z: j * 2 * STREET_HALF_EXTENT_CM.z };
  const centre = TILE_XS.map((x): StreetPointCm => ({ x, z: riverCentreZ(worldSeed, origin.x + x) - origin.z }));
  const marginal = centre.map((p, k): StreetPointCm => {
    const anchor = k === 1 ? centre[0]! : k === centre.length - 2 ? centre[k + 1]! : p;
    return { x: p.x, z: anchor.z + bank * RIVER_MARGINAL_OFFSET_CM };
  });
  return { marginal, centre, bandHalfCm: RIVER_BAND_HALF_CM };
}

export function riverBedRing(worldSeed: string): readonly StreetPointCm[] {
  const { points } = worldRiver(worldSeed);
  return [...points.map(p => ({ x: p.x, z: p.z - RIVER_BANK_TOP_CM })), ...[...points].reverse().map(p => ({ x: p.x, z: p.z + RIVER_BANK_TOP_CM }))];
}

export function riverLocalsClear(worldSeed: string, i: number, j: number, x: number, z: number, portalZ: number): boolean {
  if (Math.abs(z - portalZ) < RIVER_LOCAL_CLEAR_CM) return false;
  const origin = { x: i * 2 * STREET_HALF_EXTENT_CM.x, z: j * 2 * STREET_HALF_EXTENT_CM.z };
  return Math.abs(riverOffsetCm(worldSeed, { x: origin.x + x, z: origin.z + z })) >= RIVER_BAND_HALF_CM;
}
