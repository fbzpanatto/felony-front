import { residentialFront } from './street-front';
import { FLOOR_H, drumGeo, pyramidGeo, timberPanel } from '../building-kit';
import { Job, GROUND_H, bayCols, civicCornerPiers, corners, eachFace, entrance, pitchedTop, ridgeAlongStreet } from '../facade-parts';
import { EUROPEAN } from './european';
import { culturalMix, traditionalBody } from './cultural-parts';
import type { BuildingStyle } from './style';

function fachwerk(job: Job): void {
  const rise = Math.min(3.1, job.h * 0.28);
  const housing = job.zone === 'residential' || job.zone === 'suburb';
  const body = traditionalBody(job, rise, 'std', 3.3, !housing);
  if (housing) residentialFront(body, job.p.d / 2);
  eachFace(body, (span, u, v, nu, nv) => {
    const cols = bayCols(span, 3.3);
    if (nv !== 1) job.p.piece('shopWood', timberPanel(cols, 1), u, 0, v, span, GROUND_H, 1, nu, nv);
    job.p.piece('shopWood', timberPanel(cols, job.floors - 1), u, GROUND_H, v, span, body.h - GROUND_H, 1, nu, nv);
  });
  pitchedTop(body, job.p.pick(job.style.tileRoofs, 701), ridgeAlongStreet(job, 1), 0.2, rise);
}

function rathaus(job: Job): void {
  const { p, h } = job;
  const reserve = job.reservationGeometry;
  const facade = reserve ? job : { ...job, openCorners: true, storefrontDepth: 0.245, entranceLayerGap: 0.025 };
  const body = traditionalBody(facade, FLOOR_H, 'tall', 3.8, false);
  if (reserve) {
    entrance(body);
    corners(body);
  } else {
    entrance(body, 0);
    civicCornerPiers(body, 0, body.h);
    p.box(job.accent, 0, 3.09, p.d / 2 + 0.16, Math.min(4, p.w * 0.28), 0.35, 0.46);
  }
  pitchedTop(body, 'houseRoofSlate', true, 0.15, 2.1, reserve ? 0 : 0.055);
  const size = Math.min(p.w, p.d) * 0.24;
  p.piece(job.trim, drumGeo(), 0, h - 1.1, 0, size, 1.8, size, 0, 1);
  p.piece('houseRoofSlate', pyramidGeo(), 0, h + 0.7, 0, size, 2.1, size, 0, 1);
}

export const GERMAN: BuildingStyle = {
  ...EUROPEAN,
  key: 'german',
  walls: [['euWallLime', 'shopWood'], ['houseCream', 'houseTrimWood'], ['euOchre', 'houseTrimDark']],
  civicWall: ['euWallLime', 'shopWood'],
  faceWindows: ['std', 'tall'],
  tileRoofs: ['houseRoofSlate', 'houseRoofRed', 'euTerracotta'],
  roofDecks: ['euDeckLead', 'shopRoofGravel'],
  roofLife: ['pots', 'planters'],
  mixes: culturalMix(EUROPEAN.mixes, 'fachwerk', 'rathaus'),
  recipes: { ...EUROPEAN.recipes, fachwerk, rathaus },
  fallback: ['shop', 'pitched'],
  houseTypes: ['gableU', 'dormer', 'cross'],
  houseLooks: [['euWallLime', 'shopWood', 'houseRoofSlate'], ['houseCream', 'houseTrimWood', 'houseRoofRed']],
  evenRow: false,
};
