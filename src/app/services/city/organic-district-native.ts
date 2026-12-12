import * as THREE from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import { freezeDistrict, type DistrictBounds, type DistrictPoint } from '../../models/organic-district-geometry';
import type { NativeParcelAsset, NativeParcelUse } from '../../models/organic-district-parcels';
import { parseStreetUse, type StreetZone } from '../../models/organic-street-landuse';
import { hash2, type MergeEntry } from '../../models/utils';
import type { GraphicsService } from '../graphics.service';
import { buildLampHead, buildLampLens, buildLampPost } from '../graphics/signal-lamp-geometry';
import { Buckets } from './buckets';
import { cornerHouse } from './corner-house';
import { observatoryRadius } from './district-buildings';
import { sportsCourt } from './courtyard';
import { FICUS, IPE } from './flora';
import { Site } from './landmarks';
import { drawFence, drawGate, fenceKind } from './house-draw';
import { houseBody, houseLook, type HouseType } from './house-body';
import { compactBuildingGeometry } from './building-kit/compact-geometry';
import { buildYardPlot } from './houses';
import { PATH_W, ROW_TYPES, type Frame } from './house-shared';
import { Lot } from './lot';
import { STANDARD_MARKET_ARC } from './market-corner';
import { pilotShrub, pilotTree } from './pilot-flora';
import { buildUnit, floorsFit, floorsOf, pickType, shopFloors, sizeOf, streetLobbyProfile, type ShopPlan } from './shophouse';
import { bench, lamp } from './squares';
import { trimTone } from '../graphics/architectural-wall-colors';
import { CITY_STYLES } from './styles/catalog';
import { LATIN } from './styles/latin';
import type { BuildingStyle, BuildingType, Mix } from './styles/style';
import { streetArchitecture, streetArchitecturePart } from './street-architecture';
import { drain, pacer } from './street-pacer';
import { pausableDraw } from './building-kit/geometry';

type BuildingUse = 'home' | 'workshop' | 'bank' | 'police' | 'shop';
type BuildingRecipe = Pick<ShopPlan, 'type' | 'floors' | 'zone'> & { width: number; depth: number; style?: BuildingStyle; house?: HouseType; attached?: boolean; yard?: number; plot?: boolean; villa?: boolean; cornerSide?: number; cornerArc?: number; cornerTurn?: number };
type StreetRecipe = BuildingRecipe & { readonly id: string; readonly style: BuildingStyle; readonly garden?: number; readonly muralSide?: -1 | 1; readonly roundedCorner?: boolean };
export type Pose = { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number };
export type OrientedSolid = { readonly x: number; readonly z: number; readonly hw: number; readonly hd: number; readonly yaw: number };
type Point3 = DistrictPoint & { readonly y: number };
type NativePart = MergeEntry & { readonly key: string };
type NativeSeat = Point3 & { readonly yaw: number; readonly approach: Point3 };
type Frontage = { readonly key: string; readonly point: Point3 };

const BUILDINGS = {
  home: { type: 'gardenVilla', width: 10, depth: 11, floors: 2, zone: 'residential' },
  workshop: { type: 'workshop', width: 12, depth: 14, floors: 1, zone: 'industrial' },
  bank: { type: 'bank', width: 14, depth: 12, floors: 2, zone: 'civic' },
  police: { type: 'policeStation', width: 14, depth: 12, floors: 2, zone: 'civic' },
  shop: { type: 'cornerRestaurant', width: 9, depth: 11, floors: 1, zone: 'commercial' },
} as const satisfies Record<BuildingUse, BuildingRecipe>;

const INFILL = {
  residential: [{ type: 'casario', width: 6, depth: 8, floors: 2, zone: 'residential' }],
  retail: [
    { type: 'shop', width: 7, depth: 8, floors: 1, zone: 'commercial' },
    { type: 'shop', width: 7, depth: 8, floors: 2, zone: 'commercial' },
    { type: 'cornerRestaurant', width: 8, depth: 9, floors: 1, zone: 'commercial' },
    { type: 'colonial', width: 9, depth: 10, floors: 2, zone: 'commercial' },
  ],
} as const satisfies Record<'residential' | 'retail', readonly BuildingRecipe[]>;

