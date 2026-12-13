import { sacredPortal, sacredRose } from '../sacred-portal';
import { withDistrictBuildings } from './district-mix';
import { HOUSE_LOOKS_EUROPEAN, PLATES_EUROPEAN, WALLS_EUROPEAN } from '../../../models/palette';
import {
  CORNER_SEAM, FLOOR_H, WALL_T, arcadePanel, belfryGeo, discFaceGeo, dormerRow, framePanel, hipRoof, letterRow, mansardGeo, mullionGeo, pyramidGeo, shutterPanel,
} from '../building-kit';
import {
  BAY_M, GROUND_H, Job, band, bayCols, corners, eachFace, eaveRect, entrance, flatRoof, frontPlate, groundFaces, pitchedTop, recessedCore, ridgeAlongStreet, shellFaces, shopfront, upperFaces, shopWord,
} from '../facade-parts';
import { residentialFront } from './street-front';
import { CYPRESS, FICUS, OAK, POPLAR } from '../flora';
import type { BuildingStyle } from './style';

const MANSARD_H = 2.9;

function chimneyStack(job: Job, u: number, base: number): void {
  const { p } = job;
  p.box('shopChimney', u, base + 1, 0, 0.9, 3, 2.2);
  p.box(job.trim, u, base + 2.55, 0, 1.1, 0.14, 2.4);
}

function buildHaussmann(job: Job): void {
  const { p, h, floors } = job;
  const body: Job = { ...job, h: h - FLOOR_H, floors: floors - 1 };
  shopfront(shellFaces(body, 'tall', 2.7, shopWord(p, 9)));
  corners(body);
  const top = body.h;
  p.box(job.trim, 0, GROUND_H + 0.08, p.d / 2 + 0.08, p.w + 0.1, 0.18, 0.16);
  band(body, job.trim, top + 0.17, 0.14, 0.28);
  band(body, job.wall, top + 0.05, 0.1, 0.14);
  const fx = Math.round((1.3 / p.w) * 100) / 100, fz = Math.round((1.3 / p.d) * 100) / 100;
  p.piece('euZinc', mansardGeo(fx, fz), 0, top + 0.2, 0, p.w, MANSARD_H, p.d, 0, 1);
  const cols = Math.max(2, Math.min(6, Math.round(p.w / 3)));
  p.piece('euTrimLime', dormerRow(cols, false), 0, top + 0.55, p.d / 2 - 0.66, p.w - 1, 1.4, 1, 0, 1);
  p.piece('shopGlass', dormerRow(cols, true), 0, top + 0.55, p.d / 2 - 0.66, p.w - 1, 1.4, 1, 0, 1);
  chimneyStack(job, -p.w / 2 + 1.2, top + MANSARD_H);
  chimneyStack(job, p.w / 2 - 1.2, top + MANSARD_H);
}

function buildPalazzo(job: Job): void {
  const { p, h, floors } = job;
  const shutter = p.pick(['euShutterGreen', 'euShutterBrown'], 50);
  recessedCore(job, 1.25);
  upperFaces({ ...job, exteriorWallOnly: true }, 'tall', 3);
  groundFaces(job);
  const rows = floors - 1;
  if (rows > 0) eachFace(job, (span, u, v, nu, nv) => {
    if (nu < 0 ? !job.freeLeft : nu > 0 && !job.freeRight) return;
    p.piece(shutter, shutterPanel('tall', bayCols(span, 3), rows, -1, nv === 1 ? 3 : 2, true), u, GROUND_H, v, span, h - GROUND_H, 1, nu, nv);
  });
  const bays = Math.max(2, Math.round(p.w / 3.6));
  p.piece(job.trim, arcadePanel(bays), 0, 0, p.d / 2 + 0.02, p.w - 0.04, GROUND_H - CORNER_SEAM, 1, 0, 1);
  if (job.zone === 'residential' || job.zone === 'suburb') {
    residentialFront(job, p.d / 2 - 1.25);
  } else {
    p.box('shopInterior', 0, GROUND_H / 2, p.d / 2 - 1, p.w - 1, GROUND_H, 0.1);
    p.box('windowGlow', 0, GROUND_H / 2, p.d / 2 - 0.95, p.w - 1, GROUND_H - 0.4, 0.05);
    p.piece('shopWood', mullionGeo(bays * 2), 0, 0, p.d / 2 - 0.85, p.w - 1, GROUND_H, 1, 0, 1);
  }
  corners(job);
  p.box(job.trim, 0, GROUND_H + 0.1, p.d / 2 + 0.05, p.w + 0.1, 0.2, 0.14);
  band(job, job.trim, h + 0.09, 0.22, 0.5);
  const { u, v, su, sv } = eaveRect(job, 0.6);
  const along = su >= sv;
  p.piece(p.pick(job.style.tileRoofs, 51), hipRoof(0.4), u, h + 0.2, v, along ? su : sv, Math.min(2.6, Math.min(su, sv) * 0.2), along ? sv : su, along ? 0 : 1, along ? 1 : 0);
}

