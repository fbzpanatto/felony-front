import { sacredPortal } from '../sacred-portal';
import { withDistrictBuildings } from './district-mix';
import { HOUSE_LOOKS, SHOP_PLATES, SHOP_WALLS } from '../../../models/palette';
import { glyphRow, pagodaRoof } from '../building-kit';
import { GROUND_H, Job, entrance, groundFaces } from '../facade-parts';
import { HOUSE_TYPES } from '../house-body';
import { CHERRY, FICUS, OAK, PINE } from '../flora';
import type { BuildingStyle } from './style';

function buildPagoda(job: Job): void {
  const { p, trim } = job;
  const levels = 3 + Math.floor(p.roll(70) * 2);
  const roof = p.pick(['houseRoofSlate', 'houseRoofTeal'], 71);
  const story = 2.9;
  const hallRise = 2.2;
  const size = Math.min(14, Math.min(p.w, p.d) * 0.62);
  p.box('shopGlass', 0, GROUND_H / 2, 0, p.w - 1, GROUND_H, p.d - 1);
  groundFaces(job.reservationGeometry ? job : { ...job, openCorners: true, exteriorWallOnly: true });
  if (job.reservationGeometry) entrance(job);
  else sacredPortal(job, 'timber');
  p.box(trim, 0, GROUND_H + 0.12, 0, p.w, 0.24, p.d);
  p.piece(roof, pagodaRoof(), 0, GROUND_H + 0.2, 0, p.w + 1.4, hallRise, p.d + 1.4, 0, 1);
  const start = GROUND_H + hallRise - 0.5;
  for (let i = 0; i < levels; i++) {
    const s = size * (1 - i * 0.15);
    const y = start + i * story;
    p.box('shopWallUmber', 0, y + story / 2, 0, s * 0.6, story, s * 0.6);
    p.box(trim, 0, y + story * 0.14, 0, s * 0.72, 0.14, s * 0.72);
    p.box('shopWood', 0, y + story - 0.42, 0, s * 0.82, 0.4, s * 0.82);
    p.piece(roof, pagodaRoof(), 0, y + story - 0.28, 0, s * 1.16, story * 0.56, s * 1.16, 0, 1);
  }
  const top = start + levels * story;
  p.box('shopSteel', 0, top + 1.3, 0, 0.18, 3.2, 0.18);
  for (const y of [0.9, 1.3, 1.7]) p.box('shopSteel', 0, top + y, 0, 0.6, 0.06, 0.6);
}

export const JAPANESE: BuildingStyle = {
  key: 'japanese',
  walls: SHOP_WALLS,
  civicWall: ['shopWallCream', 'shopCream'],
  faceWindows: ['std', 'std', 'tall', 'wide', 'square'],
  roofDecks: ['shopRoof', 'jpDeckGreen', 'shopRoofLight', 'jpDeckGreen', 'shopRoofGravel'],
  roofLife: ['vents', 'planters', 'pads', 'vents'],
  flora: [CHERRY, FICUS, PINE, OAK, CHERRY],
  seats: ['seatRed', 'seatBlue'],
  tileRoofs: ['houseRoofSlate', 'houseRoofBrown', 'houseRoofClay', 'houseRoofTeal'],
  shedRoofs: ['shopSteel', 'houseRoofSlate', 'houseRoofTeal'],
  plates: SHOP_PLATES,
  sign: glyphRow,
  mixes: withDistrictBuildings({
    commercial: [['shop', 0.19], ['mall', 0.15], ['pencil', 0.16], ['office', 0.2], ['pitched', 0.14], ['parking', 0.08], ['warehouse', 0.08]],
    residential: [['apartment', 0.19], ['terraceFlats', 0.17], ['shop', 0.26], ['pitched', 0.26], ['pencil', 0.08], ['parking', 0.04]],
    industrial: [['warehouse', 0.16], ['freightDepot', 0.18], ['factory', 0.2], ['containers', 0.16], ['silos', 0.1], ['parking', 0.1], ['shop', 0.1]],
    downtown: [['tower', 0.26], ['office', 0.22], ['hotel', 0.12], ['pencil', 0.16], ['shop', 0.16], ['parking', 0.08]],
    suburb: [['pitched', 0.5], ['shop', 0.3], ['apartment', 0.2]],
    civic: [['civic', 0.14], ['observatory', 0.09], ['memorial', 0.07], ['school', 0.28], ['temple', 0.22], ['museum', 0.2]],
  }),
  fallback: ['shop', 'pitched'],
  recipes: { temple: buildPagoda },
  houseTypes: HOUSE_TYPES,
  houseLooks: HOUSE_LOOKS,
  evenRow: false,
};
