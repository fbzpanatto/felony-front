import type { BufferGeometry } from 'three';
import { hash2 } from '../../models/utils';
import {
  ROOF_GRAVEL, ROOF_MEMBRANE, ROOF_PAVER, ROOF_SEAM, ROOF_TILE, WALL_BRICK, WALL_CONCRETE,
  WALL_PLASTER, WALL_ROUGHCAST, WALL_SURFACES,
} from '../graphics/wall-surface';
import { restyleFrame, restyleWall, type FrameProfile } from './building-kit/openings';
import { CITY_STYLES } from './styles/catalog';
import type { BuildingType, StyleKey, Zone } from './styles/style';

const walls = new Set(CITY_STYLES.flatMap(style => [
  style.civicWall[0], ...style.walls.map(([wall]) => wall), ...style.houseLooks.map(([wall]) => wall),
]));
const trims = new Set(CITY_STYLES.flatMap(style => [
  style.civicWall[1], ...style.walls.map(([, trim]) => trim), ...style.houseLooks.map(([, trim]) => trim),
]));
const industrial = new Set<BuildingType>(['warehouse', 'factory', 'silos', 'containers', 'freightDepot', 'workshop', 'logisticsCenter', 'waterTower']);
const sacred = new Set<BuildingType>(['temple', 'orthodoxHall', 'chhatriHall', 'hanokHall', 'azulejoHall', 'guildHall']);
const housing = new Set<BuildingType>(['apartment', 'terraceFlats', 'rowHomes', 'gardenVilla', 'slabBlock', 'walkup', 'casario', 'pitched', 'hanok', 'haveli']);
const streetRetail = new Set<BuildingType>(['shop', 'cornerRestaurant', 'mainStreet', 'frenchCafe', 'pombaline', 'colonial', 'shoppingParade']);
const deco = new Set<BuildingType>(['artDeco', 'hotel', 'cinema', 'theater', 'bank']);
const modern = new Set<BuildingType>(['modernist', 'tower', 'setbackTower', 'office', 'mall', 'parking']);
const regionalLandmarks = new Set<BuildingType>(['chineseShop', 'fachwerk', 'rathaus', 'russianBlock', 'pombaline',
  'frenchCafe', 'chateau', 'haussmann', 'palazzo', 'gabled', 'colonial']);
