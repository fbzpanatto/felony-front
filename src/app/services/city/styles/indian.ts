import { sacredPortal } from '../sacred-portal';
import { BALCONY_DEPTH, CORNER_SEAM, FLOOR_H, WALL_T, arcadePanel, balconyPanel, doorSurround } from '../building-kit';
import { Job, GROUND_H, acUnit, band, bayCols, entrance, face, flatRoof, groundFaces, upperFaces } from '../facade-parts';
import { apartmentRailings } from '../apartment-railings';
import { recessedCore, residentialFront, streetDoor } from './street-front';
import { LATIN } from './latin';
import { chhatri, culturalMix } from './cultural-parts';
import type { BuildingStyle } from './style';

function archedShell(job: Job, bay: number): void {
  const { p, h } = job;
  p.box('shopGlass', 0, h / 2, 0, p.w - 2 * WALL_T, h, p.d - 2 * WALL_T);
  upperFaces(job, 'arched', bay);
  groundFaces(job, 'arched', bay);
}

function haveli(job: Job): void {
  const { p, h, floors } = job;
  const recess = 1.2;
  recessedCore(job, recess);
  upperFaces(job, 'arched', 3.2);
  groundFaces(job, 'arched', 3.2);
  residentialFront(job, p.d / 2 - recess);
  p.piece(job.trim, arcadePanel(Math.max(3, Math.round(p.w / 3.6))), 0, 0, p.d / 2, p.w - 2 * CORNER_SEAM, GROUND_H, 1, 0, 1);
  p.box(job.trim, 0, GROUND_H - 0.08, p.d / 2 - recess / 2, p.w - 2 * CORNER_SEAM, 0.16, recess);
  for (let floor = 1; floor < floors; floor++) band(job, job.trim, GROUND_H + (floor - 1) * FLOOR_H, 0.18, 0.12);
  flatRoof(job, false);
  const size = Math.min(2.2, p.w * 0.16, p.d * 0.2);
  for (const side of [-1, 1]) chhatri(job, side * p.w * 0.31, 0, h + 0.1, size);
}

function chhatriHall(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 2.4, floors: Math.max(1, job.floors - 1) };
  if (job.reservationGeometry) {
    archedShell(base, 3.5);
    entrance(base, 1.1);
  } else {
    const walls = { ...base, openCorners: true, exteriorWallOnly: true };
    recessedCore(base, 0.52);
    upperFaces(walls, 'arched', 3.5);
    groundFaces(walls, 'arched', 3.5);
    sacredPortal(base, 'pointed');
  }
  flatRoof(base, false);
  const size = Math.min(p.w, p.d) * 0.34;
  chhatri(job, 0, 0, base.h + 0.1, size);
}

function verandaApartment(job: Job): void {
  const { p, h, floors } = job;
  const front = p.d / 2, inset = front - BALCONY_DEPTH, rows = floors - 1;
  recessedCore(job, BALCONY_DEPTH, true);
  groundFaces(job, 'arched', 3.5);
  residentialFront(job, inset);
  upperFaces(job, 'tall', 3.5, false);
  if (rows > 0) {
    const doorBay = Math.min(2.6, p.w * 0.3), doorU = (doorBay - p.w) / 2;
    face(job, 'tall', 3.5, p.w - doorBay, doorBay / 2, inset, 0, 1, GROUND_H, h - GROUND_H, rows, true);
    for (let floor = 0; floor < rows; floor++) {
      const y = GROUND_H + floor * FLOOR_H;
      p.piece(job.wall, doorSurround(doorBay, FLOOR_H), doorU, y, inset, 1, 1, 1, 0, 1);
      streetDoor(job, doorU, inset, job.trim, y);
    }
    const cols = bayCols(p.w, 3.5);
    p.piece(job.trim, balconyPanel(cols, rows, true), 0, GROUND_H, inset, p.w - 0.12, h - GROUND_H, 1, 0, 1);
    p.piece('shopFrame', apartmentRailings(cols, rows, true, 3), 0, GROUND_H, inset, p.w - 0.12, h - GROUND_H, 1, 0, 1);
  }
  for (const side of [-1, 1]) p.box(job.trim, side * (p.w / 2 - 0.18 + ((side < 0 ? job.freeLeft : job.freeRight) ? 0.02 : -0.02)), h / 2, front - 0.18, 0.36, h, 0.36);
  flatRoof(job, false);
  acUnit(p, -p.w * 0.2, -p.d * 0.22, h + 0.1, 1.3);
}

const indianMix = culturalMix(LATIN.mixes, 'haveli', 'chhatriHall');

export const INDIAN: BuildingStyle = {
  ...LATIN,
  key: 'indian',
  walls: [['laWallPink', 'euTrimHoney'], ['shopWallSand', 'shopTrimSand'], ['euOchre', 'euTrimLime']],
  civicWall: ['laWallPink', 'euTrimHoney'],
  faceWindows: ['arched', 'tall'],
  tileRoofs: ['laClay', 'euTerracotta'],
  roofDecks: ['laDeckLime', 'laDeckClay'],
  roofLife: ['planters', 'pads'],
  mixes: {
    ...indianMix,
    residential: [['apartment', 0.38], ...indianMix.residential.map(([type, weight]) => [type, weight * 0.62] as const)],
  },
  recipes: { ...LATIN.recipes, haveli, chhatriHall, apartment: verandaApartment },
  fallback: ['shop', 'colonial'],
  houseTypes: ['modern', 'hip', 'shed'],
  houseLooks: [['laWallPink', 'euTrimHoney', 'laDeckLime'], ['shopWallSand', 'shopTrimSand', 'euTerracotta']],
  evenRow: false,
};