const ZONE_CAP_M: Readonly<Record<StreetZone, number>> = { downtown: 30, commercial: 22, residential: 18, suburb: 9, industrial: 11, civic: 14 };
const TOWER_MIX: Mix = [['tower', 0.3], ['setbackTower', 0.25], ['office', 0.25], ['hotel', 0.2]];
const TALL: Readonly<Partial<Record<StreetZone, { readonly share: number; readonly floors: readonly [number, number] }>>> = {
  downtown: { share: 0.85, floors: [5, 9] },
  commercial: { share: 0.2, floors: [4, 6] },
};
const LOW_CAP_M = 11;
const SMALL_WIDTH_M = 12;
const HOUSE_SHARE: Readonly<Partial<Record<StreetZone, number>>> = { suburb: 0.6, residential: 0.3 };
const HIPPED: readonly HouseType[] = ['hip', 'mansard', 'cross'];
const ROW_EXCLUDED: readonly HouseType[] = [...HIPPED, 'gableV'];
const ROW_YARD_M = 2.5;
const ROW_WALL_T = 0.3;
const ROW_SHOP_WIDTH_M = 8;
const CORNER_SIDE = -1;
const CORNER_MIN_M = 10;
const MAX_WIDTH_M = 30;
const MIN_DEPTH_M = 9;
const MAX_DEPTH_M = 24;
const COURT_WIDTH = 24;
const COURT_DEPTH = 13;
const WALK_MARGIN = 0.6;

const YARD_REMAP: Readonly<Record<string, string>> = { sidewalk: 'pilotPave' };
const VILLA_REMAP = { ...YARD_REMAP, roofDeck: 'shopRoof', pilotLeaf0: 'pilotLeaf1', pilotLeaf2: 'pilotLeaf1', pilotLeaf3: 'pilotLeaf1' };
const LOCAL_ORIGIN: Pose = { x: 0, y: 0, z: 0, yaw: 0 };
const FRAME = { cx: 0, cz: 0, alongX: true };
const resources: Pick<GraphicsService, 'geo' | 'cityBatch'> = {
  geo: {
    box: new THREE.BoxGeometry(1, 1, 1),
    plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    lampPost: buildLampPost(),
    lampHead: buildLampHead(),
    lampLens: buildLampLens(),
  },
  cityBatch: key => ({ key, shadow: true }),
};

// The native leaves use only these resources; material and atlas resolution belongs to the renderer.
const cpuResources = resources as GraphicsService;

class NativeBuckets extends Buckets {
  override solid(x: number, z: number, hw: number, hd: number): void {
    this.solids.push({ x, z, hw, hd });
  }
}

function isBuilding(use: NativeParcelUse): use is BuildingUse {
  return Object.hasOwn(BUILDINGS, use);
}

function infillRecipe(use: NativeParcelUse, roll: (salt: number) => number): BuildingRecipe | null {
  if (use !== 'residential' && use !== 'retail') return null;
  const choices = INFILL[use];
  const choice = choices[Math.floor(roll(71) * choices.length)];
  return { ...choice, width: choice.width + Math.floor(roll(72) * 5) / 4,
    depth: choice.depth + Math.floor(roll(73) * 9) / 4,
    floors: choice.floors + (use === 'residential' && roll(74) < 0.4 ? 1 : 0) };
}

function quarterMetres(value: number): number {
  return Math.round(value * 4) / 4;
}

function houseRecipe(style: BuildingStyle, zone: StreetZone, id: string, roll: (salt: number) => number): StreetRecipe {
  const detached = style.houseTypes.filter(type => !HIPPED.includes(type));
  const choices = detached.length ? detached : style.houseTypes;
  const house = choices[Math.floor(roll(86) * choices.length)]!;
  const floors = 1 + (roll(89) < 0.45 ? 1 : 0);
  return { type: 'gardenVilla', zone, floors, house, style, id: `${id}/house-${house}/${floors}`,
    width: 8 + Math.floor(roll(87) * 13) / 4, depth: 9 + Math.floor(roll(88) * 13) / 4 };
}

function rowHouseRecipe(style: BuildingStyle, zone: StreetZone, id: string, roll: (salt: number) => number): StreetRecipe {
  const types = ROW_TYPES.filter(type => style.houseTypes.includes(type) && !ROW_EXCLUDED.includes(type));
  if (!types.length) return houseRecipe(style, zone, id, roll);
  const house = types[Math.floor(roll(90) * types.length)]!;
  const floors = 1 + (roll(91) < 0.45 ? 1 : 0);
  return { type: 'gardenVilla', zone, floors, house, style, id: `${id}/row-${house}/${floors}`, attached: true, yard: ROW_YARD_M,
    width: 6 + Math.floor(roll(92) * 9) / 4, depth: 10 + Math.floor(roll(93) * 17) / 4 };
}

function yardHouseRecipe(style: BuildingStyle, zone: StreetZone, id: string, roll: (salt: number) => number): StreetRecipe {
  const house = houseRecipe(style, zone, id, roll);
  return { ...house, id: `${id}/yard-${house.house}/${house.floors}`, plot: true,
    width: 12 + Math.floor(roll(95) * 17) / 4, depth: 28 + Math.floor(roll(96) * 33) / 4 };
}

