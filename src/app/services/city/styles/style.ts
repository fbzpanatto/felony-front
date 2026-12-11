import type { BufferGeometry } from 'three';
import type { WindowKind } from '../building-kit';
import type { Job } from '../facade-parts';
import type { TreeKind } from '../flora';
import type { HouseType } from '../house-body';

export type StyleKey = 'japanese' | 'american' | 'european' | 'latin' | 'german' | 'russian' | 'indian' | 'chinese' | 'korean' | 'french' | 'portuguese';

export type Zone = 'downtown' | 'commercial' | 'residential' | 'suburb' | 'industrial' | 'civic';

export type BuildingType =
  'shop' | 'pencil' | 'apartment' | 'office' | 'warehouse' | 'parking' | 'pitched' | 'civic' |
  'tower' | 'hotel' | 'mall' | 'market' | 'school' | 'museum' | 'stadium' | 'factory' | 'silos' | 'containers' |
  'temple' | 'clockTower' | 'freightDepot' | 'terraceFlats' | 'observatory' | 'memorial' |
  'rowHomes' | 'gardenVilla' | 'slabBlock' | 'setbackTower' | 'supermarket' | 'cinema' | 'bank' | 'cornerRestaurant' | 'shoppingParade' |
  'workshop' | 'logisticsCenter' | 'hospital' | 'library' | 'theater' | 'policeStation' | 'busTerminal' | 'waterTower' |
  'fachwerk' | 'rathaus' | 'russianBlock' | 'orthodoxHall' | 'haveli' | 'chhatriHall' | 'chineseShop' | 'guildHall' |
  'hanok' | 'hanokHall' | 'frenchCafe' | 'chateau' | 'pombaline' | 'azulejoHall' |
  'walkup' | 'mainStreet' | 'artDeco' | 'diner' |
  'haussmann' | 'palazzo' | 'gabled' |
  'colonial' | 'casario' | 'modernist';

export type Mix = ReadonlyArray<readonly [BuildingType, number]>;
export type Recipe = (job: Job) => void;

export type RoofLife = 'planters' | 'vents' | 'pads' | 'pots' | 'laundry';

export interface BuildingStyle {
  readonly key: StyleKey;
  readonly walls: ReadonlyArray<readonly [string, string]>;
  readonly civicWall: readonly [string, string];
  readonly faceWindows: readonly WindowKind[];
  readonly roofDecks: readonly string[];
  readonly roofLife: readonly RoofLife[];
  readonly flora: readonly TreeKind[];
  readonly seats: readonly string[];
  readonly tileRoofs: readonly string[];
  readonly shedRoofs: readonly string[];
  readonly plates: ReadonlyArray<readonly [string, string]>;
  readonly sign: (variant: number, vertical: boolean) => BufferGeometry;
  readonly mixes: Readonly<Record<Zone, Mix>>;
  readonly fallback: readonly [BuildingType, BuildingType];
  readonly recipes: Readonly<Partial<Record<BuildingType, Recipe>>>;
  readonly houseTypes: readonly HouseType[];
  readonly houseLooks: ReadonlyArray<readonly [string, string, string]>;
  /** Fileira com a mesma altura de ponta a ponta, como o gabarito de um bulevar. */
  readonly evenRow: boolean;
}
