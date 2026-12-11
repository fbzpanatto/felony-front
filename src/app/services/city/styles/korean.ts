import { sacredPortal } from '../sacred-portal';
import { residentialFront } from './street-front';
import { blockGlyphRow, sweptHipRoof } from '../building-kit';
import { Job, GROUND_H, band, eaveRect, entrance, entrySign, groundFaces, recessedCore, shellFaces, upperFaces } from '../facade-parts';
import { JAPANESE } from './japanese';
import { culturalMix } from './cultural-parts';
import type { BuildingStyle } from './style';

function hanok(job: Job, temple = false): void {
  const { p, h } = job;
  const top = h - 1.5;
  const body = { ...job, h: top };
  if (temple) {
    const walls = { ...body, openCorners: true, exteriorWallOnly: true };
    recessedCore(body, 0.42);
    upperFaces(walls, 'wide', 3.3);
    groundFaces(walls);
    sacredPortal(body, 'timber');
  } else {
    shellFaces(body, 'wide', 3.3);
    if (job.floors === 1) residentialFront(job, p.d / 2);
    else entrance(body, 1.1);
  }
  band(job, 'houseTrimWood', top - 0.08, 0.16, 0.04);
  const eave = eaveRect(job, 0.5);
  p.piece(p.pick(job.style.tileRoofs, 742), sweptHipRoof(), eave.u, top, eave.v, eave.su, 1.5, eave.sv, 0, 1);
}

function hanokHall(job: Job): void {
  const { p, h } = job;
  hanok(job, !job.reservationGeometry);
  const width = p.w * 0.32, depth = p.d * 0.45;
  p.box(job.wall, 0, h - 0.4, 0, width, 1.8, depth);
  p.box('houseTrimWood', 0, h + 0.55, 0, width, 0.1, depth);
  p.piece(p.pick(job.style.tileRoofs, 742), sweptHipRoof(), 0, h + 0.6, 0, width * 1.24, 1.1, depth * 1.24, 0, 1);
  if (job.reservationGeometry) entrySign(job, p.w * 0.45, 740);
}

export const KOREAN: BuildingStyle = {
  ...JAPANESE,
  key: 'korean',
  walls: [['houseWhite', 'houseTrimWood'], ['houseCream', 'houseTrimDark'], ['shopWallStone', 'houseTrimWood']],
  civicWall: ['houseWhite', 'houseTrimWood'],
  faceWindows: ['square', 'wide'],
  sign: blockGlyphRow,
  tileRoofs: ['houseRoofSlate', 'houseRoofBrown'],
  roofDecks: ['shopRoofGravel', 'shopRoofLight'],
  roofLife: ['pots', 'planters'],
  mixes: culturalMix(JAPANESE.mixes, 'hanok', 'hanokHall'),
  recipes: { ...JAPANESE.recipes, hanok, hanokHall },
  houseTypes: ['hip', 'gableU'],
  houseLooks: [['houseWhite', 'houseTrimWood', 'houseRoofSlate'], ['houseCream', 'houseTrimDark', 'houseRoofBrown']],
};