function sizedRecipe(type: BuildingType, zone: StreetZone, floors: number, maxWidth: number, style: BuildingStyle, id: string, roll: (salt: number) => number): StreetRecipe {
  const [low, high] = sizeOf(type);
  const width = quarterMetres(Math.min(maxWidth, low + (Math.min(high, maxWidth) - low) * roll(83)));
  const depth = quarterMetres(Math.min(MAX_DEPTH_M, Math.max(MIN_DEPTH_M, width * (0.75 + 0.5 * roll(84)))));
  return { type, zone, floors, width, depth, style, id: `${id}/${type}/${floors}` };
}

function rowShopRecipe(style: BuildingStyle, zone: StreetZone, id: string, roll: (salt: number) => number): StreetRecipe {
  const cap = Math.min(ZONE_CAP_M[zone], LOW_CAP_M);
  const fit = floorsFit(cap);
  const eligible = style.mixes[zone].filter(([type]) => sizeOf(type)[0] <= ROW_SHOP_WIDTH_M && floorsOf(type)[0] <= fit);
  if (!eligible.length) return rowHouseRecipe(style, zone, id, roll);
  const type = pickType(eligible, roll(82));
  const floors = Math.min(shopFloors(type, cap, Math.floor(roll(85) * 1e6)), fit);
  const shop = sizedRecipe(type, zone, floors, ROW_SHOP_WIDTH_M, style, id, roll);
  return { ...shop, id: `${id}/row-${type}/${floors}`, attached: true, depth: 12 + Math.floor(roll(94) * 17) / 4 };
}

function cornerRecipe(style: BuildingStyle, zone: StreetZone, id: string, roll: (salt: number) => number, turn = 90): StreetRecipe | null {
  if (zone === 'residential' || zone === 'suburb') {
    const house = houseRecipe(style, zone, id, roll);
    const slope = Math.abs(Math.tan((90 - turn) * Math.PI / 180));
    const depth = slope === 0 ? house.depth : Math.min(house.depth, Math.max(8, Math.floor((house.width - 5) * 4 / slope) / 4));
    const width = Math.max(house.width, Math.ceil((5 + slope * depth) * 4) / 4);
    const roundedCorner = roll(97) < 0.3;
    return { ...house, width, depth, cornerTurn: turn, roundedCorner, id: `${id}/corner-house-${roundedCorner ? 'round' : 'chamfer'}-${turn}/${house.floors}` };
  }
  if (zone !== 'commercial' && zone !== 'downtown') return null;
  const shop = sizedRecipe('cornerRestaurant', zone, 1, MAX_WIDTH_M, style, id, roll);
  return { ...shop, id: `${id}/corner-cornerRestaurant/1`, width: Math.max(shop.width, CORNER_MIN_M), depth: Math.max(shop.depth, CORNER_MIN_M),
    cornerSide: CORNER_SIDE, cornerArc: STANDARD_MARKET_ARC };
}

function towerRecipe(zone: StreetZone, [lowFloors, highFloors]: readonly [number, number], style: BuildingStyle, id: string, roll: (salt: number) => number): StreetRecipe {
  const floors = lowFloors + Math.floor(roll(85) * (highFloors - lowFloors + 1));
  return sizedRecipe(pickType(TOWER_MIX, roll(79)), zone, floors, MAX_WIDTH_M, style, id, roll);
}

function streetRecipe(use: NativeParcelUse, roll: (salt: number) => number): StreetRecipe | null {
  const parsed = parseStreetUse(use);
  if (!parsed) return null;
  const { slot, zone, tier } = parsed;
  const style = CITY_STYLES[slot % CITY_STYLES.length]!;
  const id = `native-street-v1/${slot % CITY_STYLES.length}/${zone}`;
  if (tier === 'muralLeft' || tier === 'muralRight') {
    if (zone !== 'commercial' && zone !== 'downtown') return null;
    const floors = 5 + Math.floor(roll(85) * 2);
    const muralSide = tier === 'muralLeft' ? -1 : 1;
    return { ...sizedRecipe('pencil', zone, floors, MAX_WIDTH_M, style, id, roll), muralSide, id: `${id}/mural-${muralSide}/${floors}` };
  }
  const corner = tier === 'corner' ? cornerRecipe(style, zone, id, roll, parsed.cornerTurn) : null;
  if (corner) return corner;
  const tall = TALL[zone];
  if (tall && tier === 'full' && roll(80) < tall.share) return towerRecipe(zone, tall.floors, style, id, roll);
  if (tier === 'yard' && (zone === 'residential' || zone === 'suburb')) return yardHouseRecipe(style, zone, id, roll);
  if (tier === 'villa' && zone === 'residential') {
    const house = style.houseTypes.includes('hip') ? 'hip' : style.houseTypes[0]!;
    return { type: 'gardenVilla', zone, floors: 1, width: 19.5, depth: 14.5, house, style, plot: true, villa: true, id: `${id}/yard-villa-${house}/1` };
  }
  if (tier === 'narrow' && (zone === 'residential' || zone === 'suburb')) return rowHouseRecipe(style, zone, id, roll);
  if (tier === 'narrow' && zone === 'commercial') return rowShopRecipe(style, zone, id, roll);
  const small = tier !== 'full' && tier !== 'low';
  const cap = tier !== 'full' && tier !== 'small' ? Math.min(ZONE_CAP_M[zone], LOW_CAP_M) : ZONE_CAP_M[zone];
  const fit = floorsFit(cap);
  const maxWidth = small ? SMALL_WIDTH_M : MAX_WIDTH_M;
  const eligible = style.mixes[zone].filter(([type]) => sizeOf(type)[0] <= maxWidth && floorsOf(type)[0] <= fit);
  const houses = zone === 'suburb' || zone === 'residential';
  if (tier !== 'garden' && houses && (small && !eligible.length || roll(81) < (HOUSE_SHARE[zone] ?? 0))) return houseRecipe(style, zone, id, roll);
  if (tier === 'garden' && !eligible.length) return null;
  const type = eligible.length ? pickType(eligible, roll(82)) : style.fallback[0];
  const floors = Math.min(shopFloors(type, cap, Math.floor(roll(85) * 1e6)), fit);
  const recipe = sizedRecipe(type, zone, floors, maxWidth, style, id, roll);
  if (tier !== 'garden') return recipe;
  return { ...recipe, garden: 3.5 + Math.floor(roll(98) * 7) / 2, id: `${id}/garden-${type}/${floors}` };
}

