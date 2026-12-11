import { sacredPortal } from '../sacred-portal';
import { residentialFront } from './street-front';
import { drumGeo, gablePrism, gableRoof, onionDome, hipRoof } from '../building-kit';
import { Job, corners, entrance, flatRoof, groundFaces, recessedCore, shellFaces, upperFaces } from '../facade-parts';
import { EUROPEAN } from './european';
import { culturalMix } from './cultural-parts';
import type { BuildingStyle } from './style';

function russianBlock(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 1.2 };
  shellFaces(base, 'tall', 3.6);
  residentialFront(base, p.d / 2);
  corners(base, 0.22);
  const roof = p.pick(job.style.tileRoofs, 710);
  p.piece(roof, hipRoof(0.65), 0, base.h, 0, p.w, 1.2, p.d, 0, 1);
  const width = Math.min(4.5, p.w * 0.26);
  const dormer = p.d / 2 - 0.7;
  p.box(job.wall, 0, h - 0.85, dormer, width, 0.7, 1);
  p.piece(job.wall, gablePrism(), 0, h - 0.5, dormer, 1, 0.7, width, 1, 0);
  p.piece(roof, gableRoof(), 0, h - 0.5, dormer, 1.2, 0.7, width + 0.3, 1, 0);
}

function orthodoxHall(job: Job): void {
  const { p, h } = job;
  const baseH = h - 3.2;
  const base = { ...job, h: baseH, floors: Math.max(1, job.floors - 1) };
  if (job.reservationGeometry) {
    shellFaces(base, 'arched', 3.6);
    entrance(base);
  } else {
    const walls = { ...base, openCorners: true, exteriorWallOnly: true };
    recessedCore(base, 0.52);
    upperFaces(walls, 'arched', 3.6);
    groundFaces(walls);
    sacredPortal(base, 'round');
  }
  flatRoof(base, false);
  const size = Math.min(p.w, p.d) * 0.31;
  const dome = (u: number, v: number, width: number, rise: number): void => {
    p.piece(job.trim, drumGeo(), u, baseH + 0.1, v, width * 0.62, 0.8, width * 0.62, 0, 1);
    p.piece('ruCopper', onionDome(), u, baseH + 0.9, v, width, rise, width, 0, 1);
    p.box('ruGold', u, baseH + 0.9 + rise + 0.22, v, 0.06, 0.44, 0.06);
  };
  dome(0, 0, size, size * 0.9);
  for (const x of [-1, 1]) for (const z of [-1, 1]) dome(x * p.w * 0.31, z * p.d * 0.3, size * 0.55, size * 0.5);
}

export const RUSSIAN: BuildingStyle = {
  ...EUROPEAN,
  key: 'russian',
  walls: [['laWallGreen', 'euTrimLime'], ['laWallBlue', 'laTrimBlue'], ['laWallPink', 'laTrimPink'], ['euWallLime', 'euTrimGrey']],
  civicWall: ['euWallLime', 'ruCopper'],
  faceWindows: ['tall', 'square'],
  tileRoofs: ['ruCopper', 'euZinc', 'houseRoofSlate'],
  roofDecks: ['euDeckLead', 'shopRoofGravel'],
  roofLife: ['vents', 'pots'],
  mixes: culturalMix(EUROPEAN.mixes, 'russianBlock', 'orthodoxHall'),
  recipes: { ...EUROPEAN.recipes, russianBlock, orthodoxHall, apartment: russianBlock },
  fallback: ['shop', 'pitched'],
  houseTypes: ['gableU', 'cross', 'hip'],
  houseLooks: [['houseWood', 'houseTrimWhite', 'houseRoofSlate'], ['laWallBlue', 'laTrimBlue', 'ruCopper']],
  evenRow: true,
};
