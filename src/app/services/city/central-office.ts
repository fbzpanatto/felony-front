import { shadowEnvelope } from './building-lod';
import { SIDEWALK_H } from '../../models/city-levels';
import { Faces, FLOOR_H, merged } from './building-kit';
import { GROUND_H, type Job } from './facade-core';
import { CENTRAL_OFFICE_GLASS } from '../graphics/glass-surface';
import { CENTRAL_OFFICE_LIGHT } from '../graphics/pilot-night';
import { centralBookshop, centralCafe, centralLobby } from './central-office-interiors';
import { outlinedSign } from './market-vila-sign';
import type { BufferGeometry } from 'three';

export const CENTRAL_OFFICE_RECT = { x: 0, z: 0, sx: 24, sz: 20 } as const;
export const CENTRAL_OFFICE_FLOORS = 6;
export const CENTRAL_OFFICE_CHAMFER = 5.8;

type Point = readonly [number, number];
type Vertex = readonly [number, number, number];
type UV = readonly [number, number];

const STONE = 'centralStone';
const CORNICE = 'centralCornice';
const BRICK = 'centralBrick';
const FRAME = 'centralBronze';
const INNER = 'shopInterior';
const DECK = 'shopRoofGravel';
const GLASS = 'shopGlass';

function outline(w: number, d: number, cut: number): readonly Point[] {
  return [[-w / 2, -d / 2], [-w / 2, d / 2], [w / 2 - cut, d / 2], [w / 2, d / 2 - cut], [w / 2, -d / 2]];
}

export function centralOffice({ p, h }: Job): void {
  const crown = h - FLOOR_H;
  const retailTop = GROUND_H + 0.54;
  const base = outline(p.w, p.d, CENTRAL_OFFICE_CHAMFER);
  const top = outline(p.w - 2.2, p.d - 2.2, 5.15);
  const mesh = cachedCentralOffice(base, top, retailTop, crown, h);
  for (const [material, geometry] of mesh) p.piece(material, geometry, 0, 0, 0, 1, 1, 1, 0, 1);
}

const offices = new Map<string, ReadonlyMap<string, BufferGeometry>>();

