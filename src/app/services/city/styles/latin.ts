import { LATIN_ROOF_DECKS } from './latin-roofs';
import { sacredPortal, sacredRose } from '../sacred-portal';
import { withDistrictBuildings } from './district-mix';
import { rooftopTank } from '../rooftop-tank';
import { HOUSE_LOOKS_LATIN, PLATES_LATIN, WALLS_LATIN } from '../../../models/palette';
import { WALL_T, belfryGeo, discFaceGeo, domeGeo, gableEnds, gableRoof, letterRow, latticeGeo, signIndex } from '../building-kit';
import {
  GROUND_H, Job, band, corners, eachFace, entrance, face, flatRoof, groundFaces, pitchedTop, recessedCore, recessedShopCore, retailGlazing, ridgeAlongStreet, shellFaces, shopfront, shopWord, upperFaces, vitrine,
} from '../facade-parts';
import { rooftopWater } from '../zone-buildings';
import { FICUS, IPE, JACARANDA, PALM } from '../flora';
import type { BuildingStyle } from './style';
import { streetShopPilot } from '../storefront';

function buildColonial(job: Job): void {
  const { p, h } = job;
  const painted: Job = { ...job, frame: job.trim };
  shopfront(shellFaces(painted, 'arched', 3, shopWord(p, 9)));
  corners(job);
  band(job, job.trim, h - 0.1, 0.2, 0.1);
  pitchedTop(job, 'laClay', ridgeAlongStreet(job, p.roll(60)), 0.6, Math.min(2.4, Math.min(p.w, p.d) * 0.2));
}

function buildCasario(job: Job): void {
  const { p, h, floors } = job;
  const shop = p.roll(61) < 0.5;
  const roughcast = job.wall === 'laWhite' && !shop;
  const olive = job.accent === 'laGreen';
  const wall = roughcast ? (olive ? 'laRoughCream' : 'laRoughSand') : job.wall;
  const upper: Job = { ...job, wall, frame: job.trim };
  const groundWall = roughcast ? 'laConcrete' : p.roll(69) < 0.25 ? 'laBrick' : wall;
  const ground: Job = { ...upper, wall: groundWall };
  const retail = shop ? recessedShopCore(ground, shopWord(p, 9)) : undefined;
  if (!retail) p.box(job.windowSurface ?? 'shopGlass', 0, h / 2, 0, p.w - 2 * WALL_T, h, p.d - 2 * WALL_T);
  upperFaces(upper, 'tall', 2.6);
  groundFaces(ground);
  if (shop) shopfront(retail ?? ground, floors > 4 && p.roll(63) >= 0.5 ? 'none' : 'auto');
  else entrance(ground);
  corners({ ...job, trim: roughcast ? (olive ? 'laBandOlive' : 'laBandOchre') : job.trim });
  flatRoof(upper);
}

function buildModernist(job: Job): void {
  const { p, h, floors, trim } = job;
  const concrete: Job = { ...job, wall: 'laConcrete', trim: 'laTrimConcrete' };
  const market = signIndex('MERCADO');
  const retail = recessedShopCore(concrete, market);
  if (!retail) p.box('shopGlass', 0, h / 2, 0, p.w - 2 * WALL_T, h, p.d - 2 * WALL_T);
  upperFaces(concrete, 'ribbon', 3.2);
  groundFaces(concrete);
  const open = p.w - 2;
  vitrine(retail ?? concrete, open, GROUND_H - 0.5, 0, market);
  for (const s of [-1, 1]) p.box('laConcrete', s * (open / 2 + 0.5), GROUND_H / 2, p.d / 2 - 0.15, 1, GROUND_H, 0.3);
  p.box('laConcrete', 0, GROUND_H - 0.25, p.d / 2 - 0.15, open, 0.5, 0.3);
  const rows = floors - 1;
  if (rows > 0) {
    const tall = h - GROUND_H;
    const finHeight = tall - 0.04;
    eachFace(job, (span, u, v, nu, nv) => {
      p.piece(trim, latticeGeo(span, 0.4), u + nu * 0.34, GROUND_H, v + nv * 0.34, span, tall, 1, nu, nv);
      for (const s of [-1, 1]) {
        const along = s * (span / 2 - 0.05);
        p.box(trim, u + (nu === 0 ? along : nu * 0.18), GROUND_H + finHeight / 2, v + (nu === 0 ? nv * 0.18 : along), nu === 0 ? 0.1 : 0.36, finHeight, nu === 0 ? 0.36 : 0.1);
      }
    });
  }
  corners(concrete);
  flatRoof(concrete);
  p.roof.reserve(0, -p.d / 5, p.w * 0.5, p.d * 0.3, h, 2.8);
  p.box('laConcrete', 0, h + 1.4, -p.d / 5, p.w * 0.5, 2.8, p.d * 0.3);
  rooftopTank(p, 'shopTank', p.w / 4, p.d / 5, h + 0.1, 2.4, 2.6);
}