function rectBounds(x: number, z: number, hw: number, hd: number): DistrictBounds {
  return { minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd };
}

function xzBounds(box: THREE.Box3): DistrictBounds {
  return { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z };
}

function measuredParts(parts: readonly NativePart[]) {
  const vertex = new THREE.Vector3();
  return parts.map(part => {
    const bounds = new THREE.Box3();
    const e = part.matrix.elements;
    if (e[1] === 0 && e[2] === 0 && e[4] === 0 && e[6] === 0 && e[8] === 0 && e[9] === 0) {
      if (!part.geo.boundingBox) part.geo.computeBoundingBox();
      return { key: part.key, bounds: bounds.copy(part.geo.boundingBox!).applyMatrix4(part.matrix) };
    }
    const positions = part.geo.getAttribute('position');
    for (let index = 0; index < positions.count; index++) {
      bounds.expandByPoint(vertex.fromBufferAttribute(positions, index).applyMatrix4(part.matrix));
    }
    return { key: part.key, bounds };
  });
}

function totalDepth(building: BuildingRecipe): number {
  return building.depth + (building.yard ?? 0);
}

function rowYard(building: BuildingRecipe, seed: number, roll: (salt: number) => number, buckets: Buckets, door: number): void {
  const depth = totalDepth(building);
  const plot = { u0: -building.width / 2, u1: building.width / 2 };
  const frame: Frame = { onZ: true, dir: 1, vFront: depth / 2, depth, walkU: [], walkV: [] };
  const gap = { u0: door - PATH_W / 2, u1: door + PATH_W / 2 };
  const kind = fenceKind(roll);
  drawFence(buckets, frame, plot, [gap], kind, roll, 0, ROW_WALL_T);
  if (kind !== 'open') drawGate(buckets, frame, gap, trimTone(houseLook(seed, building.style)[0]), false, kind, ROW_WALL_T);
}

function drawYard(buckets: Buckets, building: BuildingRecipe & { house: HouseType; style: BuildingStyle }, roll: (salt: number) => number, reservationGeometry: boolean): DistrictBounds[] {
  const { width, depth, style, house, floors } = building;
  buckets.remap = building.villa ? VILLA_REMAP : YARD_REMAP;
  buckets.flora = style.flora;
  const lot = new Lot(0, 0, width, depth, [0, 0], 0, false, false);
  const frame: Frame = { onZ: true, dir: 1, vFront: depth / 2, depth, walkU: [], walkV: [] };
  const plot = { u0: -width / 2, u1: width / 2 };
  buildYardPlot(buckets, lot, cpuResources, frame, plot, { roll, regional: style, house, floors, villa: building.villa, reservationGeometry });
  return lot.marks.filter(mark => mark.k === '@pegada').map(({ r }) => rectBounds(r.x, r.z, r.sx / 2, r.sz / 2));
}

function frontageOf(use: NativeParcelUse, building: BuildingRecipe | null, measured: ReturnType<typeof measuredParts>, shift: number): Frontage | null {
  if (!building && use !== 'court') return null;
  const key = building?.cornerTurn !== undefined ? 'houseDoor' : use === 'court' ? 'courtFence' : use === 'workshop' ? 'shopShutter' : 'windowGlow';
  const frontMin = building ? totalDepth(building) / 2 - (building.plot ? building.depth : (building.yard ?? 0) + 0.4) - shift : 0;
  const facade = (key: string, setback = 0) => measured.find(part => part.key === key && part.bounds.max.z >= frontMin - setback && part.bounds.min.y < 0.25);
  const door = key === 'windowGlow' ? facade('houseDoor', building?.cornerSide !== undefined ? 2.5 : 0.85) : undefined;
  const feature = door ?? facade(key) ?? (use === 'residential' || use === 'retail' ? facade('shopShutter') : undefined);
  if (!feature) return null;
  const { min, max } = feature.bounds;
  return { key: feature.key, point: { x: (min.x + max.x) / 2, y: min.y, z: max.z } };
}

