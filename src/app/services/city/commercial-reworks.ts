import { shadowEnvelope } from './building-lod';
import type { BufferGeometry } from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import { block, Faces, FLOOR_H, merged } from './building-kit';
import { retailDisplay } from './market-vila-display';
import { outlinedSign } from './market-vila-sign';
import type { ShopPlan } from './shophouse';

export const COMMERCIAL_REWORKS = {
  hotel: { type: 'hotel', rect: { x: 0, z: 0, sx: 21, sz: 17 }, floors: 5 },
  tower: { type: 'tower', rect: { x: 0, z: 0, sx: 22, sz: 19 }, floors: 7 },
  mall: { type: 'mall', rect: { x: 0, z: 0, sx: 32, sz: 23 }, floors: 3 },
} as const satisfies Readonly<Record<string, ShopPlan>>;

export type CommercialModel = keyof typeof COMMERCIAL_REWORKS;
type CommercialMeshes = ReadonlyMap<string, BufferGeometry>;
const models = new Map<string, CommercialMeshes>();
type Point = readonly [number, number, number];
type Label = Parameters<typeof outlinedSign>[0];

const STONE = 'centralStone';
const TRIM = 'centralCornice';
const FRAME = 'centralBronze';
const UNIT_BOX = block(0, 0, 0, 1, 1, 1);