const regionalTrim = new Set(['euZinc', 'jpDeckGreen', 'amDeckSilver', 'laDeckClay', 'laDeckLime', 'euDeckLead']);
const groundPlates: Readonly<Record<FrameProfile, readonly [string, string]>> = {
  deco: ['centralOlive', 'shopPlateDark'],
  modern: ['centralBlue', 'shopWallTeal'],
  heritage: ['euPlateBurgundy', 'centralOlive'],
  industrial: ['shopFrame', 'shopWallBrick'],
};
const plateKeys = new Set(CITY_STYLES.flatMap(style => style.plates.map(([plate]) => plate)));
const tileKeys = new Set(CITY_STYLES.flatMap(style => [...style.tileRoofs, ...style.houseLooks.map(([, , roof]) => roof)]));
const palettes: Readonly<Record<FrameProfile, readonly (readonly [string, string])[]>> = {
  deco: [['centralStone', 'centralCornice'], ['euWallHoney', 'shopTrimCream'], ['euWallLime', 'centralCornice']],
  modern: [['amWallConcrete', 'laWhite'], ['laRoughSand', 'laWhite'], ['shopWallStone', 'centralCornice']],
  industrial: [['centralBrick', 'shopTrimSand'], ['shopWallBrick', 'kitTrimCream'], ['amWallConcrete', 'shopTrimSand']],
  heritage: [['laRoughCream', 'centralCornice'], ['shopWallSand', 'shopTrimCream'], ['centralBrick', 'centralCornice']],
};
type Finishes = readonly [
  walls: readonly [string, string, string], trims: readonly [string, string, string],
  roofs: readonly [string, string, string], ironwork: string,
];
const regional: Readonly<Record<StyleKey, Finishes>> = {
  japanese: [['euWallLime', 'houseCream', 'shopWallStone'], ['houseTrimDark', 'shopWood', 'houseTrimWood'], ['houseRoofTeal', 'houseRoofSlate', 'houseRoofBrown'], 'houseTrimDark'],
  american: [['amWallRed', 'amWallTan', 'amWallConcrete'], ['shopTrimCream', 'centralCornice', 'amTrimGrey'], ['amRoofDark', 'amRoofShingle', 'amRoofGreen'], 'kitTrimDark'],
  european: [['euWallLime', 'euOchre', 'euDutchBrick'], ['euTrimLime', 'euTrimHoney', 'euTrimDutch'], ['euZinc', 'euTerracotta', 'houseRoofSlate'], 'euIron'],
  latin: [['laRoughCream', 'laWallOchre', 'centralBrick'], ['centralCornice', 'laTrimYellow', 'shopTrimSand'], ['houseRoofClay', 'houseRoofBrown', 'laClay'], 'centralBronze'],
  german: [['houseCream', 'euWallLime', 'euOchre'], ['houseTrimWood', 'shopWood', 'houseTrimDark'], ['houseRoofSlate', 'houseRoofRed', 'houseRoofBrown'], 'houseTrimDark'],
  russian: [['laWallGreen', 'laWallBlue', 'laWallPink'], ['euTrimLime', 'laTrimBlue', 'euTrimGrey'], ['ruCopper', 'houseRoofSlate', 'houseRoofTeal'], 'centralBronze'],
  indian: [['laWallPink', 'shopWallSand', 'euOchre'], ['euTrimHoney', 'centralCornice', 'euTrimLime'], ['euTerracotta', 'laDeckLime', 'houseRoofBrown'], 'cinemaBronze'],
  chinese: [['shopWallCream', 'euWallLime', 'shopWallRust'], ['cnTimberRed', 'shopWood', 'houseTrimCream'], ['houseRoofTeal', 'houseRoofSlate', 'houseRoofBrown'], 'cnTimberRed'],
  korean: [['houseWhite', 'houseCream', 'shopWallStone'], ['houseTrimWood', 'houseTrimDark', 'shopWood'], ['houseRoofSlate', 'houseRoofBrown', 'amRoofDark'], 'houseTrimDark'],
  french: [['euWallLime', 'euWallGrey', 'euWallHoney'], ['euTrimLime', 'euTrimGrey', 'euTrimHoney'], ['euZinc', 'houseRoofSlate', 'euDeckLead'], 'euIron'],
  portuguese: [['euWallLime', 'euRose', 'euOchre'], ['laBlue', 'euTrimLime', 'centralCornice'], ['euTerracotta', 'houseRoofClay', 'houseRoofRed'], 'laBlue'],
};

export interface StreetArchitecture {
  readonly profile: FrameProfile;
  readonly wall: string;
  readonly trim: string;
  readonly option: number;
  readonly sacred: boolean;
  readonly domestic: boolean;
  readonly streetRetail: boolean;
  readonly roof: string;
  readonly ironwork: string;
}

export function streetArchitecture(type: BuildingType, zone: Zone | undefined, house: boolean, seed: number, style: StyleKey = 'latin'): StreetArchitecture {
  const option = Math.floor(hash2(seed, 173) * 3);
  const domestic = house || housing.has(type);
  const worship = sacred.has(type);
  const retail = streetRetail.has(type) && (zone === undefined || zone === 'commercial' || zone === 'downtown');
  const profile = worship ? 'heritage' : industrial.has(type) || zone === 'industrial' && !domestic ? 'industrial'
    : deco.has(type) ? 'deco' : modern.has(type) ? 'modern'
      : domestic || retail || zone === 'civic' || regionalLandmarks.has(type) ? 'heritage' : (['heritage', 'deco', 'modern'] as const)[option];
  const [walls, trims, roofs, ironwork] = regional[style];
  const [wall, trim] = profile === 'heritage' ? [walls[option], trims[option]] : palettes[profile][option];
  return { profile, wall, trim, option, domestic, streetRetail: retail, sacred: worship, roof: roofs[option], ironwork };
}