function gardenParts(width: number, front: number, depth: number, entryX: number): NativePart[] {
  const buckets = new NativeBuckets(cpuResources, true);
  const half = width / 2 - 0.15;
  const path = Math.max(-half + 2, Math.min(half - 2, entryX));
  const z = front + depth / 2;
  for (const [from, to] of [[-half, path - 0.75], [path + 0.75, half]]) {
    const x = (from + to) / 2;
    buckets.geo('pilotGrass', resources.geo['plane'], x, 0.018, z, to - from, 1, depth);
    pilotShrub(buckets, x, 0.018, z + depth * 0.2, 0.65);
  }
  return [...buckets.b].flatMap(([key, entries]) => entries.map(part => ({ ...part, key })));
}

const alternateFacades = new Set<BuildingType>([
  'shop', 'pencil', 'apartment', 'office', 'pitched', 'parking', 'walkup', 'mainStreet', 'haussmann', 'gabled', 'colonial', 'casario',
  'frenchCafe', 'pombaline', 'fachwerk', 'modernist', 'mall', 'market', 'cornerRestaurant', 'supermarket', 'shoppingParade', 'bank',
  'library', 'museum', 'civic', 'rathaus', 'theater', 'busTerminal', 'observatory', 'factory', 'warehouse', 'policeStation', 'school', 'workshop',
  'hospital', 'terraceFlats', 'logisticsCenter', 'freightDepot',
  'temple', 'orthodoxHall', 'chhatriHall', 'guildHall', 'hanokHall', 'azulejoHall',
]);

interface LocalNative {
  readonly asset: NativeParcelAsset;
  readonly parts: readonly NativePart[];
  readonly look: ReturnType<typeof streetArchitecture> | null;
  readonly frontage: Frontage | null;
  readonly seats: NativeBuckets['seats'];
  readonly physicalBody?: readonly DistrictBounds[];
  readonly firstBuildingCollider?: number;
  readonly buildFacade?: () => readonly NativePart[] | undefined;
  readonly compactGeometry?: boolean;
}

