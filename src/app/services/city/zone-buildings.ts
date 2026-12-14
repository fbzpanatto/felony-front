import { rooftopTank } from './rooftop-tank';
import { sacredPortal } from './sacred-portal';
import { recessedCore } from './facade-core';
import {
  FLOOR_H, WALL_T, arcadePanel, barrelRoof, belfryGeo, chimneyGeo, clockHandsGeo, colonnadeGeo, containerGeo, discFaceGeo, domeGeo, drumGeo,
  finPanel, gablePrism, gableRoof, pilasterPanel, pyramidGeo, shedRoof, shutterGeo, siloGeo, signIndex,
} from './building-kit';
import { floodBank, standGeo } from './park-kit';
import {
  BAY_M, GROUND_H, Job, PARAPET_H, PARAPET_T, acUnit, band, bayCols, civicCornerPiers, corners, eachFace, eaveRect, entrance, entryShell, entrySign, face, flatRoof, frontPlate, shopWord, groundFaces, industrialShell, industrialStreetFront, officeJob, parapet, pitchedTop, plantRoom, roofKit,
  sawtooth, shellFaces, tier, upperFaces, vitrine,
} from './facade-parts';
import type { BuildingType, Recipe } from './styles/style';
import { recessedLobby } from './storefront';
import { outlinedSign } from './market-vila-sign';

const CONTAINER_KEYS: readonly string[] = ['contRed', 'contBlue', 'contGreen', 'contOrange', 'contGrey'];
const CONTAINER_H = 2.6;
const CROWN_INSET = 1.9;

export function buildTower(job: Job): void {
  const { p, h, floors } = job;
  const office = officeJob(job);
  const split = GROUND_H + Math.max(1, floors - 3) * FLOOR_H;
  const base: Job = { ...office, h: split, floors: Math.round((split - GROUND_H) / FLOOR_H) + 1 };
  entryShell(base, 'ribbon', 3.6);
  eachFace(base, (span, u, v, nu, nv) => {
    if (nv <= 0) return;
    const fins = finPanel(bayCols(span, 3.6), 0.09);
    if (fins) p.piece(office.trim, fins, u, GROUND_H, v, span, split - GROUND_H, 1, nu, nv);
  });
  entrySign(base, Math.min(8, p.w * 0.5), 7);
  p.box(p.pick(job.style.roofDecks, 80), 0, split + 0.05, 0, p.w - PARAPET_T, 0.1, p.d - PARAPET_T);
  parapet(office, p.w, p.d, split);
  const w = p.w - 2 * CROWN_INSET, d = p.d - 2 * CROWN_INSET;
  tier(office, w, d, split, h, 'ribbon', 3.6);
  eachFace(job, (span, u, v, nu, nv) => {
    const fins = finPanel(bayCols(span, 3.6), 0.09);
    if (fins) p.piece(office.trim, fins, u, split, v, span, h - split, 1, nu, nv);
  }, w, d, true);
  p.box(p.pick(job.style.roofDecks, 80), 0, h + 0.05, 0, w - PARAPET_T, 0.1, d - PARAPET_T);
  parapet({ ...office, freeLeft: true, freeRight: true, back: true }, w, d, h);
  plantRoom(office, 0, 0, w * 0.5, d * 0.5, h + 0.1, 2.2);
  p.box('shopPipe', 0, h + 3.6, 0, 0.14, 4.4, 0.14);
  p.box('signRed', 0, h + 5.9, 0, 0.3, 0.3, 0.3);
}

export function buildHotel(job: Job): void {
  const { p, h } = job;
  upperFaces({ ...job, exteriorWallOnly: true }, 'wide', 3.2);
  groundFaces(job);
  recessedLobby(job, 'hotel');
  corners(job);
  flatRoof(job);
  p.box(job.trim, 0, GROUND_H + 0.1, p.d / 2 + 0.1, p.w, 0.2, 0.2);
  p.piece('centralBronze', job.style.sign(signIndex('HOTEL'), false), 0, GROUND_H - 0.25, p.d / 2 + 0.025, Math.min(3.2, p.w * 0.22), 0.34, 1, 0, 1);
  roofKit(job);
}