export function commercialReworkMeshes(model: CommercialModel, architectural: boolean): CommercialMeshes {
  const id = `${model}/${architectural}`;
  const cached = models.get(id);
  if (cached) return cached;
  const plan = COMMERCIAL_REWORKS[model];
  const { sx: w, sz: d } = plan.rect;
  const h = (plan.floors - 1) * FLOOR_H;
  const hotel = model === 'hotel', tower = model === 'tower', mall = model === 'mall';
  const deco = architectural && hotel, modern = architectural && tower, industrial = architectural && mall;
  const wall = deco ? 'euWallHoney' : modern ? 'amWallConcrete' : industrial ? 'centralBrick' : hotel ? 'centralStone' : tower ? 'centralBrick' : 'laRoughSand';
  const trim = modern ? 'laWhite' : industrial ? 'shopWallBrick' : tower ? 'shopTrimSand' : TRIM;
  const roof = deco ? 'euZinc' : industrial ? 'amDeckSilver' : hotel ? 'laDeckClay' : 'shopRoofGravel';
  const baseH = industrial ? 4.65 : mall ? 4.35 : 4.05;
  const parts = new Map<string, BufferGeometry[]>();
  const faces = new Map<string, Faces>();
  const add = (key: string, geometry: BufferGeometry): void => {
    const group = parts.get(key);
    if (group) group.push(geometry);
    else parts.set(key, [geometry]);
  };
  const poly = (key: string, points: readonly Point[]): void => {
    let group = faces.get(key);
    if (!group) faces.set(key, group = new Faces());
    group.poly(points);
  };
  const box = (key: string, x: number, y: number, z: number, width: number, height: number, depth: number): void =>
    add(key, block(x, y, z, width, height, depth));

  function elevations(width: number, depth: number, z: number, draw: (face: ReturnType<typeof elevation>, side: number) => void): void {
    draw(elevation(width, 0, z + depth / 2, 0), 0);
    draw(elevation(depth, width / 2, z, Math.PI / 2), 1);
    draw(elevation(width, 0, z - depth / 2, Math.PI), 2);
    draw(elevation(depth, -width / 2, z, -Math.PI / 2), 3);
  }

  function elevation(span: number, x: number, z: number, angle: number) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const point = (u: number, y: number, depth: number): Point => [x + u * c + depth * s, y, z - u * s + depth * c];
    const panel = (mat: string, l: number, r: number, b: number, t: number, depth = 0): void =>
      poly(mat, [point(l, b, depth), point(r, b, depth), point(r, t, depth), point(l, t, depth)]);
    const opening = (l: number, r: number, b: number, t: number, depth: number): void => {
      poly(trim, [point(l, b, 0), point(l, b, -depth), point(l, t, -depth), point(l, t, 0)]);
      poly(trim, [point(r, b, -depth), point(r, b, 0), point(r, t, 0), point(r, t, -depth)]);
      poly(trim, [point(l, b, 0), point(r, b, 0), point(r, b, -depth), point(l, b, -depth)]);
    };
    const place = (key: string, geo: BufferGeometry, u: number, y: number, depth: number, sx: number, sy: number, sz = 1): void =>
      add(key, geo.clone().scale(sx, sy, sz).rotateY(angle).translate(...point(u, y, depth)));
    const frameBox = (mat: string, u: number, y: number, depth: number, w: number, h: number, d: number): void =>
      place(mat, UNIT_BOX, u, y, depth, w, h, d);
    return { span, panel, opening, place, frameBox };
  }

  function tier(width: number, depth: number, z: number, y: number, rows: number): void {
    const top = y + rows * FLOOR_H;
    elevations(width, depth, z, (face, side) => {
      const { span, panel, opening, frameBox } = face;
      const bays = Math.max(2, Math.round(span / (deco ? 4.25 : modern ? 5.35 : industrial ? 5.8 : hotel ? 3.5 : tower ? 5.7 : 7.1)));
      const pitch = span / bays;
      for (let i = 0; i < bays; i++) {
        const edge = -span / 2 + i * pitch;
        const pier = deco ? 0.95 : modern ? 0.18 : industrial ? 0.52 : hotel ? 0.78 : tower ? 0.59 : 0.48;
        const l = edge + pier, r = edge + pitch - pier;
        panel(trim, edge, l, y, top);
        panel(trim, r, edge + pitch, y, top);
        if (deco) {
          for (const offset of [0.21, 0.41, 0.61]) frameBox(TRIM, edge + offset, (y + top) / 2, 0.105 + offset * 0.13, 0.11, top - y, 0.23);
        }
        if (modern) {
          for (const fraction of [0.18, 0.41, 0.64, 0.87]) {
            frameBox(i % 2 ? 'laBlue' : 'centralBlue', l + (r - l) * fraction, (y + top) / 2, 0.055, 0.12, top - y, 0.58);
          }
        }
        if (tower && !modern && i % 2 === 0) {
          panel(wall, l - 0.16, l + 0.13, y, top, 0.13);
          opening(l - 0.16, l + 0.13, y, top, -0.13);
        }
        for (let row = 0; row < rows; row++) {
          const bottom = y + row * FLOOR_H, crown = bottom + FLOOR_H;
          const low = bottom + (industrial ? 0.31 : mall ? 1.24 : hotel ? 0.60 : 0.48);
          const high = crown - (hotel ? 0.43 : mall ? 0.61 : 0.39);
          const recess = modern ? 0.85 : hotel ? 0.48 : tower ? 0.70 : 0.78;
          panel(wall, l, r, bottom, low);
          panel(modern ? trim : wall, l, r, high, crown);
          opening(l, r, low, high, recess);
          const mid = (l + r) / 2;
          panel(modern ? 'shopSkylight' : 'shopGlass', l, r, low, high, -recess);
          if ((i * 3 + side + row) % 4 === 0) panel('windowGlow', l + 0.13, mid - 0.11, low + 0.14, high - 0.12, -recess + 0.012);
          panel(FRAME, mid - 0.052, mid + 0.052, low, high, -0.28);
          panel(FRAME, l, r, low, low + 0.12, -0.28);
          if (deco) {
            panel('facadeBronze', l, r, bottom + 0.14, low - 0.07, 0.015);
            for (const x of [mid - 0.17, mid + 0.17]) panel(FRAME, x - 0.025, x + 0.025, low, high, -0.13);
          } else if (hotel) panel('centralOlive', l, l + 0.25, low, high, -0.12);
          if (modern) frameBox('laWhite', mid, high + 0.07, 0.39, r - l + 0.36, 0.13, 0.38);
          if (industrial) {
            for (const x of [l + (r - l) / 4, r - (r - l) / 4]) panel('shopSteel', x - 0.05, x + 0.05, low, high, -0.22);
            for (const k of [1, 2]) {
              const line = low + (high - low) * k / 3;
              panel('shopSteel', l, r, line - 0.04, line + 0.04, -0.2);
            }
          }
        }
      }
    });
    box(trim, 0, top + 0.10, z, width + 0.19, 0.27, depth + 0.19);
    box(roof, 0, top + 0.23, z, width - 0.25, 0.12, depth - 0.25);
    for (const side of [-1, 1]) {
      box(trim, 0, top + 0.33, z + side * (depth / 2 - 0.075), width, 0.30, 0.15);
      box(trim, side * (width / 2 - 0.075), top + 0.33, z, 0.15, 0.30, depth - 0.30);
    }
  }

  const centralLabel: Label = hotel ? 'HOTEL VILA' : tower ? 'EDIFÍCIO MIRANTE' : 'GALERIA VILA';
  elevations(w, d, 0, (face, side) => {
    const { span, panel, opening, place, frameBox } = face;
    const edge = -span / 2;
    const weights = side === 0 ? (mall ? [0.27, 0.46, 0.27] : hotel || modern ? [0.24, 0.52, 0.24] : [0.35, 0.38, 0.27])
      : [0.33, 0.34, 0.33];
    let from = edge;
    for (const [i, weight] of weights.entries()) {
      const next = from + weight * span;
      const l = from + 0.53, r = next - 0.53, u = (l + r) / 2;
      const entry = side === 0 && i === 1;
      const shop = mall || !hotel && !modern && side === 0 && i === 0;
      const sealed = !entry && (side >= 2 || !shop && i === 2 && (deco || modern));
      const head = baseH - 0.89;
      const foot = entry ? SIDEWALK_H : 0.58;
      const recess = entry ? 1.72 : 1.14;
      const plinth = industrial ? 'shopWallBrick' : modern ? 'laConcrete' : STONE;
      if (sealed) {
        panel(plinth, from, next, 0, baseH);
        if (deco || modern) {
          for (const fraction of [0.27, 0.5, 0.73]) frameBox(trim, from + (next - from) * fraction, baseH / 2,
            0.025, 0.08, baseH - 0.28, 0.12);
        }
        from = next;
        continue;
      }
      panel(plinth, from, l, 0, baseH);
      panel(plinth, r, next, 0, baseH);
      panel(STONE, l, r, 0, foot);
      opening(l, r, foot, head, recess);
      panel('centralShade', l, r, foot, head, -recess);
      panel(entry ? TRIM : !shop ? plinth : industrial ? 'shopFrame' : i === 2 ? 'centralBlue' : 'centralOlive',
        l, r, head, baseH, 0.018);
      if (entry && deco) {
        for (const x of [l, r]) frameBox('facadeBronze', x, baseH / 2, 0.21, 0.27, baseH, 0.43);
        frameBox('facadeBronze', u, head - 0.16, 0.55, r - l + 0.4, 0.18, 1.5);
      }
      if (entry && modern) frameBox('laWhite', u, head - 0.1, 0.67, r - l + 0.7, 0.22, 1.8);
      if (entry || shop && (side === 0 || side === 1 && i === 1)) {
        const label = entry ? centralLabel : i !== 2 ? 'CAFÉ' : mall ? 'FLORES' : 'LIVRARIA';
        place(entry ? 'centralWalnut' : 'shopCream', outlinedSign(label, !entry), u, head + 0.41, 0.032,
          (r - l) * 0.82, label === 'FLORES' || label === 'CAFÉ' ? 0.41 : 0.45);
      }
      for (const x of [l + 0.065, u, r - 0.065]) panel(FRAME, x - 0.065, x + 0.065, foot, head, -0.19);
      panel(FRAME, l, r, head - 0.13, head, -0.19);
      if (entry) {
        panel('centralWalnut', u - 1.11, u + 1.11, foot, head - 0.31, -recess + 0.08);
        panel(TRIM, l + 0.45, l + 1.54, foot, 1.0, -0.89);
        panel(FRAME, u - 1.1, u - 1.02, foot, head, -0.43);
        panel(FRAME, u + 1.02, u + 1.10, foot, head, -0.43);
        panel('windowGlow', u - 0.82, u + 0.82, head - 0.38, head - 0.29, -0.71);
      } else if (shop) {
        const [furniture, goods] = i !== 2 ? retailDisplay('tables', 'CAFE', 1)
          : mall ? retailDisplay('plants', 'FLORES', 1) : retailDisplay('books', 'LIVROS', 1);
        place('centralWalnut', furniture, u, foot, -recess + 0.04, (r - l) * 0.84, 2.28, 0.68);
        place(mall && i === 2 ? 'shrubGreen' : 'centralOak', goods, u, foot, -recess + 0.04, (r - l) * 0.84, 2.28, 0.68);
        panel('windowGlow', l + 0.34, r - 0.34, head - 0.27, head - 0.18, -0.83);
      } else {
        const seating = hotel ? 'seatGreen' : 'shopWallSlate';
        frameBox(seating, u, foot + 0.38, -0.81, (r - l) * 0.56, 0.32, 0.31);
        frameBox(seating, u, foot + 0.68, -1.0, (r - l) * 0.56, 0.37, 0.11);
        frameBox('centralOak', u + (r - l) * 0.28, foot + 0.44, -0.76, 0.31, 0.07, 0.29);
        frameBox('centralBronze', u + (r - l) * 0.28, foot + 0.21, -0.76, 0.06, 0.40, 0.07);
        panel('windowGlow', u - 0.21, u + 0.21, head - 0.55, head - 0.39, -0.89);
      }
      from = next;
    }
  });
  box(trim, 0, baseH + 0.03, 0, w + 0.24, 0.35, d + 0.24);

  const lowerRows = plan.floors - (tower ? 3 : 2);
  tier(w, d, 0, baseH, lowerRows);
  const upperY = baseH + lowerRows * FLOOR_H;
  const upperW = w - (mall ? 6.0 : tower ? 4.2 : 2.3);
  const upperD = d - (mall ? 4.4 : tower ? 3.0 : 2.35);
  tier(upperW, upperD, mall ? -0.7 : 0, upperY, tower ? 2 : 1);
  const roofY = h + baseH + 0.29;
  if (deco) {
    for (let level = 0; level < 3; level++) {
      const width = 8.5 - level * 1.75, depth = 3.6 - level * 0.72;
      box(level === 2 ? 'facadeBronze' : TRIM, 0, roofY + 0.72 + level * 0.66, upperD / 2 - 3.1,
        width, 1.45, depth);
    }
    for (const offset of [-1, 0, 1]) box('facadeBronze', offset * 1.15, roofY + 1.35, upperD / 2 - 1.3, 0.23, 2.14, 0.25);
  }
  if (modern) {
    box('laConcrete', -upperW * 0.32, roofY + 0.9, -0.8, 3.3, 1.8, upperD - 3.2);
    box('laWhite', -upperW * 0.32, roofY + 1.89, -0.8, 3.65, 0.18, upperD - 2.9);
  }
  if (industrial) {
    for (let bay = 0; bay < 3; bay++) {
      const start = -6.3 + bay * 4.15, crest = start + 2.7, end = start + 3.95;
      const left = -upperW / 2 + 0.35, right = upperW / 2 - 0.35;
      const top = roofY + 1.85;
      poly('shopSkylight', [[right, roofY, start], [left, roofY, start], [left, top, crest], [right, top, crest]]);
      poly('amDeckSilver', [[right, top, crest], [left, top, crest], [left, roofY, end], [right, roofY, end]]);
      poly('shopWallBrick', [[right, roofY, end], [right, roofY, start], [right, top, crest]]);
      poly('shopWallBrick', [[left, roofY, start], [left, roofY, end], [left, top, crest]]);
      box('shopSteel', 0, top, crest, right - left + 0.1, 0.11, 0.13);
      for (let rib = 1; rib <= 7; rib++) {
        const x = left + (right - left) * rib / 8;
        poly('shopSteel', [[x + 0.055, roofY + 0.025, start], [x - 0.055, roofY + 0.025, start],
          [x - 0.055, top + 0.025, crest], [x + 0.055, top + 0.025, crest]]);
      }
    }
  }
  if (mall && !industrial) {
    const skylight = new Faces();
    const left = -8.6, right = 8.6, front = 0.65, rear = -1.35, ridge = -0.35;
    const rise = 1.3;
    skylight.poly([[left, roofY, front], [right, roofY, front], [right, roofY + rise, ridge], [left, roofY + rise, ridge]]);
    skylight.poly([[right, roofY, rear], [left, roofY, rear], [left, roofY + rise, ridge], [right, roofY + rise, ridge]]);
    skylight.poly([[right, roofY, front], [right, roofY, rear], [right, roofY + rise, ridge]]);
    skylight.poly([[left, roofY, rear], [left, roofY, front], [left, roofY + rise, ridge]]);
    add('shopSkylight', skylight.build());
    for (const z of [front, rear]) box(TRIM, 0, roofY, z, 17.3, 0.12, 0.11);
    box(TRIM, 0, roofY + rise, ridge, 17.3, 0.11, 0.12);
    for (let i = 0; i <= 8; i++) {
      const x = left + (right - left) * i / 8;
      const l = x - 0.055, r = x + 0.055, low = roofY + 0.022, top = low + rise;
      poly(TRIM, [[l, low, front], [r, low, front], [r, top, ridge], [l, top, ridge]]);
      poly(TRIM, [[r, low, rear], [l, low, rear], [l, top, ridge], [r, top, ridge]]);
    }
  }
  if (!industrial) box(wall, 0, roofY + 0.68, mall ? -4.1 : -2, mall ? 9 : 5.5, 1.36, mall ? 3.6 : 3.1);
  if (!industrial) box(trim, 0, roofY + 1.42, mall ? -4.1 : -2, mall ? 9.2 : 5.7, 0.14, mall ? 3.8 : 3.3);
  if (!industrial) for (const y of [0.55, 0.77, 0.99]) box(FRAME, 0, roofY + y, mall ? -2.28 : -0.43, 1.8, 0.08, 0.055);

  for (const [key, group] of faces) add(key, group.build());
  const result = new Map([...parts].map(([key, group]) => [key, merged(group)]));
  shadowEnvelope(result, wall, () => merged([
    block(0, (SIDEWALK_H + upperY) / 2, 0, w, upperY - SIDEWALK_H, d),
    block(0, (upperY + roofY) / 2, mall ? -0.7 : 0, upperW, roofY - upperY, upperD),
    ...(industrial ? [] : [block(0, roofY + 0.7, mall ? -4.1 : -2, mall ? 9 : 5.5, 1.4, mall ? 3.6 : 3.1)]),
  ]));
  models.set(id, result);
  return result;
}
