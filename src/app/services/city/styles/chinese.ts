import { FLOOR_H, latticeGeo, mullionGeo, sweptHipRoof } from '../building-kit';
import { Job, GROUND_H, band, bayCols, eaveRect, entrySign, groundFaces, upperFaces } from '../facade-parts';
import { recessedCore, streetDoor } from './street-front';
import { JAPANESE } from './japanese';
import { culturalMix, traditionalBody } from './cultural-parts';
import type { BuildingStyle } from './style';

function chineseShop(job: Job): void {
  const { p } = job;
  const body = { ...job, h: job.h - 1.5 };
  const front = p.d / 2, inset = front - 0.85;
  const timber = p.pick(['cnTimberRed', 'shopWood'], 755);
  recessedCore(body, 0.85);
  upperFaces(body, 'square', 3.3);
  groundFaces(body);
  const doorU = (p.roll(756) < 0.5 ? -1 : 1) * p.w * 0.27;
  p.box('shopInterior', 0, 1.55, inset - 0.16, p.w - 0.4, 3.1, 0.08);
  p.box('windowGlow', 0, 1.55, inset - 0.12, p.w - 0.42, 2.95, 0.04);
  p.piece(timber, mullionGeo(bayCols(p.w, 1.7)), 0, 0, inset - 0.06, p.w - 0.4, 3.1, 1, 0, 1);
  streetDoor(body, doorU, inset + 0.15, timber);
  for (const side of [-1, 1]) p.box(timber, side * (p.w / 2 - 0.19 + ((side < 0 ? job.freeLeft : job.freeRight) ? 0.02 : -0.02)), GROUND_H / 2, front - 0.44, 0.38, GROUND_H, 0.88);
  p.box(timber, 0, 3.4, front - 0.45, p.w - 0.76, 0.6, 0.9);
  p.piece(timber, latticeGeo(p.w * 0.27), -doorU, 0.24, front - 0.14, p.w * 0.27, 2.75, 1, 0, 1);
  const roof = eaveRect(job, 0.45);
  band(body, job.trim, body.h - 0.12, 0.16, 0.04);
  p.piece(p.pick(job.style.tileRoofs, 757), sweptHipRoof(), roof.u, body.h, roof.v, roof.su, 1.5, roof.sv, 0, 1);
  band(body, job.trim, GROUND_H, 0.18, 0.1);
}

function guildHall(job: Job): void {
  const { p, h } = job;
  const reserve = job.reservationGeometry;
  const body = traditionalBody(reserve ? job : { ...job, openCorners: true, exteriorWallOnly: true }, FLOOR_H, 'tall', 4, false);
  const front = p.d / 2;
  const opening = Math.min(3.6, p.w * 0.32);
  const wing = (p.w - opening) / 2;
  const cornerInset = reserve ? 0 : 0.055;
  for (const side of [-1, 1]) {
    const u = side * (opening + wing - cornerInset) / 2;
    const span = wing - cornerInset;
    p.box(job.wall, u, 0.52, front - 0.12, span, 1.04, 0.24);
    p.box(job.wall, u, (GROUND_H + 2.65) / 2, front - 0.12, span, GROUND_H - 2.65, 0.24);
    p.piece('shopWood', latticeGeo(span), u, 1.04, front - (reserve ? 0 : 0.15), span, 1.61, 1, 0, 1);
    p.box('cnTimberRed', side * opening / 2, GROUND_H / 2, front + 0.02, 0.28, GROUND_H, 0.32);
  }
  p.box('shopWood', 0, GROUND_H - 0.24, front - (reserve ? 0 : 0.045), opening - 0.28, 0.48, 0.36);
  for (const side of [-1, 1]) p.box('shopWood', side * opening / 4, 1.61, front - (reserve ? 0.06 : 0.22), opening / 2 - 0.04, 3.22, 0.14);
  const eave = eaveRect(job, 0.5);
  const tile = p.pick(job.style.tileRoofs, 758);
  band(body, 'shopWood', body.h - 0.1, 0.2, 0.04);
  p.piece(tile, sweptHipRoof(), eave.u, body.h, eave.v, eave.su, 1.7, eave.sv, 0, 1);
  p.box(job.wall, 0, h - 1.1, 0, p.w * 0.52, 0.8, p.d * 0.5);
  p.piece(tile, sweptHipRoof(), 0, h - 0.7, 0, p.w * 0.65, 1.4, p.d * 0.64, 0, 1);
  if (reserve) entrySign(body, p.w * 0.5, 730);
}

export const CHINESE: BuildingStyle = {
  ...JAPANESE,
  key: 'chinese',
  walls: [['shopWallCream', 'cnTimberRed'], ['euWallLime', 'shopWood'], ['shopWallRust', 'houseTrimCream']],
  civicWall: ['shopWallCream', 'cnTimberRed'],
  faceWindows: ['square', 'tall'],
  tileRoofs: ['houseRoofTeal', 'houseRoofSlate', 'houseRoofBrown'],
  roofDecks: ['jpDeckGreen', 'shopRoofLight'],
  roofLife: ['planters', 'pads'],
  mixes: culturalMix(JAPANESE.mixes, 'chineseShop', 'guildHall'),
  recipes: { ...JAPANESE.recipes, chineseShop, guildHall },
  houseTypes: ['hip', 'machiya'],
  houseLooks: [['euWallLime', 'shopWood', 'houseRoofTeal'], ['shopWallCream', 'cnTimberRed', 'houseRoofSlate']],
};