export function buildMall(job: Job): void {
  const { p, h, trim } = job;
  const word = shopWord(p, 90);
  const retail = shellFaces(job, 'ribbon', 6.2, word);
  const front = p.d / 2;
  const open = p.w * 0.86;
  vitrine(retail, open, GROUND_H - 0.6, 0, word);
  for (const s of [-1, 1]) p.box(job.wall, s * (open / 2 + (p.w - open) / 4), GROUND_H / 2, front - WALL_T / 2, (p.w - open) / 2, GROUND_H, WALL_T);
  p.box(job.wall, 0, GROUND_H - 0.3, front - WALL_T / 2, open, 0.6, WALL_T);
  p.box(trim, 0, GROUND_H + 0.1, front + 0.5, p.w + 0.1, 0.2, 1.4);
  corners(job);
  flatRoof(job);
  const atrium = Math.min(10, p.w * 0.3);
  p.roof.reserve(0, 0, atrium + 0.4, p.d * 0.5 + 0.4, h, 3.6);
  p.box('shopGlass', 0, h + 1, 0, atrium, 2, p.d * 0.5);
  p.piece('shopSkylight', barrelRoof(), 0, h + 2, 0, atrium + 0.4, 1.6, p.d * 0.5 + 0.4, 1, 0);
  if (job.reservationGeometry) frontPlate(job, h + 1.1, Math.min(14, p.w * 0.5), 1.7, 89);
  else frontPlate(job, GROUND_H - 0.25, Math.min(7, p.w * 0.5), 0.4, 89, 0, word);
  acUnit(p, -p.w * 0.36, -p.d * 0.3, h + 0.1, 2);
  acUnit(p, p.w * 0.36, -p.d * 0.3, h + 0.1, 2);
  acUnit(p, p.w * 0.36, p.d * 0.3, h + 0.1, 2);
}

export function buildMarket(job: Job): void {
  const { p, h, trim } = job;
  p.box('shopGlass', 0, h / 2, 0, p.w - 2 * WALL_T, h, p.d - 2 * WALL_T);
  eachFace(job, (span, u, v, nu, nv) => p.piece(job.wall, arcadePanel(Math.max(2, Math.round(span / 4.2))), u, 0, v, span, h, 1, nu, nv));
  band(job, trim, h + 0.1, 0.2, 0.2);
  const top = eaveRect(job, 0.1);
  p.piece(p.pick(job.style.shedRoofs, 90), barrelRoof(), top.u, h + 0.2, top.v, top.su, Math.min(4, p.d * 0.3), top.sv, 0, 1);
  frontPlate(job, h + 0.8, Math.min(9, p.w * 0.45), 1, 91, 0.1, signIndex('MERCADO'));
}

export function buildSchool(job: Job): void {
  const { p, h } = job;
  const reserve = job.reservationGeometry;
  entryShell(reserve ? job : { ...job, openCorners: true, entranceLayerGap: 0.025 }, 'wide', 3.4, reserve ? undefined : 0, reserve ? undefined : 1.28);
  if (reserve) corners(job);
  else civicCornerPiers(job, 0, h);
  flatRoof(job, Boolean(reserve));
  if (!reserve) p.roof.decks.push(h + 0.1);
  if (reserve) frontPlate(job, GROUND_H - 0.33, Math.min(9, p.w * 0.4), 0.5, 92, 0, signIndex('ESCOLA'));
  else p.piece('centralBlue', outlinedSign('ESCOLA', false), 0, 3.43, p.d / 2 + 0.035, Math.min(6, p.w * 0.3), 0.3, 1, 0, 1);
  const u = p.w / 2 - 2;
  p.roof.reserve(u + 0.3, p.d / 2 - 1.5, 1.8, 0.2, h, 4.8);
  p.roof.reserve(-p.w / 4, -p.d / 4, 2.2, 1.4, h + 0.1, 0.8);
  p.box('shopPipe', u, h + 2.4, p.d / 2 - 1.5, 0.12, 4.8, 0.12);
  p.box('shopCrossRed', u + 0.6, h + 4.3, p.d / 2 - 1.5, 1.2, 0.7, 0.04);
  p.box('shopUnit', -p.w / 4, h + 0.5, -p.d / 4, 2.2, 0.8, 1.4);
}

