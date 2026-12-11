import { dormerRow, drumGeo, hipRoof, mansardGeo, pyramidGeo, signIndex } from '../building-kit';
import { Job, band, corners, entrance, shellFaces, shopfront } from '../facade-parts';
import { EUROPEAN } from './european';
import { culturalMix } from './cultural-parts';
import type { BuildingStyle } from './style';

function frenchCafe(job: Job): void {
  const { p, h, floors } = job;
  const base = { ...job, h: h - 2.1, floors };
  const word = signIndex('CAFE');
  shopfront(shellFaces(base, 'tall', 2.8, word), 'always', word);
  corners(base, 0.2);
  band(base, job.trim, base.h, 0.18, 0.1);
  p.piece('euZinc', mansardGeo(0.08, 0.08), 0, base.h + 0.1, 0, p.w, 2, p.d, 0, 1);
  const n = Math.max(2, Math.min(5, Math.round(p.w / 3)));
  p.piece(job.trim, dormerRow(n, false), 0, base.h + 0.45, p.d / 2 - 0.6, p.w - 1, 1.1, 1, 0, 1);
  p.piece('shopGlass', dormerRow(n, true), 0, base.h + 0.45, p.d / 2 - 0.6, p.w - 1, 1.1, 1, 0, 1);
}

function chateau(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 2.3 };
  shellFaces(base, 'tall', 3.5);
  entrance(base);
  p.piece('houseRoofSlate', hipRoof(0.6), 0, base.h, 0, p.w, 2.3, p.d, 0, 1);
  const size = Math.min(p.w, p.d) * 0.22;
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const u = x * (p.w / 2 - size / 2), v = z * (p.d / 2 - size / 2);
    p.piece(job.wall, drumGeo(), u, 0, v, size, base.h + 0.7, size, 0, 1);
    p.piece('houseRoofSlate', pyramidGeo(), u, base.h + 0.7, v, size, 2.4, size, 0, 1);
  }
}

export const FRENCH: BuildingStyle = {
  ...EUROPEAN,
  key: 'french',
  walls: [['euWallLime', 'euTrimLime'], ['euWallGrey', 'euTrimGrey'], ['euWallHoney', 'euTrimHoney']],
  civicWall: ['euWallLime', 'euTrimLime'],
  faceWindows: ['tall', 'arched'],
  tileRoofs: ['euZinc', 'houseRoofSlate'],
  roofDecks: ['euDeckLead'],
  roofLife: ['pots', 'planters'],
  mixes: culturalMix(EUROPEAN.mixes, 'frenchCafe', 'chateau'),
  recipes: { ...EUROPEAN.recipes, frenchCafe, chateau },
  houseTypes: ['mansard', 'dormer', 'hip'],
  houseLooks: [['euWallLime', 'euTrimLime', 'houseRoofSlate'], ['euWallGrey', 'euTrimGrey', 'euZinc']],
  evenRow: true,
};