function buildLocalNative(use: NativeParcelUse, seed: number, reservation?: Pick<LocalNative, 'asset' | 'look' | 'frontage'>): LocalNative | null {
  const renderFacade = reservation !== undefined;
  const buckets = new NativeBuckets(cpuResources, true);
  const roll = (salt: number) => hash2(seed, salt);
  const infill = infillRecipe(use, roll);
  const street = streetRecipe(use, roll);
  const building: BuildingRecipe | null = isBuilding(use) ? BUILDINGS[use] : street ?? infill;
  const garden = street?.garden ?? 0;
  const shift = garden / 2;
  const raised = use === 'court' || use === 'bench' || !!street?.house;
  let yard: ReturnType<typeof drawYard> | null = null;
  if (building?.cornerTurn !== undefined && street) {
    const { width, depth, cornerTurn, floors } = building;
    cornerHouse(buckets, (x, z, hw, hd) => buckets.solid(x, z, hw, hd), { x: 0, z: 0, sx: width, sz: depth }, cornerTurn, floors, seed, street.style, street.roundedCorner, !renderFacade);
  } else if (building?.plot && building.house && building.style) {
    yard = drawYard(buckets, { ...building, house: building.house, style: building.style }, roll, !renderFacade);
  } else if (building?.house) {
    const { width: sx, depth: sz, floors, house, style, attached } = building;
    const door = houseBody(buckets, { rect: { x: 0, z: 0 - (building.yard ?? 0) / 2, sx, sz }, onZ: true, dir: 1, seed, floors, type: house, look: seed, style, flush: attached, party: attached ? [true, true] : undefined, reservationGeometry: !renderFacade });
    if (attached) rowYard(building, seed, roll, buckets, door);
  } else if (building) {
    const { type, zone, width: sx, depth: sz, floors, style, attached, cornerSide, cornerArc } = building;
    const arc = renderFacade && cornerArc !== undefined ? [undefined, cornerArc, Math.min(sx, sz) * 0.45][Math.floor(roll(132) * 3)] : cornerArc;
    buildUnit(buckets, { type, zone, rect: { x: 0, z: -shift, sx, sz }, floors, cornerSide, cornerArc: arc, muralSide: street?.muralSide, streetFrontage: true, streetLobby: renderFacade && !garden, reservationGeometry: !renderFacade },
      true, 1, seed, true, true, true, style ?? LATIN, !attached, !attached);
  } else if (use === 'court') {
    const lot = new Lot(0, 0, COURT_WIDTH, COURT_DEPTH, [0, 1], 0, false, false);
    sportsCourt(new Site(buckets, lot, cpuResources, FRAME, COURT_WIDTH, COURT_DEPTH, roll, LATIN, 0), roll);
  } else if (use === 'bench') {
    bench(buckets, new Lot(0, 0, 2, 1, [0, 1], 0, false, false), FRAME, 0, 0, 1);
  } else if (use === 'lamp') {
    lamp(buckets, cpuResources, 0, 0, 0, 1);
  } else if (use === 'tree') {
    const size = 3.2 + 0.55 * roll(1);
    pilotTree(buckets, roll(2) < 0.5 ? FICUS : IPE, 0, 0, 0, 2.2, size, size, roll(3) * Math.PI * 2);
    buckets.solid(0, 0, 0.25, 0.25);
  }

  const base = new THREE.Matrix4().makeTranslation(0, raised ? -SIDEWALK_H : 0, 0);
  const parts = [...buckets.b].flatMap(([key, entries]): NativePart[] =>
    entries.map(part => ({ ...part, key, matrix: part.matrix.premultiply(base) })));
  if (!parts.length) return null;
  if (reservation) {
    if (garden && building) parts.push(...gardenParts(building.width, building.depth / 2 - shift, garden, reservation.frontage?.point.x ?? 0));
    return { ...reservation, parts, seats: buckets.seats };
  }
  const measured = measuredParts(parts);
  const bounds = measured.reduce((all, part) => all.union(part.bounds), new THREE.Box3());
  const frontage = frontageOf(use, building, measured, shift);
  if (!street && (building || use === 'court') && !frontage) return null;

  const colliders = buckets.solids.map(({ x, z, hw, hd }) => rectBounds(x, z, hw, hd));
  const firstBuildingCollider = building ? (building.cornerTurn === undefined ? colliders.length : 0) : undefined;
  if (yard && building) {
    const { width, depth } = building;
    bounds.expandByPoint(new THREE.Vector3(-width / 2, bounds.min.y, -depth / 2));
    bounds.expandByPoint(new THREE.Vector3(width / 2, bounds.max.y, depth / 2));
    colliders.push(...yard);
  } else if (building && building.cornerTurn === undefined) {
    const { width } = building;
    const depth = totalDepth(building);
    const body = new THREE.Box3(new THREE.Vector3(-width / 2, 0, -depth / 2 - shift), new THREE.Vector3(width / 2, 2, depth / 2 - shift));
    for (const part of measured) if (part.bounds.min.y < 2) body.union(part.bounds);
    colliders.push(xzBounds(body));
  } else if (use === 'court') {
    const fence = measured.find(part => part.key === 'courtFence');
    if (fence) colliders.splice(0, colliders.length, xzBounds(fence.bounds));
  }
  if (garden && building) {
    const lawn = gardenParts(building.width, building.depth / 2 - shift, garden, frontage?.point.x ?? 0);
    parts.push(...lawn);
    for (const part of measuredParts(lawn)) bounds.union(part.bounds);
  }
  if (street?.muralSide) {
    const clearance = 2;
    bounds.min.x -= clearance;
    bounds.max.x += clearance;
  }
  const seatAccess = buckets.seats.map(({ ax, az }) => rectBounds(ax, az, WALK_MARGIN / 2, WALK_MARGIN / 2));
  const reservationBounds = [...colliders, ...seatAccess].reduce((all, part) => ({
    minX: Math.min(all.minX, part.minX), maxX: Math.max(all.maxX, part.maxX),
    minZ: Math.min(all.minZ, part.minZ), maxZ: Math.max(all.maxZ, part.maxZ),
  }), xzBounds(bounds));
  const seat = buckets.seats[0];
  const entry = seat ? { x: seat.ax, z: seat.az } : null;
  const asset: NativeParcelAsset = freezeDistrict({
    recipeId: street ? street.id : infill ? `native-district-infill-v1/${infill.type}` : `native-district-v1/${building?.type ?? use}`,
    bounds: reservationBounds, minY: bounds.min.y, maxY: bounds.max.y, colliders,
    entry: frontage ? { x: frontage.point.x, z: reservationBounds.maxZ + WALK_MARGIN } : entry,
    ...(building?.house && (building.attached || building.villa) && { renderCost: {
      triangles: parts.reduce((total, { geo }) => total + (geo.index?.count ?? geo.attributes['position'].count) / 3, 0),
      pieces: parts.length,
    } }),
  });
  const look = building ? streetArchitecture(building.type, building.zone, !!building.house, seed, building.style?.key) : null;
  // Keep the pre-signage reservation stable while the visible facade evolves.
  const placement = { asset, look, frontage };
  const radius = building?.type === 'observatory' && !building.attached ? observatoryRadius(building.width, building.depth) * 0.96 : 0;
  const physicalBody = radius ? [-4, -2, 0, 2, 4].map(step => {
    const outer = (Math.abs(step) + 1) * 0.19;
    return rectBounds(0, step * 0.19 * radius - shift, Math.sqrt(1 - outer * outer) * radius, radius * 0.095 * 2);
  }) : undefined;
  const buildFacade = building && (building.house || alternateFacades.has(building.type) || (street && !garden && streetLobbyProfile(building.type)))
    ? () => buildLocalNative(use, seed, placement)?.parts : undefined;
  const compactGeometry = building?.house !== undefined || building?.type === 'gabled' || building?.type === 'fachwerk';
  return { ...placement, parts, seats: buckets.seats, buildFacade, physicalBody, firstBuildingCollider, compactGeometry };
}

