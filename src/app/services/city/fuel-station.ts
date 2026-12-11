import { SIDEWALK_PAINT_Y } from '../../models/city-levels';
import type { StationCanopy } from '../graphics/station-lights';
import { Placer, letterRow, signIndex } from './building-kit';
import type { Buckets } from './buckets';
import { GROUND_H, type Job, roofCap, vitrine } from './facade-parts';
import { LAYER, type Rect } from './geometry';
import type { HouseContext } from './houses';
import { Lot } from './lot';
import { GROUND, type Frame, rectOf, box } from './squares';
import type { BuildingStyle } from './styles/style';

const POSTO = signIndex('POSTO');
const MARKET = signIndex('MERCADO');

export function buildFuelStation(bk: Buckets, lot: Lot, bounds: Rect, ctx: HouseContext, style: BuildingStyle): void {
  const f: Frame = { cx: bounds.x, cz: bounds.z, alongX: ctx.onZ };
  const width = ctx.onZ ? bounds.sx : bounds.sz;
  const depth = ctx.onZ ? bounds.sz : bounds.sx;
  const { dir } = ctx;
  const shopDepth = Math.min(6.4, depth * 0.34);
  const shopWidth = Math.min(16, width * 0.89);
  const canopyWidth = Math.min(16, width * 0.82);
  const canopyDepth = Math.min(8.2, depth * 0.43);
  const front = (depth - shopDepth) / 2;
  const cv = dir * (shopDepth / 2 + 0.85);
  const clear = GROUND + 4.55;
  const stripe = clear + 0.1;
  const fascia = clear + 0.41;
  const center = rectOf(f, 0, cv, 0, 0);
  const lights: StationCanopy = { x: center.x, z: center.z, y: clear - 0.055, alongX: f.alongX, dir, width: canopyWidth, depth: canopyDepth };
  bk.stationCanopies.push(lights);

  lot.kind = 'service';
  lot.paint(bk, 'lotAsphalt', bounds, 'paved');
  const store = lot.footprint(rectOf(f, 0, -dir * front, shopWidth, shopDepth), 0);
  bk.in(LAYER.construcao, () => {
    const p = new Placer(bk, store, ctx.onZ, dir, ctx.cx * 13 + ctx.cy * 7 + ctx.qi);
    const wall = 'gasCanopy';
    const job: Job = { p, wall, trim: 'gasBlue', accent: 'gasGold', floors: 1, h: GROUND_H, left: true, right: true, back: true, freeLeft: true, freeRight: true, style };
    const openH = 2.78;
    const open = shopWidth - 1.7;
    const face = p.d / 2;
    const mid = (GROUND + GROUND_H) / 2;
    const returnWidth = 2.35;
    const returnCenter = face - 0.36 - returnWidth / 2;
    p.box(wall, 0, mid, -0.18, shopWidth - 0.34, GROUND_H - GROUND, p.d - 0.36);
    for (const side of [-1, 1]) {
      p.box(wall, side * (shopWidth - 0.85) / 2, (GROUND + openH) / 2, face - 0.18, 0.85, openH - GROUND, 0.36);
      const edge = side * shopWidth / 2;
      const backSpan = shopDepth - returnWidth - 0.36;
      p.box(wall, edge - side * 0.09, mid, -face + backSpan / 2, 0.18, GROUND_H - GROUND, backSpan);
      p.box(wall, edge - side * 0.09, (GROUND + 0.6) / 2, returnCenter, 0.18, 0.6 - GROUND, returnWidth);
      p.box('gasBlue', edge - side * 0.09, (openH + GROUND_H) / 2, returnCenter, 0.18, GROUND_H - openH, returnWidth);
      p.box('shopWood', edge - side * 0.13, (0.6 + openH) / 2, returnCenter, 0.015, openH - 0.6, returnWidth);
      p.box('windowGlow', edge - side * 0.108, (0.6 + openH) / 2, returnCenter, 0.01, openH - 0.6, returnWidth);
      for (const pane of [-1, 0, 1]) {
        p.box('shopFrame', edge - side * 0.045, (0.6 + openH) / 2, returnCenter + pane * (returnWidth / 2 - 0.04), 0.09, openH - 0.6, 0.08);
      }
    }
    p.box('gasBlue', 0, (openH + GROUND_H) / 2, face - 0.13, shopWidth, GROUND_H - openH, 0.32);
    p.box('gasGold', 0, openH + 0.07, face + 0.047, shopWidth - 0.04, 0.11, 0.05);
    p.box('shopWood', 0, (GROUND + openH) / 2, face - 0.318, open, openH - GROUND, 0.015);
    vitrine(job, open, openH, 0, MARKET);
    roofCap(job, 0, 0, shopWidth - 0.15, shopDepth - 0.15, GROUND_H, 0.2);
  });

  bk.in(LAYER.construcao, () => {
    const p = new Placer(bk, rectOf(f, 0, cv, canopyWidth, canopyDepth), ctx.onZ, dir, 0);
    p.box('gasCanopy', 0, clear + 0.12, 0, p.w, 0.24, p.d);
    p.box('gasBlue', 0, fascia, 0, p.w + 0.08, 0.56, p.d + 0.08);
    p.box('gasDeck', 0, fascia + 0.29, 0, p.w - 0.27, 0.03, p.d - 0.27);
    p.box('gasGold', 0, stripe, 0, p.w + 0.11, 0.12, p.d + 0.11);
    const sign = letterRow(POSTO, false);
    const signFront = p.d / 2 + 0.048;
    p.piece('stationWhite', sign, 0, fascia, signFront, 2.7, 0.42, 1, 0, 1);
    p.box('stationGold', 0, stripe, p.d / 2 + 0.059, p.w, 0.06, 0.018);
    for (const side of [-1, 1]) {
      p.piece('stationWhite', sign, side * (p.w / 2 + 0.048), fascia, 0, 2.1, 0.38, 1, side, 0);
      p.box('stationGold', side * (p.w / 2 + 0.06), stripe, 0, 0.018, 0.06, p.d);
      p.box('gasCanopy', 0, clear - 0.025, side * p.d * 0.32, p.w * 0.83, 0.07, 0.21);
      p.box('stationWhite', 0, lights.y, side * p.d * 0.32, p.w * 0.82, 0.025, 0.17);
    }
  });

  for (const side of [-1, 1]) {
    const u = side * canopyWidth * 0.28;
    const pump = cv + dir * 1.32;
    const raised = (key: string, at: number, y: number, w: number, h: number, d: number): void =>
      box(bk, f, key, u, GROUND + y, at, w, h, d);
    bk.in(LAYER.mobiliario, () => {
      raised('gasGold', (cv + pump) / 2, 0.11, 1.45, 0.22, 2.8);
      raised('gasCanopy', (cv + pump) / 2, 0.15, 1.28, 0.17, 2.62);
      raised('gasCanopy', cv, (clear - GROUND) / 2, 0.5, clear - GROUND, 0.52);
      raised('gasBlue', cv, 0.47, 0.54, 0.94, 0.56);
      raised('gasGold', cv, 0.93, 0.59, 0.13, 0.61);
      raised('gasBlue', pump, 0.54, 0.84, 0.86, 0.6);
      raised('shopUnit', pump, 1.14, 0.89, 0.64, 0.65);
      raised('shopFrame', pump + dir * 0.335, 1.23, 0.56, 0.34, 0.038);
      raised('stationWhite', pump + dir * 0.36, 1.26, 0.23, 0.095, 0.025);
      box(bk, f, 'shopFrame', u + side * 0.5, GROUND + 0.84, pump - dir * 0.06, 0.1, 0.84, 0.1);
    });
    const island = lot.surface(rectOf(f, u, (cv + pump) / 2, 1.45, 2.8));
    bk.solid(island.x, island.z, island.sx / 2, island.sz / 2);
    lot.paint(bk, 'lotLine', rectOf(f, u + side * 1.7, cv, 0.09, canopyDepth * 0.77), 'paved');
  }

  bk.in(LAYER.piso, () => {
    const pool = rectOf(f, 0, cv, canopyWidth * 1.25, canopyDepth * 1.75);
    bk.quad('stationPool', pool.x, SIDEWALK_PAINT_Y + 2 * Lot.MARK_STEP, pool.z, pool.sx, pool.sz);
  });
}