/** Pórtico recuado entre alas: colunas dentro do lote, que é sólido. */
export function buildMuseum(job: Job): void {
  const { p, h, floors, wall, trim } = job;
  const reserve = job.reservationGeometry;
  const front = p.d / 2;
  const originalDepth = Math.min(3, p.d * 0.18);
  const deep = reserve ? originalDepth : Math.min(1.55, p.d * 0.15);
  const back = front - deep;
  const width = Math.min(16, p.w * 0.5);
  const wing = (p.w - width) / 2;
  const cols = width < 12 ? 4 : 6;
  const frac = reserve ? (cols === 4 ? 0.1 : 0.065) : (cols === 4 ? 0.077 : 0.045);
  const diam = width * frac;
  const plinth = 0.45;
  const lintel = h - 1;
  const top = h + PARAPET_H + 0.3;
  p.box('shopGlass', 0, h / 2, -deep / 2, p.w - 2 * WALL_T, h, p.d - deep - 2 * WALL_T);
  upperFaces(job, 'tall', 4.4, false);
  groundFaces(job);
  for (const s of [-1, 1]) {
    const u = s * (width + wing) / 2;
    p.box('shopGlass', u, h / 2, back + deep / 2 - WALL_T, wing - 2 * WALL_T, h, deep);
    face(job, 'square', BAY_M, wing, u, front, 0, 1, 0, GROUND_H, 1, true);
    face(job, 'tall', 4.4, wing, u, front, 0, 1, GROUND_H, h - GROUND_H, floors - 1, true);
    const tuck = reserve ? 0 : 0.055;
    p.box(wall, s * ((width + WALL_T) / 2 - tuck), h / 2, back + (deep - tuck) / 2, WALL_T, h, deep - tuck);
  }
  p.box(wall, 0, h / 2, back - WALL_T / 2, width, h, WALL_T);
  p.box(trim, 0, plinth + 1.45, back + 0.03, 2.6, 2.9, 0.06);
  p.box('houseDoor', 0, plinth + 1.35, back + (reserve ? 0.06 : 0.11), 2, 2.7, 0.12);
  band(job, trim, plinth / 2, plinth, 0.1);
  const step = reserve ? 0.7 : 0.29;
  p.box(trim, 0, 0.11, front + step / 2, width + 0.6, 0.22, step);
  p.piece(trim, colonnadeGeo(cols, frac), 0, plinth, front - 0.65 * diam - (reserve ? 0.05 : 0.025), width, lintel - plinth, diam, 0, 1);
  p.box(trim, 0, (lintel + top - 0.2) / 2, back + (deep + 0.1) / 2, width + 0.3, top - 0.2 - lintel, deep + 0.1);
  p.box(trim, 0, top - 0.1, back + (deep + 0.4) / 2, width + 0.8, 0.2, deep + 0.4);
  const rise = (width + 0.8) * 0.13;
  const drop = rise * (0.25 / ((width + 0.8) / 2));
  p.piece(trim, gablePrism(), 0, top, back + (deep + 0.1) / 2, deep + 0.1, rise - drop, width + 0.3, 1, 0);
  p.piece('domeCopper', gableRoof(), 0, top - drop, back + (deep + 0.4) / 2, deep + (reserve ? 0.4 : 0.31), rise, width + (reserve ? 0.8 : 0.68), 1, 0);
  if (reserve) corners(job);
  else civicCornerPiers(job, plinth - 0.04, h);
  flatRoof(job, false);
  const drum = Math.min(7, p.w * 0.34, (p.d - originalDepth) * 0.45);
  const base = h + 0.1;
  const crown = base + 1.25;
  const lantern = drum * 0.18;
  const peak = crown + drum * 0.5;
  const domeCenter = -originalDepth / 2;
  p.piece(wall, drumGeo(), 0, base, domeCenter, drum, 1, drum, 0, 1);
  p.piece(trim, drumGeo(), 0, base + 1, domeCenter, drum + 0.5, 0.25, drum + 0.5, 0, 1);
  p.piece('domeCopper', domeGeo(), 0, crown, domeCenter, drum, drum * 0.5, drum, 0, 1);
  p.piece(trim, drumGeo(), 0, peak - 0.15, domeCenter, lantern, lantern, lantern, 0, 1);
  p.piece('domeCopper', domeGeo(), 0, peak - 0.15 + lantern, domeCenter, lantern * 1.25, lantern * 0.7, lantern * 1.25, 0, 1);
}