const NATIVE_CACHE_MAX = 4096;
const DRAW_SLICE_MS = 3;
const natives = new Map<string, LocalNative | null>();
const finishedNativeParts = new WeakMap<LocalNative, readonly NativePart[]>();

const renderedNativeParts = new WeakMap<LocalNative, readonly NativePart[]>();

function renderParts(local: LocalNative): readonly NativePart[] {
  if (!local.buildFacade) return local.parts;
  const cached = renderedNativeParts.get(local);
  if (cached) return cached;
  const parts = local.buildFacade() ?? local.parts;
  renderedNativeParts.set(local, parts);
  return parts;
}

function* finishedPartsSteps(local: LocalNative): Generator<void, readonly NativePart[], void> {
  const { look } = local;
  if (!look) return local.parts;
  const existing = finishedNativeParts.get(local);
  if (existing) return existing;
  const parts = yield* pausableDraw(() => renderParts(local), DRAW_SLICE_MS);
  yield;
  const due = pacer();
  const finished: NativePart[] = [];
  for (const part of parts) {
    const styled = streetArchitecturePart(part, look);
    if (!local.compactGeometry || styled.uvRectTop) finished.push(styled);
    else {
      const geo = compactBuildingGeometry(styled.geo);
      finished.push(geo === styled.geo ? styled : { ...styled, geo });
    }
    if (due()) yield;
  }
  const raced = finishedNativeParts.get(local);
  if (raced) return raced;
  finishedNativeParts.set(local, finished);
  return finished;
}

function finishedParts(local: LocalNative): readonly NativePart[] {
  return drain(finishedPartsSteps(local));
}

export function nativeKey(use: NativeParcelUse, seed: number): string {
  const street = parseStreetUse(use);
  return street ? `street/${street.slot % CITY_STYLES.length}/${street.zone}/${street.cornerTurn === undefined ? street.tier : `corner-${street.cornerTurn}`}/${seed}` : `${use}/${seed}`;
}

export function organicNativeCacheSize(): number {
  return natives.size;
}

export type NativeReservation = Pick<LocalNative, 'asset' | 'look' | 'frontage' | 'seats' | 'physicalBody' | 'firstBuildingCollider' | 'compactGeometry'>;

const reservations = new Map<string, NativeReservation>();

export function nativeReservations(lots: Iterable<{ readonly use: NativeParcelUse; readonly seed: number }>): [string, NativeReservation][] {
  const out = new Map<string, NativeReservation>();
  for (const { use, seed } of lots) {
    const key = nativeKey(use, seed);
    const local = natives.get(key);
    if (!local?.buildFacade || out.has(key)) continue;
    const { asset, look, frontage, seats, physicalBody, firstBuildingCollider, compactGeometry } = local;
    out.set(key, { asset, look, frontage, seats, physicalBody, firstBuildingCollider, compactGeometry });
  }
  return [...out];
}

export function adoptNativeReservations(entries: readonly (readonly [string, NativeReservation])[]): void {
  for (const [key, reservation] of entries) {
    reservations.delete(key);
    if (reservations.size >= NATIVE_CACHE_MAX) reservations.delete(reservations.keys().next().value!);
    reservations.set(key, reservation);
    if (!natives.has(key) && warmQueue.length < NATIVE_CACHE_MAX) warmQueue.push(key);
  }
}

const warmQueue: string[] = [];
let warming: Generator<unknown, unknown, void> | null = null;

/** One idle step of drawing adopted buildings ahead of their chunks; false once nothing is left. */
export function warmAdoptedNatives(): boolean {
  if (!warming) {
    const key = warmQueue.shift();
    if (key === undefined) return false;
    const cut = key.lastIndexOf('/');
    warming = materializeOrganicDistrictNativeSteps(key.slice(0, cut) as NativeParcelUse, Number(key.slice(cut + 1)));
  }
  if (warming.next().done) warming = null;
  return true;
}

function adoptedNative(use: NativeParcelUse, seed: number, key: string): LocalNative | undefined {
  const reservation = reservations.get(key);
  const parts = reservation && buildLocalNative(use, seed, reservation)?.parts;
  return parts ? { ...reservation, parts } : undefined;
}