function buildGabled(job: Job): void {
  const { p } = job;
  const white: Job = { ...job, frame: 'euTrimDutch' };
  const housing = p.roll(751) < 0.6;
  const base = shellFaces(white, 'arched', 2.5, housing ? undefined : shopWord(p, 9));
  if (housing) residentialFront(base, p.d / 2);
  else shopfront(base);
  const rise = Math.min(4.2, p.w * 0.62);
  pitchedTop(job, p.pick(job.style.tileRoofs, 52), ridgeAlongStreet(job, 1), 0.4, rise);
}

function buildCathedral(job: Job): void {
  const { p, h, trim } = job;
  if (job.reservationGeometry) {
    shellFaces(job, 'arched', 3.6);
    entrance(job);
    corners(job);
  } else {
    const walls = { ...job, openCorners: true, exteriorWallOnly: true };
    recessedCore(job, 0.52);
    upperFaces(walls, 'arched', 3.6);
    groundFaces(walls);
    sacredPortal(job, 'pointed');
  }
  const joint = job.reservationGeometry ? 0 : 0.065;
  pitchedTop(job, 'euZinc', false, 0.4, Math.min(6, p.w * 0.42), joint);
  const tower = Math.min(p.w * 0.26, 5.4);
  for (const s of [-1, 1]) {
    const u = s * (p.w / 2 - tower / 2), v = p.d / 2 - tower / 2 + joint;
    p.box(job.wall, u, h + 3.4, v, tower, 6.8, tower);
    p.box(trim, u, h + 2.6, v, tower + 0.3, 0.2, tower + 0.3);
    p.piece('shopFrame', belfryGeo(), u, h + 3, v, tower, 3.4, tower, 0, 1);
    p.box(trim, u, h + 6.9, v, tower + 0.4, 0.2, tower + 0.4);
    p.piece('euZinc', pyramidGeo(), u, h + 7, v, tower * 0.9, tower * 1.25, tower * 0.9, 0, 1);
  }
  p.box(trim, 0, h + 1, p.d / 2 + 0.1, p.w - 2 * tower, 2, 0.2);
  p.piece('shopFrame', framePanel('tall', 1, 1), 0, h, p.d / 2 + 0.2, 2, 2, 1, 0, 1);
  const rose = Math.min(2.6, p.w * 0.11);
  const roseY = h + 2.2 + rose / 2;
  if (job.reservationGeometry) {
    p.piece(trim, discFaceGeo(), 0, roseY, p.d / 2, rose + 0.5, rose + 0.5, 0.06, 0, 1);
    p.piece('shopGlass', discFaceGeo(), 0, roseY, p.d / 2, rose, rose, 0.1, 0, 1);
    p.piece('windowGlow', discFaceGeo(), 0, roseY, p.d / 2, rose * 0.8, rose * 0.8, 0.12, 0, 1);
  } else sacredRose(job, roseY, rose + 0.5, true);
}

function buildPiazzaBlock(job: Job): void {
  shopfront(shellFaces(job, 'std', BAY_M, shopWord(job.p, 9)));
  corners(job);
  flatRoof(job);
  if (job.reservationGeometry) frontPlate(job, job.h + 0.42, job.p.w * 0.5, 0.6, 53, 0.1, shopWord(job.p, 9));
}

export const EUROPEAN: BuildingStyle = {
  key: 'european',
  walls: WALLS_EUROPEAN,
  civicWall: ['euWallLime', 'euTrimLime'],
  faceWindows: ['tall', 'tall', 'std'],
  roofDecks: ['euDeckLead', 'shopRoofGravel', 'euDeckLead', 'shopRoofLight'],
  roofLife: ['pots', 'planters', 'pots', 'pads'],
  flora: [FICUS, POPLAR, OAK, CYPRESS],
  seats: ['seatBlue', 'seatGreen'],
  tileRoofs: ['euTerracotta', 'euZinc', 'houseRoofClay'],
  shedRoofs: ['euZinc', 'shopSteel'],
  plates: PLATES_EUROPEAN,
  sign: letterRow,
  mixes: withDistrictBuildings({
    downtown: [['haussmann', 0.58], ['palazzo', 0.14], ['hotel', 0.1], ['tower', 0.1], ['market', 0.08]],
    commercial: [['haussmann', 0.21], ['mall', 0.15], ['palazzo', 0.3], ['gabled', 0.22], ['shop', 0.12]],
    residential: [['palazzo', 0.17], ['terraceFlats', 0.17], ['gabled', 0.32], ['haussmann', 0.24], ['shop', 0.1]],
    suburb: [['gabled', 0.5], ['palazzo', 0.3], ['pitched', 0.2]],
    industrial: [['warehouse', 0.24], ['freightDepot', 0.18], ['factory', 0.26], ['containers', 0.14], ['silos', 0.08], ['market', 0.1]],
    civic: [['temple', 0.14], ['observatory', 0.09], ['memorial', 0.07], ['museum', 0.28], ['clockTower', 0.14], ['school', 0.14], ['civic', 0.14]],
  }),
  fallback: ['shop', 'gabled'],
  recipes: { haussmann: buildHaussmann, palazzo: buildPalazzo, gabled: buildGabled, temple: buildCathedral, shop: buildPiazzaBlock },
  houseTypes: ['mansard', 'gableV', 'dormer', 'hip'],
  houseLooks: HOUSE_LOOKS_EUROPEAN,
  evenRow: true,
};