/** Arquibancada alta e coberta no lado longe da câmera; a de perto é baixa para não tapar o campo. */
export function buildStadium(job: Job): void {
  const { p, h, trim } = job;
  const inset = Math.min(7, Math.min(p.w, p.d) * 0.26);
  const seat = p.pick(['seatRed', 'seatBlue'], 93);
  const far = p.farEdges(0).find(([u]) => u === 0)?.[1] ?? -1;
  const rise = h - 0.5;
  p.box(job.wall, 0, 0.25, 0, p.w, 0.5, p.d);
  p.box('pitchGreen', 0, 0.56, 0, p.w - 2 * inset, 0.08, p.d - 2 * inset);
  p.box('pitchLine', 0, 0.62, 0, 0.14, 0.02, p.d - 2 * inset - 1.6);
  const stands: readonly (readonly [number, number, number, number, number, number])[] = [
    [0, far * (p.d / 2 - inset / 2), p.w, 0, far, rise],
    [0, -far * (p.d / 2 - inset / 2), p.w, 0, -far, rise * 0.45],
    [p.w / 2 - inset / 2, 0, p.d - 2 * inset, 1, 0, rise * 0.7],
    [-p.w / 2 + inset / 2, 0, p.d - 2 * inset, -1, 0, rise * 0.7],
  ];
  const rowCount = (height: number): number => Math.max(3, Math.round(height / 0.85));
  for (const [u, v, len, nu, nv, tall] of stands) {
    const rows = rowCount(tall);
    p.piece('standConcrete', standGeo(rows, false), u, 0.5, v, len, tall, inset, -nu, -nv);
    p.piece(seat, standGeo(rows, true), u, 0.5, v, len, tall, inset, -nu, -nv);
  }
  const arch = Math.min(3.6, rise * 0.45 - 0.2);
  eachFace(job, (span, u, v, nu, nv) => {
    p.box('shopGlass', u + nu * 0.03, (arch + 0.46) / 2, v + nv * 0.03, nu === 0 ? span - 0.2 : 0.06, arch + 0.46, nu === 0 ? 0.06 : span - 0.2);
    p.piece(trim, arcadePanel(Math.max(3, Math.round(span / 5))), u + nu * 0.12, 0, v + nv * 0.12, span, arch + 0.5, 1, nu, nv);
  });
  const roofY = h + 2.0, roofRise = 1.2;
  p.piece('euZinc', shedRoof(), 0, roofY, far * (p.d / 2 - inset * 0.55), p.w - 0.4, roofRise, inset * 1.15, 0, -far);
  p.box('tongueRed', 0, roofY - 0.12, far * (p.d / 2 - inset * 1.12), p.w - 0.3, 0.42, 0.14);
  const rowDepth = inset / rowCount(rise);
  p.piece('floodSteel', pilasterPanel(Math.max(4, Math.round(p.w / 7)), 0.05), 0, h, far * (p.d / 2 - rowDepth * 0.4), p.w - 0.4, roofY + roofRise - h, 1, 0, far);
  for (const [su, sv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    const u = su * (p.w / 2 - 0.5), v = sv * (p.d / 2 - rowDepth * 0.72);
    p.box('shopPipe', u, (h + 5) / 2, v, 0.3, h + 5, 0.3);
    p.piece('pitchLine', floodBank(), u, h + 4, v, 2.4, 1.2, 1, -su, -sv);
  }
  frontPlate(job, arch + 1.1, Math.min(10, p.w * 0.4), 1, 94, 0, signIndex('ESTADIO'));
}

export function buildFactory(job: Job): void {
  const { p, h, trim } = job;
  const reserve = job.reservationGeometry;
  const high: Job = { ...job, floors: 1, openCorners: !reserve };
  if (reserve) {
    industrialShell(job);
    face(high, 'square', 4.4, p.w, 0, p.d / 2, 0, 1, 2.8, h - 2.8, 1, true);
    p.piece('shopShutter', shutterGeo(), -p.w / 4, 0, p.d / 2 + 0.1, Math.min(5.4, p.w * 0.3), 3.8, 1, 0, 1);
    p.box(trim, -p.w / 4, 4.05, p.d / 2 + 0.5, Math.min(6, p.w * 0.34), 0.14, 1.2);
  } else industrialStreetFront(job, Math.max(3, Math.round(p.w / 6)), true);
  face(high, 'square', 4.4, p.w, 0, -p.d / 2, 0, -1, 2.8, h - 2.8, 1, job.back);
  face(high, 'square', 4.4, p.d, -p.w / 2, 0, -1, 0, 2.8, h - 2.8, 1, job.left);
  face(high, 'square', 4.4, p.d, p.w / 2, 0, 1, 0, 2.8, h - 2.8, 1, job.right);
  sawtooth(job, p.pick(job.style.shedRoofs, 95));
  const stacks = p.w > 24 ? 2 : 1;
  for (let i = 0; i < stacks; i++) {
    const u = p.w / 2 - 3.2 - i * 4.4;
    const v = -p.d / 2 + 3;
    p.piece('shopChimney', chimneyGeo(), u, h, v, 2.2, 11, 2.2, 0, 1);
    p.box('shopCrossRed', u, h + 8.9, v, 1.5, 0.5, 1.5);
  }
  p.box('shopPipe', 0, h + 1.2, -p.d / 2 + 3, p.w * 0.6, 0.4, 0.4);
}

export function buildSilos(job: Job): void {
  const { p, h, trim } = job;
  const n = Math.max(2, Math.floor(p.w / 5.2));
  const r = p.w / n;
  const rows = p.d > r * 1.8 ? 2 : 1;
  const depth = p.d / rows;
  p.box(job.wall, 0, 0.35, 0, p.w, 0.7, p.d);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < rows; j++) {
      const u = -p.w / 2 + (i + 0.5) * r;
      const v = -p.d / 2 + (j + 0.5) * depth;
      const size = Math.min(r, depth) - 0.25;
      p.piece(i % 2 === j % 2 ? 'shopTank' : trim, siloGeo(), u, 0.7, v, size, h + 2, size, 0, 1);
    }
  }
  for (let j = 0; j < rows; j++) p.box('shopSteel', 0, h + 2.45, -p.d / 2 + (j + 0.5) * depth, p.w - r * 0.8, 0.3, 0.9);
  p.box('shopPipe', p.w / 2 - 0.5, (h + 2.65) / 2, p.d / 2 - 0.4, 0.4, h + 2.65, 0.4);
  p.box('shopSteel', p.w / 2 - 0.5, h + 2.45, 0, 0.5, 0.3, p.d - 0.8);
}