function cachedCentralOffice(base: readonly Point[], top: readonly Point[], retailTop: number, crown: number, height: number) {
  const id = JSON.stringify([base, top, retailTop, crown, height]);
  const existing = offices.get(id);
  if (existing) return existing;

  const faces = new Map<string, Faces>();
  const inserts = new Map<string, BufferGeometry[]>();
  const poly = (material: string, points: readonly Vertex[], uv?: readonly UV[]): void => {
    let group = faces.get(material);
    if (!group) faces.set(material, group = new Faces());
    group.poly(points, uv);
  };

  const roof = (ring: readonly Point[], material: string, y: number): void =>
    poly(material, ring.map(([x, z]) => [x, y, z]));

  function cornice(ring: readonly Point[], bottom: number, topY: number, overhang: number, innerHeight = 0): void {
    const normal = (a: Point, b: Point): Point => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(a[1] - b[1]) / length, (b[0] - a[0]) / length];
    };
    const outside = ring.map((p, i): Point => {
      const [ax, az] = normal(ring[(i + ring.length - 1) % ring.length], p);
      const [bx, bz] = normal(p, ring[(i + 1) % ring.length]);
      const reach = overhang / (1 + ax * bx + az * bz);
      return [p[0] + (ax + bx) * reach, p[1] + (az + bz) * reach];
    });
    const at = ([x, z]: Point, y: number): Vertex => [x, y, z];
    ring.forEach((p, i) => {
      const n = (i + 1) % ring.length, q = ring[n], a = outside[i], b = outside[n];
      poly(CORNICE, [at(a, bottom), at(b, bottom), at(b, topY), at(a, topY)]);
      poly(CORNICE, [at(a, topY), at(b, topY), at(q, topY), at(p, topY)]);
      poly(CORNICE, [at(p, bottom), at(q, bottom), at(b, bottom), at(a, bottom)]);
      if (innerHeight > 0) poly(CORNICE, [at(q, topY - innerHeight), at(p, topY - innerHeight), at(p, topY), at(q, topY)]);
    });
  }

  function elevations(ring: readonly Point[], build: (wall: ReturnType<typeof elevation>, side: number) => void): void {
    ring.forEach((start, side) => build(elevation(start, ring[(side + 1) % ring.length]), side));
  }

  function elevation(a: Point, b: Point) {
    const width = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const tx = (b[0] - a[0]) / width, tz = (b[1] - a[1]) / width;
    const point = (u: number, y: number, depth: number): Vertex => [a[0] + tx * u + tz * depth, y, a[1] + tz * u - tx * depth];
    const panel = (mat: string, l: number, r: number, y0: number, y1: number, d = 0): void =>
      poly(mat, [point(l, y0, d), point(r, y0, d), point(r, y1, d), point(l, y1, d)]);
    const sill = (mat: string, l: number, r: number, y: number, front: number, back: number): void =>
      poly(mat, [point(l, y, front), point(r, y, front), point(r, y, back), point(l, y, back)]);
    const sides = (mat: string, l: number, r: number, y0: number, y1: number, front: number, back: number): void => {
      poly(mat, [point(l, y0, back), point(l, y1, back), point(l, y1, front), point(l, y0, front)]);
      poly(mat, [point(r, y0, front), point(r, y1, front), point(r, y1, back), point(r, y0, back)]);
    };
    const bring = (mat: string, geometry: BufferGeometry, u: number, y: number, depth: number, w: number, h: number, d = 1): void => {
      const [x, py, z] = point(u, y, depth);
      const part = geometry.clone().scale(w, h, d).rotateY(Math.atan2(-tz, tx)).translate(x, py, z);
      const group = inserts.get(mat);
      if (group) group.push(part);
      else inserts.set(mat, [part]);
    };
    const face = (material: string, vertices: readonly Vertex[], uv?: readonly UV[]): void => {
      const points = vertices.map(([x, y, depth]) => point(x, y, depth));
      poly(material, points, uv);
      if (material === 'centralLinen') poly(CENTRAL_OFFICE_LIGHT, points, points.map(() => [0.52, 0]));
    };
    const light = (vertices: readonly Vertex[], strength: readonly number[]): void =>
      face(CENTRAL_OFFICE_LIGHT, vertices, strength.map(value => [value, 0]));
    const box = (material: string, l: number, r: number, y0: number, y1: number, front: number, back: number): void => {
      panel(material, l, r, y0, y1, front);
      sill(material, l, r, y1, front, back);
      sides(material, r, l, y0, y1, front, back);
      if (material === 'centralOak' || material === 'centralLinen') {
        const strength = material === 'centralLinen' ? 0.58 : 0.17;
        light([[l, y1, front], [r, y1, front], [r, y1, back], [l, y1, back]],
          [strength, strength, strength * 0.68, strength * 0.68]);
      }
    };
    return { width, panel, sill, sides, bring, face, box, light };
  }

  function officesWall(wall: ReturnType<typeof elevation>, side: number, bottom: number, topY: number, count: number): void {
    const { width, panel, sill, sides, face } = wall;
    const bays = side === 2 ? 1 : width > 16 ? 3 : 2;
    const pitch = width / bays;
    const pier = side === 2 ? 0.63 : 0.66;
    const floor = (topY - bottom) / count;
    panel(STONE, 0, pier, bottom, topY);
    for (let i = 0; i < bays; i++) {
      const l = i * pitch + pier, r = (i + 1) * pitch - pier;
      panel(STONE, r, Math.min(width, r + 2 * pier), bottom, topY);
      sides(STONE, l, r, bottom, topY, 0, 1.36);
      for (let row = 0; row < count; row++) {
        const y = bottom + row * floor;
        panel(BRICK, l, r, y + 1.84, y + floor, 0.28);
        sill(BRICK, l, r, y + 1.84, 1.36, 0.28);
        panel(GLASS, l, r, y + 0.02, y + 1.85, 1.36);
        sill(STONE, l, r, y + 0.03, 0, 0.55);
        sill(FRAME, l, r, y + 0.03, 0.55, 1.36);
        const mid = (l + r) / 2;
        panel(FRAME, mid - 0.052, mid + 0.052, y + 0.02, y + 1.84, 0.68);
        panel(FRAME, l, r, y + 0.02, y + 0.13, 0.68);
        panel(FRAME, l, r, y + 1.75, y + 1.84, 0.68);
        panel(FRAME, l, l + 0.085, y + 0.12, y + 1.75, 0.68);
        panel(FRAME, r - 0.085, r, y + 0.12, y + 1.75, 0.68);
        if ((side + i + row) % 3 !== 0) {
          const desk = l + (r - l) * ((row + i) % 2 === 0 ? 0.28 : 0.71);
          panel('shopWood', desk - 0.64, desk + 0.64, y + 0.16, y + 0.64, 0.94);
          sill(INNER, desk - 0.66, desk + 0.66, y + 0.64, 0.85, 1.33);
          panel('shopFrame', desk - 0.25, desk + 0.14, y + 0.64, y + 0.99, 1.21);
        }
        const pane = (r - l) / 2;
        for (let half = 0; half < 2; half++) {
          const start = l + half * pane;
          const seed = ((side * 13 + i * 7 + row * 17 + half * 11) % 41 + 1) / 26;
          const x0 = start + 0.12, x1 = start + pane - 0.12;
          face('windowGlow', [[x0, y + 0.12, 1.34], [x1, y + 0.12, 1.34], [x1, y + 1.7, 1.34], [x0, y + 1.7, 1.34]],
            [[seed, 2], [seed, 2], [seed, 3], [seed, 3]]);
        }
      }
    }
  }

  elevations(base, (wall, side) => {
    const { width, panel, sill, sides, bring, box, face, light } = wall;
    officesWall(wall, side, retailTop, crown, 4);
    if (side !== 1 && side !== 2 && side !== 3) {
      panel(STONE, 0, width, 0, retailTop - 0.33);
      return;
    }

    const lobby = side === 2, cafe = side === 1;
    const l = lobby ? 0.56 : cafe ? 2.25 : 1.56;
    const r = width - (lobby ? 0.56 : cafe ? 1.42 : 1.70);
    const openingTop = lobby ? 3.36 : 2.82;
    const floor = SIDEWALK_H + 0.03;
    const fasciaTop = retailTop - 0.33;
    const fascia = lobby ? CORNICE : cafe ? 'centralOlive' : 'centralBlue';
    const depth = lobby ? 5.4 : cafe ? 4.75 : 4.95;
    const taper = lobby ? 1.62 : 0;
    panel(STONE, 0, l, 0, fasciaTop);
    panel(STONE, r, width, 0, fasciaTop);
    panel(STONE, l, r, 0, floor);
    sides(STONE, l, r, floor, fasciaTop, 0, 0.72);
    box(fascia, l, r, openingTop, fasciaTop, -0.15, 0.04);
    sill(fascia, l, r, openingTop, 0.04, -0.15);
    bring(lobby ? 'centralWalnut' : 'shopCream', outlinedSign(lobby ? 'EDIFÍCIO CENTRAL' : cafe ? 'CAFÉ' : 'LIVRARIA', !lobby),
      (l + r) / 2, (fasciaTop + openingTop) / 2 - 0.04, -0.165, lobby ? 6.15 : cafe ? 6.45 : 8.0, lobby ? 0.35 : 0.51);

    const ceiling = openingTop + 0.15;
    const backL = l + taper, backR = r - taper;
    const pavement: readonly Vertex[] = [[l, floor, 0], [r, floor, 0], [backR, floor, depth], [backL, floor, depth]];
    face('centralFloor', pavement);
    light(pavement, [0.19, 0.19, 0.46, 0.46]);
    face('centralShade', [[l, ceiling, 0], [backL, ceiling, depth], [backR, ceiling, depth], [r, ceiling, 0]]);
    face('centralPlaster', [[l, floor, 0.72], [backL, floor, depth], [backL, ceiling, depth], [l, ceiling, 0.72]]);
    face('centralPlaster', [[backR, floor, depth], [r, floor, 0.72], [r, ceiling, 0.72], [backR, ceiling, depth]]);
    panel('centralPlaster', backL, backR, floor, ceiling, depth);
    light([[backL, 0.92, depth], [backR, 0.92, depth], [backR, ceiling, depth], [backL, ceiling, depth]], [0.19, 0.19, 0.27, 0.27]);
    panel('centralOak', backL, backR, floor, 0.92, depth - 0.035);
    for (const t of [0.03, 0.24, 0.47, 0.70, 0.94]) {
      const x = backL + (backR - backL) * t;
      box('centralWalnut', x, x + 0.055, 0.95, ceiling - 0.21, depth - 0.055, depth - 0.015);
    }

    const mid = (l + r) / 2;
    const paneDepth = lobby ? 0.92 : 0.5;
    const posts = lobby ? [l + 0.11, mid - 0.99, mid, mid + 0.99, r - 0.11]
      : [l + 0.11, l + (r - l) * 0.47, r - 0.11];
    for (const x of posts) box(FRAME, x - 0.057, x + 0.057, floor, openingTop, paneDepth - 0.13, paneDepth + 0.07);
    box(FRAME, l, r, openingTop - 0.11, openingTop, paneDepth - 0.13, paneDepth + 0.07);
    box(FRAME, l, r, floor, floor + 0.09, paneDepth - 0.13, paneDepth + 0.07);
    if (lobby) {
      const head = 2.49;
      box(FRAME, l, r, head - 0.045, head + 0.045, paneDepth - 0.13, paneDepth + 0.07);
      for (const hand of [-0.15, 0.15]) {
        box('shopSteel', mid + hand - 0.024, mid + hand + 0.024, 0.94, 1.23, paneDepth - 0.22, paneDepth - 0.07);
      }
    }
    panel(CENTRAL_OFFICE_GLASS, l + 0.05, r - 0.05, floor + 0.06, openingTop - 0.06, paneDepth);
    const layout = lobby ? centralLobby : cafe ? centralCafe : centralBookshop;
    layout({ box, face }, l, r, depth, ceiling);
  });

  cornice(base, retailTop - 0.33, retailTop, 0.10);
  roof(base, CORNICE, retailTop);
  cornice(base, crown - 0.25, crown + 0.24, 0.06, 0.04);
  roof(base, DECK, crown + 0.23);
  elevations(top, (wall, side) => {
    officesWall(wall, side, crown, height, 1);
  });
  cornice(top, height - 0.27, height + 0.43, 0.06, 0.35);
  roof(top, DECK, height + 0.08);

  const room = outline(4.6, 3.7, 0.001).map(([x, z]): Point => [x + 0.75, z - 2.1]);
  elevations(room, (wall, side) => {
    wall.panel(STONE, 0, wall.width, height + 0.08, height + 2.03);
    if (side === 1) wall.panel('houseDoor', 0.53, 1.3, height + 0.08, height + 1.65, -0.015);
    if (side === 3) for (const y of [1.15, 1.37, 1.59]) wall.panel('shopFrame', 0.8, 1.9, height + y, height + y + 0.09, -0.015);
  });
  roof(room, STONE, height + 2.03);
  const core = outline(-2 * base[0][0] - 3.8, -2 * base[0][1] - 3.8, 4.67);
  elevations(core, wall => wall.panel('shopFrame', 0, wall.width, retailTop, crown));

  for (const [material, f] of faces) {
    const group = inserts.get(material);
    if (group) group.push(f.build());
    else inserts.set(material, [f.build()]);
  }
  const result = new Map([...inserts].map(([material, parts]) => [material, merged(parts)]));
  shadowEnvelope(result, STONE, () => {
    const shell = new Faces();
    const tier = (ring: readonly Point[], bottom: number, topY: number): void => {
      ring.forEach(([x, z], i) => {
        const [a, b] = ring[(i + 1) % ring.length];
        shell.poly([[x, bottom, z], [a, bottom, b], [a, topY, b], [x, topY, z]]);
      });
      shell.poly(ring.map(([x, z]) => [x, topY, z]));
      shell.poly(ring.map(([x, z]): Vertex => [x, bottom, z]).reverse());
    };
    tier(base, SIDEWALK_H, crown + 0.23);
    tier(top, crown, height + 0.43);
    tier(room, height, height + 2.03);
    return shell.build();
  });
  offices.set(id, result);
  return result;
}