function localNative(use: NativeParcelUse, seed: number): LocalNative | null {
  if (!Number.isSafeInteger(seed)) return null;
  const key = nativeKey(use, seed);
  if (!natives.has(key)) {
    if (natives.size >= NATIVE_CACHE_MAX) natives.delete(natives.keys().next().value!);
    natives.set(key, adoptedNative(use, seed, key) ?? buildLocalNative(use, seed));
  }
  return natives.get(key)!;
}

export function measureOrganicDistrictNative(use: NativeParcelUse, seed: number): NativeParcelAsset | null {
  return localNative(use, seed)?.asset ?? null;
}

export function inspectOrganicArchitecture(use: NativeParcelUse, seed: number) {
  const local = localNative(use, seed);
  return local && { recipeId: local.asset.recipeId, original: renderParts(local), finished: finishedParts(local) };
}

function rotationOf(yaw: number): { cos: number; sin: number; quarter: boolean } {
  const turns = Math.round(yaw / (Math.PI / 2));
  if (Math.abs(yaw - turns * (Math.PI / 2)) > 1e-9) return { cos: Math.cos(yaw), sin: Math.sin(yaw), quarter: false };
  return { cos: Math.round(Math.cos((turns % 4) * Math.PI / 2)), sin: Math.round(Math.sin((turns % 4) * Math.PI / 2)), quarter: true };
}

export function orientNativeColliders(colliders: readonly DistrictBounds[], pose: Pose): OrientedSolid[] {
  const { cos, sin } = rotationOf(pose.yaw);
  return colliders.map(({ minX, maxX, minZ, maxZ }) => {
    const mx = (minX + maxX) / 2, mz = (minZ + maxZ) / 2;
    return { x: pose.x + cos * mx + sin * mz, z: pose.z - sin * mx + cos * mz, hw: (maxX - minX) / 2, hd: (maxZ - minZ) / 2, yaw: pose.yaw };
  });
}

export function materializeOrganicDistrictNative(use: NativeParcelUse, seed: number, pose: Pose = LOCAL_ORIGIN) {
  return drain(materializeOrganicDistrictNativeSteps(use, seed, pose));
}

export function* materializeOrganicDistrictNativeSteps(use: NativeParcelUse, seed: number, pose: Pose = LOCAL_ORIGIN) {
  const turns = Math.round(pose.yaw / (Math.PI / 2));
  if (![pose.x, pose.y, pose.z, pose.yaw].every(Number.isFinite) || !Number.isSafeInteger(turns)) return null;
  const local = yield* pausableDraw(() => localNative(use, seed), DRAW_SLICE_MS);
  if (!local) return null;
  yield;
  const finished = yield* finishedPartsSteps(local);
  const { cos, sin, quarter } = rotationOf(pose.yaw);
  const matrix = new THREE.Matrix4().set(cos, 0, sin, pose.x, 0, 1, 0, pose.y, -sin, 0, cos, pose.z, 0, 0, 0, 1);
  const point = ({ x, y, z }: Point3): Point3 => ({ x: pose.x + cos * x + sin * z, y: pose.y + y, z: pose.z - sin * x + cos * z });
  const bounds = ({ minX, minZ, maxX, maxZ }: DistrictBounds): DistrictBounds => {
    const corners = quarter
      ? [point({ x: minX, y: 0, z: minZ }), point({ x: maxX, y: 0, z: maxZ })]
      : [point({ x: minX, y: 0, z: minZ }), point({ x: maxX, y: 0, z: maxZ }), point({ x: minX, y: 0, z: maxZ }), point({ x: maxX, y: 0, z: minZ })];
    const xs = corners.map(c => c.x), zs = corners.map(c => c.z);
    return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
  };
  const entry = local.asset.entry;
  const seats: NativeSeat[] = local.seats.map(seat => ({
    ...point({ x: seat.x, y: seat.h, z: seat.z }), yaw: pose.yaw + seat.yaw,
    approach: point({ x: seat.ax, y: 0, z: seat.az }),
  }));
  return {
    recipeId: local.asset.recipeId,
    parts: finished.map(part => ({ ...part, matrix: part.matrix.clone().premultiply(matrix) })),
    bounds: bounds(local.asset.bounds), minY: local.asset.minY + pose.y, maxY: local.asset.maxY + pose.y,
    colliders: (local.physicalBody ?? local.asset.colliders).map(bounds),
    firstBuildingCollider: local.physicalBody ? 0 : local.firstBuildingCollider,
    oriented: orientNativeColliders(local.physicalBody ?? local.asset.colliders, pose), seats,
    entry: entry ? point({ ...entry, y: 0 }) : null,
    frontage: local.frontage ? { key: local.frontage.key, point: point(local.frontage.point) } : null,
  };
}