export function streetArchitecturePart<T extends { readonly key: string; readonly geo: BufferGeometry }>(part: T, look: StreetArchitecture): T & { readonly color?: number } {
  const { key } = part;
  const { profile, wall, trim, option } = look;
  if (/^(facade_\d+|paint_)/.test(key)) {
    const tint = profile === 'modern' ? [0xeaf4fa, 0xf2f5f5, 0xdce9ee] : profile === 'industrial' ? [0xf2e2d4, 0xe3e9e9, 0xddcfbd]
      : [0xfff3df, 0xf5e9da, 0xf9e1ce];
    return { ...part, color: tint[option] };
  }
  const frame = restyleFrame(part.geo, profile);
  const geo = frame === part.geo ? restyleWall(part.geo, profile) : frame;
  const surface = WALL_SURFACES[key];
  let material = key;
  if (frame !== part.geo) {
    material = profile === 'industrial' ? 'centralBronze' : profile === 'modern' ? 'centralBlue' : look.ironwork;
  } else if (key.startsWith('haussmann_')) {
    const tint = key.startsWith('haussmann_euTrim') ? ['haussmann_euTrimHoney', 'haussmann_euTrimLime', 'haussmann_euTrimGrey'][option] : key;
    return geo === part.geo && tint === key ? part : { ...part, key: tint, geo };
  } else if (plateKeys.has(key)) {
    material = groundPlates[profile][option % 2];
  } else if (key === 'ptTileBlue' || key === 'ptTileGreen') {
    material = option === 1 ? 'ptTileGreen' : 'ptTileBlue';
  } else if (key === 'ruCopper') {
    material = key;
  } else if (key === 'cnTimberRed' || key === 'houseTrimWood' || key === 'shopWood') {
    material = key === 'cnTimberRed' ? key : option === 1 ? 'houseTrimWood' : 'shopWood';
  } else if (key === 'shopFrame' || key === 'shopShutter' || key === 'shopSteel' || key === 'euShutterGreen') {
    material = profile === 'industrial' ? (option === 1 ? 'centralBlue' : 'centralBronze') : look.ironwork;
  } else if (key === 'contGrey' || key === 'contGreen' || key === 'contBlue' || key === 'contRed') {
    const cargo = ['contGrey', 'contGreen', 'contBlue', 'contRed'];
    material = cargo[(cargo.indexOf(key) + option + 1) % cargo.length];
  } else if (key === 'sand' || key === 'marble' || key.startsWith('tone_') || trims.has(key) && !walls.has(key)) {
    material = trim;
  } else if (key === 'roofClay' || key === 'roofSlate') {
    material = key === 'roofClay' && option !== 2 ? 'houseRoofClay' : option === 1 ? 'euZinc' : 'houseRoofSlate';
  } else if (surface === ROOF_TILE || tileKeys.has(key) && (look.domestic || look.sacred) && !regionalTrim.has(key)) {
    material = profile === 'industrial' ? (option === 1 ? 'euDeckLead' : 'amDeckSilver')
      : look.roof;
  } else if (regionalTrim.has(key) || surface === ROOF_SEAM || surface === ROOF_PAVER || surface === ROOF_MEMBRANE || surface === ROOF_GRAVEL) {
    material = profile === 'industrial' ? 'amDeckSilver' : profile === 'modern' ? 'shopRoofGravel'
      : option === 1 ? 'euDeckLead' : 'laDeckClay';
  } else if (key === 'brick' || key === 'concrete' || walls.has(key) || key.startsWith('wall_') || surface === WALL_BRICK || surface === WALL_CONCRETE
    || surface === WALL_PLASTER || surface === WALL_ROUGHCAST) {
    if (look.streetRetail && surface === WALL_BRICK) material = key;
    else if (look.streetRetail && WALL_SURFACES[wall] === WALL_BRICK) material = 'euWallLime';
    else material = look.sacred && surface === WALL_BRICK ? 'centralBrick' : wall;
  }
  return material === key && geo === part.geo ? part : { ...part, key: material, geo };
}
