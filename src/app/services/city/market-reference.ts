import { SIDEWALK_H } from '../../models/city-levels';
import { cached, Faces, merged } from './building-kit';
import { marketFruit, marketPackages, marketShelves } from './market-vila-display';
import { marketVilaSign } from './market-vila-sign';
import type { Job } from './facade-core';

export const MARKET_STONE = 'shopCream';
export const MARKET_BASE = 'laBandOlive';
export const MARKET_FASCIA_Y = 3.17;

const SILL = 0.78;
const PLINTH = 0.72;
const HEAD = 2.96;
const RECESS = 0.68;
const DISPLAY_BACK = 1.52;
const DOOR_RECESS = 1.24;

function bayGeometry(door: boolean, base: boolean) {
  return cached(`market-reference-bay-${door}-${base}`, () => {
    const f = new Faces();
    const left = door ? -0.36 : -0.37, right = door ? 0.36 : 0.34;
    const sill = door ? SIDEWALK_H : SILL;
    const depth = door ? DOOR_RECESS : DISPLAY_BACK;
    const panel = (x0: number, x1: number, y0: number, y1: number): void =>
      f.poly([[x0, y0, 0], [x1, y0, 0], [x1, y1, 0], [x0, y1, 0]]);
    if (base) {
      panel(-0.5, left, 0, PLINTH);
      panel(right, 0.5, 0, PLINTH);
      panel(left, right, 0, sill);
      f.poly([[left, sill, 0], [right, sill, 0], [right, sill, -depth], [left, sill, -depth]]);
      if (door) {
        f.poly([[left, sill, 0], [left, sill, -depth], [left, PLINTH, -depth], [left, PLINTH, 0]]);
        f.poly([[right, sill, -depth], [right, sill, 0], [right, PLINTH, 0], [right, PLINTH, -depth]]);
      }
    } else {
      const lower = Math.max(sill, PLINTH);
      panel(-0.5, left, PLINTH, MARKET_FASCIA_Y);
      panel(right, 0.5, PLINTH, MARKET_FASCIA_Y);
      panel(left, right, HEAD, MARKET_FASCIA_Y);
      f.poly([[left, lower, 0], [left, lower, -depth], [left, HEAD, -depth], [left, HEAD, 0]]);
      f.poly([[right, lower, -depth], [right, lower, 0], [right, HEAD, 0], [right, HEAD, -depth]]);
      f.poly([[left, HEAD, -depth], [right, HEAD, -depth], [right, HEAD, 0], [left, HEAD, 0]]);
    }
    return f.build();
  });
}

const panel = () => cached('market-reference-panel', () => {
  const f = new Faces();
  f.poly([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]]);
  return f.build();
});

const frame = () => cached('market-reference-frame', () => {
  const f = new Faces();
  for (const [l, r, b, t] of [[-0.5, -0.48, 0, 1], [0.48, 0.5, 0, 1], [-0.48, 0.48, 0, 0.055], [-0.48, 0.48, 0.93, 1]]) {
    f.poly([[l, b, 0], [r, b, 0], [r, t, 0], [l, t, 0]]);
  }
  return f.build();
});

const doorFrame = () => cached('market-reference-door-frame', () => merged([
  frame(), panel().clone().scale(0.79, 1.54 / (HEAD - SIDEWALK_H), 1).translate(0, 0.84 / (HEAD - SIDEWALK_H), -0.026),
]));

export function referenceMarketFront(job: Job, side: number, cut: number, diag: { width: number; u: number; v: number }): void {
  const { p } = job;
  const fronts = [
    { width: p.w - cut, u: -side * cut / 2, v: p.d / 2, nu: 0, nv: 1 },
    { width: p.d - cut, u: side * p.w / 2, v: -cut / 2, nu: side, nv: 0 },
    { ...diag, nu: side, nv: 1 },
  ];
  fronts.forEach(({ width, u, v, nu, nv }, index) => {
    const door = index === 2;
    const scale = Math.hypot(nu, nv), nx = nu / scale, nz = nv / scale;
    const put = (key: string, geometry: ReturnType<Faces['build']>, width: number, y: number, height: number, depth: number, d = 1, across = 0): void => {
      const offset = across * p.frontSign;
      p.piece(key, geometry, u - nx * depth + nz * offset, y, v - nz * depth - nx * offset, width, height, d, nu, nv);
    };
    const stone = index === 0 ? cached('market-vila-front-stone', () => merged([
      bayGeometry(false, false), marketVilaSign().clone().scale(0.89, 0.31, 1).translate(0, 3.408, 0.20),
    ])) : door ? bayGeometry(true, false) : cached('market-vila-flank-stone', () => {
      const rules = new Faces();
      for (const y of [3.32, 3.45]) {
        rules.poly([[-0.32, y, 0.20], [0.32, y, 0.20], [0.32, y + 0.025, 0.20], [-0.32, y + 0.025, 0.20]]);
      }
      return merged([bayGeometry(false, false), rules.build()]);
    });
    put(MARKET_STONE, stone, width, 0, 1, 0);
    put(MARKET_BASE, bayGeometry(door, true), width, 0, 1, 0);
    if (door) {
      put('houseDoor', panel(), width * 0.72, SIDEWALK_H, HEAD - SIDEWALK_H, DOOR_RECESS);
      put('shopFrame', doorFrame(), width * 0.72, SIDEWALK_H, HEAD - SIDEWALK_H, DOOR_RECESS - 0.04);
      return;
    }
    const span = width * 0.71, center = -width * 0.015;
    const flank = index === 1;
    put('parkSoil', panel(), span, SILL, HEAD - SILL, DISPLAY_BACK, 1, center);
    put('shopInterior', marketShelves(flank), span, SILL, 1, 1.46, 1, center);
    put('parkGravel', marketPackages(flank), span, SILL, 1, 1.46, 1, center);
    put(flank ? 'shrubOlive' : 'marketFruitGold', marketFruit(flank, false), span, SILL, 1, 1.46, 1, center);
    put('marketFruitRed', marketFruit(flank, true), span, SILL, 1, 1.46, 1, center);
    put('shopFrame', frame(), span, SILL, HEAD - SILL, RECESS, 1, center);
  });
}
