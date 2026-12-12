import { withDistrictBuildings } from './district-mix';
import { HOUSE_LOOKS_AMERICAN, PLATES_AMERICAN, WALLS_AMERICAN } from '../../../models/palette';
import { FLOOR_H, finPanel, letterRow, signIndex } from '../building-kit';
import { GROUND_H, Job, acBank, acUnit, band, bayCols, corners, cornice, eachFace, eaveRect, entryShell, entrySign, flatRoof, groundFaces, officeJob, shopWord, roofCap, shellFaces, shopfront, tier, upperFaces, vitrine } from '../facade-parts';
import { rooftopWater } from '../zone-buildings';
import { FICUS, MAPLE, OAK, PINE } from '../flora';
import type { BuildingStyle } from './style';
import { recessedLobby } from '../storefront';

function buildWalkup(job: Job): void {
  const { p, h } = job;
  if (p.roll(40) < 0.5) {
    shopfront(shellFaces(job, 'tall', 2.8, shopWord(p, 9)));
  } else entryShell(job, 'tall', 2.8);
  corners(job);
  flatRoof(job);
  const crown = eaveRect(job, 0.25);
  p.box(job.trim, crown.u, h + 0.55, p.d / 2 + 0.2, crown.su, 0.5, 0.6);
  p.box(job.trim, 0, GROUND_H + 0.1, p.d / 2 + 0.06, p.w + 0.1, 0.2, 0.14);
  rooftopWater(job, 'shopWood');
}

function buildMainStreet(job: Job): void {
  const { p, h } = job;
  const word = shopWord(p, 43);
  shopfront(shellFaces(job, 'std', 3.1, word), 'auto', word);
  corners(job);
  flatRoof(job);
  acBank(job, h + 0.1);
  const crest = p.w * (0.5 + p.roll(43) * 0.3);
  p.box(job.wall, 0, h + 1.2, p.d / 2 - 0.13, crest, 1.1, 0.26);
  p.box(job.trim, 0, h + 1.8, p.d / 2 - 0.13, crest + 0.3, 0.14, 0.4);
}

function buildArtDeco(job: Job): void {
  const { p, h, floors } = job;
  const office = officeJob(job);
  const lower = GROUND_H + Math.max(1, floors - 4) * FLOOR_H;
  const base: Job = { ...job, h: lower, floors: Math.round((lower - GROUND_H) / FLOOR_H) + 1 };
  upperFaces({ ...base, exteriorWallOnly: true }, 'tall', 2.6);
  groundFaces(base);
  recessedLobby(base, 'office');
  entrySign(base, Math.min(7, p.w * 0.45), 44);
  band(job, office.trim, lower + 0.1, 0.2, 0.15);
  const midTop = lower + 2 * FLOOR_H;
  const w1 = p.w - 3, d1 = p.d - 3;
  tier(job, w1, d1, lower, Math.min(midTop, h), 'tall', 2.6);
  roofCap({ ...job, trim: office.trim }, 0, 0, w1, d1, Math.min(midTop, h));
  const top = h;
  if (midTop < top) {
    const w2 = w1 - 3, d2 = d1 - 3;
    tier(office, w2, d2, midTop, top, 'tall', 2.6);
    roofCap(office, 0, 0, w2, d2, top);
    p.box(office.wall, 0, top + 0.8, 0, w2 - 2, 1.4, d2 - 2);
    roofCap(office, 0, 0, w2 - 2, d2 - 2, top + 1.5, 0.35);
  }
  p.box('shopSteel', 0, h + 3.8, 0, 0.2, 4.4, 0.2);
}

function buildDiner(job: Job): void {
  const { p, h } = job;
  const chrome: Job = { ...job, wall: 'shopSteel', trim: 'shopCream' };
  shellFaces(chrome, 'ribbon', 3.4);
  const open = p.w - 1.4;
  vitrine(chrome, open, GROUND_H - 0.9, 0, signIndex('LANCHES'));
  p.box('shopSteel', 0, GROUND_H - 0.45, p.d / 2 - 0.15, open, 0.9, 0.3);
  for (const s of [-1, 1]) p.box('shopSteel', s * (p.w / 2 - 0.35), GROUND_H / 2, p.d / 2 - 0.15, 0.7, GROUND_H, 0.3);
  p.box('shopPlateRed', 0, h - 0.45, p.d / 2 + 0.06, p.w + 0.1, 0.34, 0.14);
  p.box('signRed', 0, 1.02, p.d / 2 + 0.06, p.w, 0.12, 0.1);
  cornice(chrome, h + 0.1, 0.45);
  p.box('shopRoof', 0, h + 0.34, 0, p.w - 0.3, 0.06, p.d - 0.3);
  p.box('shopPipe', p.w / 2 - 1.8, h + 1.8, 0, 0.2, 3.2, 0.2);
  frontPlateTop(job, p.w / 2 - 1.8, h + 3.5);
}

