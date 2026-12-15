import { ARCHITECTURAL_WALL_COLORS, TRIM_TONES } from './architectural-wall-colors';
import { CENTRAL_OFFICE_LIGHT, NIGHT_HALO_COLORS, NIGHT_SIGN_COLORS } from './pilot-night';
import { PALETTE, SHOP_SIGNS, SHOP_SOLIDS } from '../../models/palette';
import { HAUSSMANN_COLORS, HAUSSMANN_ROOF } from './haussmann-surface';
import { ROOF_MEMBRANE, ROOF_SEAM, ROOF_TILE, WALL_BRICK, WALL_PLASTER, WALL_ROUGHCAST, WALL_SURFACE, WALL_SURFACES } from './wall-surface';
import { PILOT_KEYS } from './pilot-art';
import { VAULT_BANK_COLORS, VAULT_BANK_SIGNS } from './vault-bank-signs';
import { CENTRAL_OFFICE_GLASS } from './glass-surface';
import type { AtlasLayout } from './ground-atlas';

/** Faixas térreas procedurais (desenhadas no canvas): lojas harmonizadas por família, lobby corporativo e docas industriais. */
const STORE_STYLE_KEYS = [
  'paint_store',
  'paint_store_alt',
  'paint_store_yellow',
  'paint_store_brick',
  'paint_store_stone',
  'paint_store_burgundy',
  'paint_store_teal',
  'paint_store_concrete',
  'paint_lobby',
  'paint_dock',
] as const;

export interface CityBatch {
  key: string;
  color?: number;
  surface?: number;
  uvRect?: [number, number, number, number];
  shadow: boolean;
}

export interface FacadeLookupSource {
  readonly atlas: Readonly<Record<string, AtlasLayout>>;
}

/** Porto Norte palette (pilot `city.js`): brick themes, plaster facade mains, cornice/trim tones, gravel roof. */
const PILOT_BRICKS = [0x8e5f4b, 0x7d4f3f, 0x9b6a50];
const PILOT_PLASTERS = [0xc9a585, 0xa7b59a, 0xc98f74, 0xd2bf8a];
const PILOT_TRIMS = [0xb3a48e, 0xc3b7a4, 0xa89f8f, 0xd0c4ae, 0xd8cdb8];
const PILOT_ROOF = 0x7a756e;
/** Pilot `houseTile` terracotta and its tinted variants (`roofTiles`). */
const PILOT_TILES = [0xa76c51, 0x945234, 0x9c5d3c, 0x83472f];
/** Pitched roofs the pilot has no colour for (teal, green, copper, dark shingle): pilot gravel grey. */
const DARK_ROOFS = new Set(['houseRoofTeal', 'amRoofShingle', 'amRoofDark', 'amRoofGreen', 'ruCopper', 'roofGray']);
/** Share of the pilot tone; the rest keeps a hint of the regional style's own hue. */
const PILOT_WEIGHT = 0.8;

function keyHash(key: string): number {
  let h = 7;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h;
}

function toward(hex: number, pilot: number, weight: number = PILOT_WEIGHT): number {
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const a = (hex >> shift) & 0xff, b = (pilot >> shift) & 0xff;
    out |= Math.round(a + (b - a) * weight) << shift;
  }
  return out;
}

function pilotTones(colors: Readonly<Record<string, number>>): Record<string, number> {
  return Object.fromEntries(Object.entries(colors).map(([key, hex]) => {
    const surface = WALL_SURFACES[key];
    const pick = (list: readonly number[]): number => list[keyHash(key) % list.length];
    if (surface === WALL_BRICK) return [key, toward(hex, pick(PILOT_BRICKS), 0.45)];
    if (surface === WALL_PLASTER || surface === WALL_ROUGHCAST) return [key, toward(hex, pick(PILOT_PLASTERS), 0.25)];
    if (key === 'houseRoofTeal' || key === 'amRoofGreen' || key === 'ruCopper') return [key, toward(hex, PILOT_ROOF, 0.18)];
    if (surface === ROOF_TILE || key === 'roofTile') return [key, toward(hex, pick(PILOT_TILES))];
    if (DARK_ROOFS.has(key)) return [key, toward(hex, PILOT_ROOF)];
    if (surface === HAUSSMANN_ROOF) return [key, toward(hex, PILOT_ROOF)];
    if (surface !== undefined && surface >= ROOF_MEMBRANE && surface <= ROOF_SEAM) return [key, toward(hex, PILOT_ROOF, 0.2)];
    if (/Trim/.test(key) || TRIM_TONES[key] !== undefined) return [key, toward(hex, pick(PILOT_TRIMS))];
    return [key, hex];
  }));
}

const SOLID_COLORS: Readonly<Record<string, number>> = pilotTones({
  concrete: PALETTE.concrete, dark: PALETTE.dark, wood: PALETTE.wood,
  viaRoad: 0x3c3c40, viaPaint: 0xd8d8d2,
  sand: PALETTE.sandstone, marble: PALETTE.marble, patina: PALETTE.patina,
  brick: PALETTE.brick, iron: PALETTE.iron, turf: PALETTE.turf, leaf: PALETTE.leaf,
  curb: 0xbdbcb5, streetCurb: 0xbdbcb5, lampPole: 0x8d939c, manhole: 0x3a3e46, manholeRim: 0x585c63,
  roofTile: 0x7a3e2c, roofGray: 0x4a4c50,
  leafA: PALETTE.leaf, leafB: PALETTE.turf, leafC: PALETTE.parkGreen,
  hedge: 0x35502e, hedgeBase: 0x1c2a1a, trunk: 0x3f3024, bikeRed: 0x9a4a42, maspFlat: 0x8e443e,
  ...SHOP_SOLIDS, ...HAUSSMANN_COLORS, ...ARCHITECTURAL_WALL_COLORS, ...TRIM_TONES, ...VAULT_BANK_COLORS,
});