function churchRoof(job: Job, tower: number): void {
  const { p, h, wall, trim } = job;
  const eave = job.freeLeft && job.freeRight ? 0.4 : 0;
  const rearEave = job.back ? 0.4 : 0;
  const naveWidth = p.w + 2 * eave;
  const naveDepth = p.d - tower;
  const rise = Math.min(4, p.w * 0.2);
  const drop = rise * (2 * eave / naveWidth);
  const frontWidth = p.w - 2 * tower;
  const frontRise = rise * (frontWidth / naveWidth);
  const frontBase = h + rise - drop - frontRise;
  const front = p.d / 2;

  p.piece(wall, gableEnds(), 0, h, -tower / 2, naveDepth, rise - drop, p.w, 1, 0);
  p.piece('laClay', gableRoof(), 0, h - drop, -(tower + rearEave) / 2, naveDepth + rearEave, rise, naveWidth, 1, 0);
  p.piece(wall, gableEnds(), 0, frontBase, front - tower / 2, tower, frontRise, frontWidth, 1, 0);
  p.piece('laClay', gableRoof(), 0, frontBase, front - tower / 2, tower, frontRise, frontWidth, 1, 0);
  p.box(wall, 0, (h + frontBase) / 2, front - WALL_T / 2, frontWidth, frontBase - h, WALL_T);
  const ridge = p.d + rearEave - (job.reservationGeometry ? 0 : 0.13);
  p.box(trim, 0, h + rise - drop + 0.02, -rearEave / 2, 0.34, 0.12, ridge);
}

/** Igreja colonial: portada alta, sineira e coruchéu. A marquise de aço e a cúpula de caixa d'água liam como prédio. */
function buildChurch(job: Job): void {
  const { p, h, trim } = job;
  const front = p.d / 2;
  if (job.reservationGeometry) {
    shellFaces(job, 'arched', 4.2);
    face(job, 'tall', 4.2, p.w, 0, front, 0, 1, 0, GROUND_H, 1, true);
    p.box(trim, 0, 1.8, front + 0.03, 2.8, 3.6, 0.06);
    p.box('houseDoor', 0, 1.65, front + 0.06, 2, 3.3, 0.08);
    corners(job);
  } else {
    const walls = { ...job, openCorners: true, exteriorWallOnly: true };
    recessedCore(job, 0.52);
    upperFaces(walls, 'arched', 4.2);
    groundFaces(walls);
    sacredPortal(job, 'round');
  }
  const tower = Math.min(p.w * 0.24, 5);
  churchRoof(job, tower);
  const bell = h + 6.4;
  for (const s of [-1, 1]) {
    const u = s * (p.w / 2 - tower / 2), v = front - tower / 2;
    p.box(job.wall, u, h + 3.2, v, tower, 6.4, tower);
    p.box(trim, u, h + 2.4, v, tower + 0.3, 0.2, tower + 0.3);
    p.piece('shopFrame', belfryGeo(), u, h + 2.8, v, tower, 3.2, tower, 0, 1);
    p.box(trim, u, bell + 0.1, v, tower + 0.4, 0.2, tower + 0.4);
    p.piece(trim, domeGeo(), u, bell + 0.2, v, tower * 0.9, tower * 0.58, tower * 0.9, 0, 1);
  }
  const eye = Math.min(1.8, (p.w - 2 * tower) * 0.2);
  if (job.reservationGeometry) {
    p.piece(trim, discFaceGeo(), 0, h + 1.5, front, eye + 0.4, eye + 0.4, 0.06, 0, 1);
    p.piece('shopGlass', discFaceGeo(), 0, h + 1.5, front, eye, eye, 0.1, 0, 1);
  } else sacredRose(job, h + 1.5, eye + 0.4);
}

function buildVilaShop(job: Job): void {
  const { storefrontPilot } = job;
  const framed = retailGlazing({ ...job, frame: job.trim });
  upperFaces(framed, 'std', 3.1);
  groundFaces(framed);
  if (storefrontPilot === 'bakery' || storefrontPilot === 'bookshop') {
    streetShopPilot(job, storefrontPilot);
  } else {
    shopfront(framed);
  }
  corners(job);
  flatRoof(job);
  rooftopWater(job, 'shopTank');
}

export const LATIN: BuildingStyle = {
  key: 'latin',
  walls: WALLS_LATIN,
  civicWall: ['laWhite', 'laBlue'],
  faceWindows: ['tall', 'std', 'square'],
  roofDecks: LATIN_ROOF_DECKS,
  roofLife: ['laundry', 'planters', 'laundry', 'pads'],
  flora: [PALM, IPE, JACARANDA, FICUS, PALM],
  seats: ['seatGreen', 'seatYellow', 'seatRed'],
  tileRoofs: ['laClay', 'houseRoofClay', 'houseRoofBrown'],
  shedRoofs: ['laClay', 'shopSteel'],
  plates: PLATES_LATIN,
  sign: letterRow,
  mixes: withDistrictBuildings({
    downtown: [['modernist', 0.38], ['tower', 0.14], ['hotel', 0.12], ['casario', 0.14], ['shop', 0.14], ['pencil', 0.08]],
    commercial: [['shop', 0.19], ['mall', 0.15], ['casario', 0.18], ['colonial', 0.14], ['modernist', 0.14], ['market', 0.12], ['pencil', 0.08]],
    residential: [['casario', 0.21], ['terraceFlats', 0.17], ['colonial', 0.3], ['modernist', 0.18], ['shop', 0.14]],
    suburb: [['colonial', 0.5], ['casario', 0.3], ['shop', 0.2]],
    industrial: [['warehouse', 0.28], ['freightDepot', 0.18], ['factory', 0.2], ['containers', 0.14], ['silos', 0.08], ['market', 0.12]],
    civic: [['temple', 0.18], ['observatory', 0.09], ['memorial', 0.07], ['school', 0.26], ['museum', 0.18], ['civic', 0.22]],
  }),
  fallback: ['shop', 'colonial'],
  recipes: { colonial: buildColonial, casario: buildCasario, modernist: buildModernist, temple: buildChurch, shop: buildVilaShop },
  houseTypes: ['hip', 'gableU', 'modern', 'shed', 'saltbox'],
  houseLooks: HOUSE_LOOKS_LATIN,
  evenRow: false,
};