export function buildContainers(job: Job): void {
  const { p } = job;
  const cols = Math.max(2, Math.round(p.w / 6.4));
  const aisle = Math.min(4, p.d * 0.28);
  const perSide = Math.max(1, Math.round((p.d - aisle) / 6));
  const rows = 2 * perSide;
  const su = (p.w - 1.4) / cols, sv = (p.d - aisle) / rows;
  p.box('lotAsphalt', 0, 0.3, 0, p.w, 0.6, p.d);
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const u = -p.w / 2 + 0.7 + (i + 0.5) * su, v = -p.d / 2 + (j + 0.5) * sv + (j < perSide ? 0 : aisle);
      const stack = 1 + Math.floor(p.roll(100 + i * 7 + j) * 3);
      for (let n = 0; n < stack; n++) {
        p.piece(p.pick(CONTAINER_KEYS, 130 + i * 5 + j * 3 + n), containerGeo(), u, 0.6 + n * CONTAINER_H, v, su - 0.3, CONTAINER_H - 0.04, sv - 0.25, 0, 1);
      }
    }
  }
  const crane = CONTAINER_H * 3 + 2.4;
  for (const s of [-1, 1]) {
    const u = s * (p.w / 2 - 0.3);
    for (const edge of [-1, 1]) p.box('shopSteel', u, crane / 2, edge * (aisle / 2 + 0.28), 0.5, crane, 0.5);
    p.box('shopSteel', u, crane - 0.15, 0, 0.55, 0.4, aisle + 1.1);
  }
  p.box('contOrange', 0, crane, 0, p.w, 0.6, 0.8);
  const trolley = p.w * (p.roll(144) - 0.5) * 0.5;
  p.box('shopSteel', trolley, crane - 0.42, 0, 1.7, 0.36, 1);
  for (const side of [-1, 1]) p.box('shopPipe', trolley + side * 0.6, crane - 1.64, 0, 0.08, 2.1, 0.08);
  p.box('contOrange', trolley, crane - 2.8, 0, Math.min(su, 5), 0.25, 1.4);
}

