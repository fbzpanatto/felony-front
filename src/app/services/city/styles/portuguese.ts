import { sacredPortal } from '../sacred-portal';
import { residentialFront } from './street-front';
import { FLOOR_H, hipRoof, discFaceGeo, clockHandsGeo } from '../building-kit';
import { Job, entrance, groundFaces, pitchedTop, recessedCore, ridgeAlongStreet, shellFaces, shopfront, shopWord, upperFaces } from '../facade-parts';
import { EUROPEAN } from './european';
import { culturalMix } from './cultural-parts';
import type { BuildingStyle } from './style';

function pombaline(job: Job): void {
  const { p, h } = job;
  const body = { ...job, h: h - 1.8 };
  const housing = job.zone === 'residential' || job.zone === 'suburb';
  const base = shellFaces(body, 'tall', 2.8, housing ? undefined : shopWord(p, 9));
  if (housing) residentialFront(base, p.d / 2);
  else shopfront(base);
  pitchedTop(body, p.pick(job.style.tileRoofs, 760), ridgeAlongStreet(job, 1), 0.15, 1.8);
}

function azulejoHall(job: Job): void {
  const { p, h } = job;
  const body = { ...job, h: h - FLOOR_H, floors: Math.max(1, job.floors - 1) };
  if (job.reservationGeometry) {
    shellFaces(body, 'arched', 3.7);
    entrance(body, 1.2);
  } else {
    const walls = { ...body, openCorners: true, exteriorWallOnly: true };
    recessedCore(body, 0.52);
    upperFaces(walls, 'arched', 3.7);
    groundFaces(walls);
    sacredPortal({ ...body, trim: 'ptTileBlue' }, 'round');
  }
  pitchedTop(body, 'euTerracotta', true, 0.15, 2, job.reservationGeometry ? 0 : 0.065);
  const size = Math.min(p.w, p.d) * 0.22;
  p.box(job.wall, 0, h - 0.9, 0, size, 2.6, size);
  p.box(job.trim, 0, h + 0.48, 0, size + 0.16, 0.16, size + 0.16);
  p.piece('euTerracotta', hipRoof(0), 0, h + 0.56, 0, size + 0.2, 1.2, size + 0.2, 0, 1);
  const dialY = h - (job.reservationGeometry ? 0.6 : Math.max(0.6, size * 0.275 - 0.32));
  p.piece(job.trim, discFaceGeo(), 0, dialY, size / 2 + 0.02, size * 0.55, size * 0.55, 0.05, 0, 1);
  p.piece('euIron', clockHandsGeo(), 0, dialY, size / 2 + (job.reservationGeometry ? 0.06 : 0.10), size * 0.4, size * 0.4, 0.05, 0, 1);
}

export const PORTUGUESE: BuildingStyle = {
  ...EUROPEAN,
  key: 'portuguese',
  walls: [['ptTileBlue', 'euTrimLime'], ['ptTileGreen', 'euTrimLime'], ['euWallLime', 'laBlue'], ['euRose', 'euTrimLime']],
  civicWall: ['ptTileBlue', 'euTrimLime'],
  faceWindows: ['tall', 'std'],
  tileRoofs: ['euTerracotta', 'houseRoofClay'],
  roofDecks: ['laDeckClay', 'laDeckLime'],
  roofLife: ['laundry', 'pots', 'planters'],
  mixes: culturalMix(EUROPEAN.mixes, 'pombaline', 'azulejoHall'),
  recipes: { ...EUROPEAN.recipes, pombaline, azulejoHall },
  houseTypes: ['gableU', 'hip', 'dormer'],
  houseLooks: [['ptTileBlue', 'euTrimLime', 'euTerracotta'], ['ptTileGreen', 'euTrimLime', 'houseRoofClay'], ['euRose', 'euTrimLime', 'euTerracotta']],
  evenRow: true,
};