const CROWN_DIM = 0.76;

function dimHex(hex: number, k: number): number {
  const r = Math.round(((hex >> 16) & 0xff) * k);
  const g = Math.round(((hex >> 8) & 0xff) * k);
  const b = Math.round((hex & 0xff) * k);
  return (r << 16) | (g << 8) | b;
}

const NEON_COLORS: Readonly<Record<string, number>> = {
  neonCyan:   PALETTE.accentBlue,
  neonPink:   PALETTE.accentRed,
  neonYellow: PALETTE.accentAmber,
  neonGreen:  PALETTE.accentGreen,
  neonRed:    PALETTE.accentRed,
  neonWhite:  PALETTE.accentWhite,
  crownCyan:   dimHex(PALETTE.accentBlue, CROWN_DIM),
  crownPink:   dimHex(PALETTE.accentRed, CROWN_DIM),
  crownYellow: dimHex(PALETTE.accentAmber, CROWN_DIM),
  crownWhite:  dimHex(PALETTE.accentWhite, CROWN_DIM),
  ...SHOP_SIGNS,
};

const STAIN_COLORS: Readonly<Record<string, number>> = {
  glassRuby: 0x6a2a2a, glassAzure: 0x2a3a5a, glassAmber: 0x8a6a2a, glassEmerald: 0x2a4a3a,
};

const ZONE_COLORS: Readonly<Record<string, number>> = {
  safeZone: PALETTE.zoneSafe, homeZone: PALETTE.zoneHome, repairZone: PALETTE.zoneRepair,
};

// grass is a solid lawn like every park and yard: one colour and one shader for all of the city's grass
const GROUND_TILES: Readonly<Record<string, number>> = { court: 2, pitch: 4, skate: 5 };

const CITY_LOTS: Readonly<Record<string, boolean>> = {
  solid: true, metal: true, facade: true, roof: false, ground: false,
  [VAULT_BANK_SIGNS]: false,
  // telhado de casa: material próprio, textura repetida por `uvScale` (ver base-resources)
  roofClay: false, roofSlate: false, roofDeck: false, roofDeckWood: false,
  // topo de prédio: manta asfáltica e brita (textura repetida por `uvScale`)
  roofTop: false, roofGravel: false,
  neon: false, zone: false, glass: false, glassStain: false, [CENTRAL_OFFICE_GLASS]: false, water: false,
  lightPool: false, road: false, maspRed: true, foliage: false, foliageCard: false, lampPole: false,
  apron: false, lampLens: false, windowGlow: false, nightSign: false, nightHalo: false, stationPool: false, [CENTRAL_OFFICE_LIGHT]: false,
};

export function cityBatch(src: FacadeLookupSource, key: string): CityBatch {
  // every walkway shares the flagstone paving (see base-resources `flagstone`)
  if (key === 'sidewalk') return cityBatch(src, 'apron');
  if (CITY_LOTS[key] !== undefined) return { key, shadow: CITY_LOTS[key] };
  if (PILOT_KEYS[key] !== undefined) return { key, shadow: PILOT_KEYS[key] };
  if ((STORE_STYLE_KEYS as readonly string[]).includes(key)) {
    return { key, shadow: CITY_LOTS['facade'] };
  }
  const solid = SOLID_COLORS[key];
  if (solid !== undefined) return { key: 'solid', color: solid, surface: WALL_SURFACE ? WALL_SURFACES[key] : undefined, shadow: CITY_LOTS['solid'] };
  const nightSign = NIGHT_SIGN_COLORS[key];
  if (nightSign !== undefined) return { key: 'nightSign', color: nightSign, shadow: false };
  const nightHalo = NIGHT_HALO_COLORS[key];
  if (nightHalo !== undefined) return { key: 'nightHalo', color: nightHalo, shadow: false };
  const neon = NEON_COLORS[key];
  if (neon !== undefined) return { key: 'neon', color: neon, shadow: CITY_LOTS['neon'] };
  const zone = ZONE_COLORS[key];
  if (zone !== undefined) return { key: 'zone', color: zone, shadow: CITY_LOTS['zone'] };
  const stain = STAIN_COLORS[key];
  if (stain !== undefined) return { key: 'glassStain', color: stain, shadow: CITY_LOTS['glassStain'] };
  const ground = GROUND_TILES[key];
  if (ground !== undefined) return { key: 'ground', uvRect: cityTileRect(src, 'ground', ground), shadow: CITY_LOTS['ground'] };
  const facade = /^facade_(\d+)$/.exec(key);
  if (facade) {
    const tile = Number(facade[1]);
    return { key: 'facade', uvRect: cityTileRect(src, 'facade', tile), shadow: CITY_LOTS['facade'] };
  }
  const roof = /^roof_(\d+)$/.exec(key);
  if (roof) return { key: 'roof', uvRect: cityTileRect(src, 'roof', Number(roof[1])), shadow: CITY_LOTS['roof'] };
  return { key: 'solid', color: SOLID_COLORS['concrete'], shadow: CITY_LOTS['solid'] };
}

function cityTileRect(src: FacadeLookupSource, atlas: string, i: number): [number, number, number, number] {
  const l = src.atlas[atlas];
  if (!l) return [0, 0, 1, 1];
  // No atlas de fachada o índice é o tile (`facade_N`), que pode apontar para uma célula
  // compartilhada: os 6 slots originais dividem 2 células lisas.
  const cell = l.cells ? l.cells[i] : i;
  if (cell === undefined || cell < 0 || cell >= l.rect.length) return [0, 0, 1, 1];
  return l.rect[cell];
}