/** Base de dois andares e fuste recuado: no lote cheio a torre lia como prédio de apartamentos. */
export function buildClockTower(job: Job): void {
  const { p, h, trim } = job;
  const baseH = GROUND_H + FLOOR_H;
  const base: Job = { ...job, h: baseH, floors: 2 };
  shellFaces(base, 'tall', 3);
  entrance(base);
  corners(base);
  flatRoof(base, false);
  const s = Math.min(p.w, p.d) * 0.62;
  const stage = 3.8;
  const clockY = h - stage;
  if (clockY - baseH > 1) tier(job, s, s, baseH, clockY, 'tall', 3);
  p.box(trim, 0, clockY + stage / 2, 0, s + 0.3, stage, s + 0.3);
  const dial = Math.min(stage - 0.6, s * 0.66);
  eachFace(job, (_span, u, v, nu, nv) => {
    p.piece('signWhite', discFaceGeo(), u, clockY + stage / 2, v, dial, dial, 0.08, nu, nv);
    p.piece('shopPlateDark', clockHandsGeo(), u + nu * 0.03, clockY + stage / 2, v + nv * 0.03, dial, dial, 0.14, nu, nv);
  }, s + 0.3, s + 0.3, true);
  p.box(trim, 0, h + 0.15, 0, s + 0.8, 0.3, s + 0.8);
  p.piece('domeCopper', pyramidGeo(), 0, h + 0.3, 0, s * 0.92, s * 1.3, s * 0.92, 0, 1);
}

/** Campanário engastado na fachada, do chão à agulha: a torre pousada no telhado lia como caixa d'água. */
export function buildTemple(job: Job): void {
  const { p, h, trim } = job;
  const roof = p.pick(job.style.tileRoofs, 96);
  const front = p.d / 2;
  const reserve = job.reservationGeometry;
  if (reserve) {
    shellFaces(job, 'arched', 4);
    face(job, 'tall', 4, p.w, 0, front, 0, 1, 0, GROUND_H, 1, true);
    corners(job);
  } else {
    const walls = { ...job, openCorners: true, exteriorWallOnly: true };
    recessedCore(job, 0.52);
    upperFaces(walls, 'arched', 4);
    groundFaces(walls);
    sacredPortal(job, 'pointed');
  }
  pitchedTop(job, roof, false, 0.4, Math.min(5, p.w * 0.24), reserve ? 0 : 0.065);
  const tower = Math.min(p.w * 0.28, 5.2);
  const top = h + 3.6;
  const tv = front - tower / 2 + 0.15;
  const base = reserve ? 0 : GROUND_H;
  p.box(job.wall, 0, (top + base) / 2, tv, tower, top - base, tower);
  if (reserve) {
    p.box(trim, 0, 1.55, front + 0.16, 2.2, 3.1, 0.06);
    p.box('houseDoor', 0, 1.4, front + 0.18, 1.6, 2.8, 0.08);
  }
  p.box(trim, 0, h, tv, tower + 0.3, 0.25, tower + 0.3);
  p.piece('shopFrame', belfryGeo(), 0, h + 0.4, tv, tower, 2.8, tower, 0, 1);
  p.box(trim, 0, top + 0.12, tv, tower + 0.4, 0.24, tower + 0.4);
  p.piece(roof, pyramidGeo(), 0, top + 0.24, tv, tower * 0.86, tower * 1.8, tower * 0.86, 0, 1);
}

export function rooftopWater(job: Job, key: string): void {
  const { p, h } = job;
  const u = (p.w / 2 - 2.6) * (p.roll(97) > 0.5 ? 1 : -1);
  rooftopTank(p, key, u, -p.d * 0.1, h + 0.1, 3, 4);
}


export const ZONE_RECIPES: Readonly<Partial<Record<BuildingType, Recipe>>> = {
  tower: buildTower, hotel: buildHotel, mall: buildMall, market: buildMarket, school: buildSchool, museum: buildMuseum,
  stadium: buildStadium, factory: buildFactory, silos: buildSilos, containers: buildContainers, clockTower: buildClockTower,
  temple: buildTemple,
};