/** Concrete and metal office: textured concrete frame, dark metal fins on every face, glazed lobby. */
function buildOffice(job: Job): void {
  const { p, h } = job;
  const office: Job = { ...job, wall: 'amWallConcrete', trim: 'amTrimGrey', frame: 'shopFrame' };
  if (office.lobbyFinish) entryShell(office, 'ribbon', 3.3);
  else shellFaces(office, 'ribbon', 3.3);
  eachFace(office, (span, u, v, nu, nv) => {
    const fins = finPanel(bayCols(span, 3.3), 0.09);
    if (fins) p.piece('shopFrame', fins, u, GROUND_H, v, span, h - GROUND_H, 1, nu, nv);
  });
  if (!office.lobbyFinish) shopfront(office, 'none', shopWord(p, 47));
  band(office, office.trim, GROUND_H + 0.1, 0.2, 0.12);
  corners({ ...office, trim: 'shopFrame' }, 0.18);
  flatRoof(office);
  acUnit(p, -p.w * 0.3, -p.d * 0.25, h + 0.1, 1.6);
  acUnit(p, p.w * 0.3, -p.d * 0.1, h + 0.1, 1.6);
}

function frontPlateTop(job: Job, u: number, y: number): void {
  const { p } = job;
  p.box('shopPlateRed', u, y, 0, 3.4, 1.3, 0.22);
  p.piece('signWhite', letterRow(signIndex('LANCHES'), false), u, y, 0.12, 3, 0.9, 1, 0, 1);
}

export const AMERICAN: BuildingStyle = {
  key: 'american',
  walls: WALLS_AMERICAN,
  civicWall: ['amWallTan', 'amTrimTan'],
  faceWindows: ['tall', 'std', 'std', 'wide'],
  roofDecks: ['shopRoof', 'shopRoofGravel', 'amDeckSilver'],
  roofLife: ['vents', 'pads', 'vents', 'pots'],
  flora: [MAPLE, OAK, PINE, FICUS],
  seats: ['seatBlue', 'seatRed'],
  tileRoofs: ['amRoofClay', 'amRoofClay', 'amRoofShingle', 'amRoofDark', 'amRoofGreen'],
  shedRoofs: ['shopSteel', 'amRoofDark'],
  plates: PLATES_AMERICAN,
  sign: letterRow,
  mixes: withDistrictBuildings({
    downtown: [['artDeco', 0.28], ['tower', 0.2], ['walkup', 0.2], ['hotel', 0.12], ['mainStreet', 0.1], ['parking', 0.1]],
    commercial: [['mainStreet', 0.27], ['mall', 0.15], ['walkup', 0.2], ['diner', 0.1], ['office', 0.14], ['parking', 0.08], ['hotel', 0.06]],
    residential: [['walkup', 0.39], ['terraceFlats', 0.17], ['mainStreet', 0.2], ['apartment', 0.14], ['diner', 0.1]],
    suburb: [['mainStreet', 0.5], ['diner', 0.3], ['walkup', 0.2]],
    industrial: [['warehouse', 0.16], ['freightDepot', 0.18], ['factory', 0.24], ['silos', 0.14], ['containers', 0.18], ['parking', 0.1]],
    civic: [['civic', 0.14], ['observatory', 0.09], ['memorial', 0.07], ['school', 0.3], ['museum', 0.2], ['clockTower', 0.1], ['temple', 0.1]],
  }),
  fallback: ['mainStreet', 'diner'],
  recipes: { walkup: buildWalkup, mainStreet: buildMainStreet, artDeco: buildArtDeco, diner: buildDiner, office: buildOffice },
  houseTypes: ['hip', 'gableU', 'cross', 'dormer', 'gableV', 'saltbox'],
  houseLooks: HOUSE_LOOKS_AMERICAN,
  evenRow: false,
};
