import { ARCHITECTURAL_WALL_COLORS, TRIM_TONES } from './architectural-wall-colors';
import { CENTRAL_OFFICE_LIGHT, NIGHT_HALO_COLORS, NIGHT_SIGN_COLORS } from './pilot-night';
import { DistrictProgram } from '../../models/types';
import { ART_STYLE } from '../../models/art-style';
import { PALETTE, SHOP_SIGNS, SHOP_SOLIDS } from '../../models/palette';
import {
  FACADE_ATLAS, FACADE_FAMILY_TILE, FACADE_SEEDS, FACADE_TILE_CELL, FACADE_TILE_COUNT, PAINTED_SLOTS,
  DENSE_TILE, MEDICAL_TILE, MASP_TILE, BAY_M, FLOOR_M, HOUSE_ART, HOUSE_SEEDS, HOUSE_TILE_BASE,
} from './facades';
import { HAUSSMANN_COLORS, HAUSSMANN_ROOF } from './haussmann-surface';
import { ROOF_MEMBRANE, ROOF_SEAM, ROOF_TILE, WALL_BRICK, WALL_PLASTER, WALL_ROUGHCAST, WALL_SURFACE, WALL_SURFACES } from './wall-surface';
import { PILOT_KEYS } from './pilot-art';
import { CINEMA_POSTERS } from './cinema-posters';
import { MURAL_ART } from './mural-art';
import { VAULT_BANK_COLORS, VAULT_BANK_SIGNS } from './vault-bank-signs';
import { CENTRAL_OFFICE_GLASS } from './glass-surface';
import { AtlasLayout, PAINTED_GRID, STORE_STYLE_KEY, STORE_STYLE_KEYS } from './facade-atlas';

/** Fachada resolvida: grade da arte, medida em metros (baía x pavimento) e célula do atlas. */
export interface FacadeLook {
  readonly key: string;
  readonly cols: number;
  readonly rows: number;
  readonly bayM: number;
  readonly floorM: number;
  readonly cell: [number, number, number, number] | null;
}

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
const PILOT_PLASTERS = [0xb7a797, 0x9d9b8e, 0xaa8972, 0xb3ada0];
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
  safeZone: PALETTE.zoneSafe, homeZone: PALETTE.zoneHome, repairZone: PALETTE.zoneRepair, busZone: PALETTE.zoneBus,
};

// grass is a solid lawn like every park and yard: one colour and one shader for all of the city's grass
const GROUND_TILES: Readonly<Record<string, number>> = { court: 2, pitch: 4, skate: 5 };

const CITY_LOTS: Readonly<Record<string, boolean>> = {
  solid: true, metal: true, facade: true, roof: false, ground: false,
  [CINEMA_POSTERS]: false,
  [MURAL_ART]: false,
  [VAULT_BANK_SIGNS]: false,
  // telhado de casa: material próprio, textura repetida por `uvScale` (ver base-resources)
  roofClay: false, roofSlate: false, roofDeck: false, roofDeckWood: false,
  // topo de prédio: manta asfáltica e brita (textura repetida por `uvScale`)
  roofTop: false, roofGravel: false,
  neon: false, zone: false, glass: false, glassStain: false, [CENTRAL_OFFICE_GLASS]: false, water: false,
  lightPool: false, road: false, maspRed: true, foliage: true, foliageCard: true, lampPole: true,
  apron: false, lampLens: false, windowGlow: false, nightSign: false, nightHalo: false, stationPool: false, [CENTRAL_OFFICE_LIGHT]: false,
};

export function facadeMat(i: number): string {
  return 'facade_' + (i % PAINTED_SLOTS);
}

/** Fachada lisa do atlas: os 6 slots originais dividem 2 células lisas. */
export function plainMat(i: number): string {
  return 'facade_' + (i % 2);
}

/** Família do atlas (`FACADE_FAMILY_TILE`): `FACADE_SEEDS` sementes por família. */
export function familyMat(id: string, seed: number): string {
  const base = FACADE_FAMILY_TILE[id];
  if (base === undefined) return 'facade_0';
  return 'facade_' + (base + (((seed % FACADE_SEEDS) + FACADE_SEEDS) % FACADE_SEEDS));
}

/**
 * Construção de CASA (`facade-houses`): `HOUSE_ART` construções x `HOUSE_SEEDS` sementes de
 * parede. É o que separa casa de prédio — as famílias de prédio não são usadas em casa.
 */
export function houseMat(i: number): string {
  const n = HOUSE_ART.length * HOUSE_SEEDS;
  return 'facade_' + (HOUSE_TILE_BASE + (((i % n) + n) % n));
}

/** Material sólido da casa (embasamento, oitão, alpendre, garagem) da mesma semente. */
export function houseTrim(i: number): string {
  const n = HOUSE_ART.length * HOUSE_SEEDS;
  return HOUSE_ART[Math.floor((((i % n) + n) % n) / HOUSE_SEEDS)].trim;
}

/** Térreo com vitrine/toldo/portão. No modo legacy devolve a cor chapada antiga. */
export function storefrontMat(fallback: string): string {
  return ART_STYLE.paintedFacades ? STORE_STYLE_KEY : fallback;
}

/**
 * Textura do térreo conforme o programa e perfil do edifício:
 * - 'warehouse' -> docas industriais ('paint_dock')
 * - torres corporativas / escritórios altos -> lobby de vidro ('paint_lobby')
 * - comercial baixo / lojas -> lojas com variação ('paint_store' ou 'paint_store_alt')
 * - civil / residencial -> fallback (usa base própria / fachada residencial)
 */
export function groundMat(program: DistrictProgram, family: string, styleKeyOrH: string | number, hOrSeed?: number, seedOrFallback?: number | string, fallbackArg?: string): string {
  const styleKey = typeof styleKeyOrH === 'string' ? styleKeyOrH : '';
  const h = typeof styleKeyOrH === 'number' ? styleKeyOrH : (hOrSeed ?? 14);
  const seed = typeof seedOrFallback === 'number' ? seedOrFallback : (hOrSeed ?? 0);
  const fallback = typeof fallbackArg === 'string' ? fallbackArg : (typeof seedOrFallback === 'string' ? seedOrFallback : 'concrete');

  if (!ART_STYLE.paintedFacades) return fallback;
  if (program === 'civil') return fallback;
  if (family === 'warehouse') return 'paint_dock';
  if (family === 'glasstower' || (program === 'comercial' && h >= 22)) {
    return 'paint_lobby';
  }
  const isCommercial = program === 'comercial' || family === 'shoplow' || (program === 'residencial' && h >= 16 && seed % 4 !== 0);
  if (!isCommercial) return fallback;

  if (styleKey === 'paint_yellow' || family === 'deco' || family === 'shuttered') {
    return 'paint_store_yellow';
  }
  if (styleKey === 'paint_brick' || family === 'tenement' || family === 'rowhouse' || family === 'dense') {
    return 'paint_store_brick';
  }
  if (styleKey === 'paint_stone' || family === 'office' || family === 'veranda') {
    return 'paint_store_stone';
  }
  if (styleKey === 'paint_burgundy') {
    return 'paint_store_burgundy';
  }
  if (styleKey === 'paint_teal') {
    return 'paint_store_teal';
  }
  if (styleKey === 'paint_concrete' || family === 'plain' || family === 'shoplow') {
    return 'paint_store_concrete';
  }

  return seed % 2 === 0 ? 'paint_store_yellow' : 'paint_store_stone';
}

export function denseMat(): string {
  return 'facade_' + DENSE_TILE;
}

export function medicalMat(): string {
  return 'facade_' + MEDICAL_TILE;
}

export function maspMat(): string {
  return 'facade_' + MASP_TILE;
}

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

export function facadeLook(src: FacadeLookupSource, key: string): FacadeLook | null {
  const batch = cityBatch(src, key);
  const doAtlas = batch.uvRect !== undefined && /^facade_(\d+)$/.test(key);
  const gridKey = doAtlas ? key : batch.key;
  const grid = facadeGrid(gridKey);
  if (!grid) return null;
  return { key: batch.key, cols: grid.cols, rows: grid.rows, bayM: BAY_M, floorM: FLOOR_M, cell: facadeCell(src, gridKey) };
}

/** Grade do tile (colunas x pavimentos) para alinhar as janelas à face do prédio. */
function facadeGrid(key: string): { cols: number; rows: number } | null {
  const facade = /^facade_(\d+)$/.exec(key);
  if (facade) {
    const tile = FACADE_ATLAS[Number(facade[1])];
    if (tile === undefined) return null;
    return { cols: tile.cols, rows: tile.rows };
  }
  return PAINTED_GRID[key] ?? null;
}

/** Célula do atlas (rect uv) do tile, ou null para estilo pintado. */
function facadeCell(src: FacadeLookupSource, key: string): [number, number, number, number] | null {
  const facade = /^facade_(\d+)$/.exec(key);
  if (!facade) return null;
  const tile = Number(facade[1]);
  if (tile >= FACADE_TILE_COUNT) return null;
  return cityTileRect(src, 'facade', tile);
}

function cityTileRect(src: FacadeLookupSource, atlas: string, i: number): [number, number, number, number] {
  const l = src.atlas[atlas];
  if (!l) return [0, 0, 1, 1];
  // No atlas de fachada o índice é o tile (`facade_N`), que pode apontar para uma célula
  // compartilhada: os 6 slots originais dividem 2 células lisas.
  const cell = atlas === 'facade' ? FACADE_TILE_CELL[i] : i;
  if (cell === undefined || cell < 0 || cell >= l.rect.length) return [0, 0, 1, 1];
  return l.rect[cell];
}
