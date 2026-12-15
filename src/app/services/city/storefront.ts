import type { BufferGeometry } from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import { Faces, Placer, WALL_T, cached, interiorGeo, merged, signIndex, signWord, storefrontAwningGeo, type InteriorKind, type SignWord } from './building-kit';
import { GROUND_H, type Job } from './facade-core';
import { retailDisplay } from './market-vila-display';
import { outlinedSign, retailSign } from './market-vila-sign';
import { CENTRAL_OFFICE_GLASS } from '../graphics/glass-surface';
import { CENTRAL_OFFICE_LIGHT } from '../graphics/pilot-night';

export type StorefrontPilot = 'bakery' | 'bookshop' | 'market' | 'legacy';
export function cornerRetailFascia(job: Job) {
  return job.style.key === 'latin' ? { reach: 0.22, bottom: 3.27, top: 3.59 } : { reach: 0.84, bottom: 3.32, top: 3.49 };
}

interface Opening {
  readonly left: number;
  readonly right: number;
  readonly sill: number;
  readonly head: number;
  readonly depth: number;
  readonly door?: boolean;
}

interface Front {
  readonly width: number;
  readonly u: number;
  readonly v: number;
  readonly nu: number;
  readonly nv: number;
  readonly depthScale?: number;
}

const BAKERY: readonly Opening[] = [
  { left: -0.43, right: 0.12, sill: 0.82, head: 2.85, depth: 0.53 },
  { left: 0.23, right: 0.41, sill: SIDEWALK_H, head: 2.76, depth: 0.95, door: true },
];
const BOOKSHOP: readonly Opening[] = [
  { left: -0.4, right: -0.11, sill: 1.05, head: 2.83, depth: 0.72 },
  { left: 0.03, right: 0.2, sill: SIDEWALK_H, head: 2.87, depth: 1.05, door: true },
];
const MARKET_WINDOW: readonly Opening[] = [{ left: -0.39, right: 0.38, sill: 0.7, head: 2.92, depth: 0.54 }];
const MARKET_DOOR: readonly Opening[] = [{ left: -0.34, right: 0.34, sill: SIDEWALK_H, head: 2.78, depth: 0.83, door: true }];
const MARKET: readonly Opening[] = [
  { left: -0.44, right: -0.15, sill: 0.65, head: 2.88, depth: 0.66 },
  { left: -0.1, right: 0.1, sill: SIDEWALK_H, head: 2.96, depth: 0.94, door: true },
  { left: 0.17, right: 0.43, sill: 0.8, head: 2.88, depth: 0.66 },
];
const WIDE: readonly Opening[] = [
  { left: -0.43, right: -0.1, sill: 0.65, head: 2.86, depth: 0.63 },
  { left: -0.055, right: 0.055, sill: SIDEWALK_H, head: 2.96, depth: 0.94, door: true },
  { left: 0.12, right: 0.42, sill: 0.82, head: 2.86, depth: 0.63 },
];
const CENTER_ENTRY: Opening = { left: -0.23, right: 0.23, sill: SIDEWALK_H, head: 2.72, depth: 0.96, door: true };
const SIDE_ENTRY: Opening = { left: -0.42, right: 0.035, sill: SIDEWALK_H, head: 2.72, depth: 1, door: true };
const SIDE_LIGHT: Opening = { left: 0.18, right: 0.35, sill: 0.85, head: 2.56, depth: 0.75 };
const VILLA_WINDOW: Opening = { left: -0.24, right: 0.24, sill: 1.05, head: 2.63, depth: 0.68 };
const storefronts = new Map<string, ReadonlyMap<string, BufferGeometry>>();

const RETAIL_INTERIORS: Readonly<Partial<Record<SignWord, readonly [InteriorKind, string]>>> = {
  CAFE: ['tables', 'shopCream'], MERCADO: ['goods', 'seatYellow'], PADARIA: ['counter', 'parkGravel'], FARMA: ['goods', 'shopCream'],
  LANCHES: ['tables', 'seatRed'], BANCO: ['counter', 'shopWood'], HOTEL: ['lobby', 'shrubGreen'], PIZZA: ['tables', 'seatRed'],
  LIVROS: ['books', 'cnTimberRed'], FLORES: ['plants', 'shrubGreen'], BAR: ['tables', 'seatYellow'], OFICINA: ['goods', 'shopSteel'], PORTO: ['goods', 'seatYellow'],
};

export function retailInterior(word: number | null): readonly [InteriorKind, string] {
  return word === null ? ['lobby', 'shrubGreen'] : RETAIL_INTERIORS[signWord(word)] ?? ['goods', 'seatYellow'];
}

type StorefrontJob = Pick<Job, 'p' | 'wall' | 'trim' | 'storefrontDepth' | 'streetFrontage'> & {
  readonly style: Pick<Job['style'], 'key'>;
};

function facade(job: StorefrontJob, id: string, front: Front, openings: readonly Opening[], footing: string): void {
  const { p } = job;
  const { width, u, v, nu, nv, depthScale = 1 } = front;
  const wall = cached(`pilot-store-wall-${id}`, () => {
    const f = new Faces();
    const panel = (a: number, b: number, lo: number, hi: number): void =>
      f.poly([[a, lo, 0], [b, lo, 0], [b, hi, 0], [a, hi, 0]]);
    let edge = -0.5;
    for (const { left, right, sill, head, depth } of openings) {
      panel(edge, left, 0, GROUND_H);
      panel(left, right, head, GROUND_H);
      f.poly([[left, head, -depth], [left, head, 0], [left, sill, 0], [left, sill, -depth]]);
      f.poly([[right, head, 0], [right, head, -depth], [right, sill, -depth], [right, sill, 0]]);
      f.poly([[left, head, -depth], [right, head, -depth], [right, head, 0], [left, head, 0]]);
      edge = right;
    }
    panel(edge, 0.5, 0, GROUND_H);
    return f.build();
  });
  const base = cached(`pilot-store-base-${id}`, () => {
    const f = new Faces();
    for (const { left, right, sill, depth } of openings) {
      f.poly([[left, 0, 0], [right, 0, 0], [right, sill, 0], [left, sill, 0]]);
      f.poly([[left, sill, 0], [right, sill, 0], [right, sill, -depth], [left, sill, -depth]]);
    }
    return f.build();
  });
  p.piece(job.wall, wall, u, 0, v, width, 1, depthScale, nu, nv);
  p.piece(footing, base, u, 0, v, width, 1, depthScale, nu, nv);
}

const pane = () => cached('pilot-store-pane', () => {
  const f = new Faces();
  f.poly([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]]);
  return f.build();
});

function insert(job: StorefrontJob, front: Front, opening: Opening, word: number | null, layerGap = 0.01): void {
  const { p } = job;
  const { width, nu, nv, depthScale = 1 } = front;
  const { left, right, door, sill } = opening;
  const height = opening.head - sill;
  const depth = opening.depth * depthScale;
  const scale = Math.hypot(nu, nv);
  const offset = width * (left + right) / 2 * p.frontSign / scale;
  const u = front.u + nv * offset - nu * depth / scale;
  const v = front.v - nu * offset - nv * depth / scale;
  const span = width * (right - left);
  const panel = pane();
  if (door) {
    p.piece('shopFrame', panel, u, sill, v, span, height, 1, nu, nv);
    const glazed = word === signIndex('MERCADO') ? 0.35 : 0.68;
    p.piece('houseDoor', panel, u + nu * layerGap, sill, v + nv * layerGap, span * 0.86, height * 0.94, 1, nu, nv);
    p.piece('shopFrame', panel, u + nu * layerGap * 2, sill + height * glazed, v + nv * layerGap * 2, span * 0.7, height * (0.9 - glazed), 1, nu, nv);
    return;
  }
  const [kind, goodsColor] = retailInterior(word);
  const name = word === null ? undefined : signWord(word);
  const detailed = (job.style.key === 'latin' || (job.storefrontDepth ?? 0) >= 1)
    && kind !== 'lobby' && name !== undefined && name !== 'BANCO';
  const [shelves, goods] = detailed
    ? retailDisplay(kind, name, left + right > 0 ? -1 : 1)
    : interiorGeo(kind, 1, 2);
  p.piece('shopFrame', panel, u, sill, v, span, height, 1, nu, nv);
  p.piece('windowGlow', panel, u + nu * 0.012, sill + height * 0.78, v + nv * 0.012, span * 0.63, height * 0.05, 1, nu, nv);
  const inset = (detailed ? 0.023 : 0.12) * depthScale;
  const displayDepth = detailed ? depth * 0.76 : inset;
  const displayWidth = span * (detailed ? 0.92 : 0.75);
  p.piece('shopWood', shelves, u + nu * inset, sill, v + nv * inset, displayWidth, height * 0.84, displayDepth, nu, nv);
  p.piece(goodsColor, goods, u + nu * inset, sill, v + nv * inset, displayWidth, height * 0.84, displayDepth, nu, nv);
}

export function recessedEntrance(job: Job, maxCover: number, villaWindows: boolean): void {
  const { p, wall, trim } = job;
  const width = Math.min(4.8, p.w * 0.5);
  const front = p.d / 2;
  const offset = maxCover > 0 && p.roll(143) < 0.5;
  const door = offset ? SIDE_ENTRY : CENTER_ENTRY;
  const depth = job.storefrontDepth ?? 0.26;
  const entry: Front = { width, u: 0, v: front, nu: 0, nv: 1, depthScale: depth };
  facade(job, offset ? 'entry-sidelight' : 'entry-center', entry, offset ? [door, SIDE_LIGHT] : [door], trim);
  insert(job, entry, door, null, job.entranceLayerGap);

  const opening = offset ? SIDE_LIGHT : door;
  const lightU = p.frontSign * width * (opening.left + opening.right) / 2;
  const lightW = width * (opening.right - opening.left);
  const lightDepth = front - depth * opening.depth;
  const glass = pane();
  if (offset) p.piece('shopFrame', glass, lightU, opening.sill, lightDepth, lightW, opening.head - opening.sill, 1, 0, 1);
  const glowBase = offset ? opening.sill + 0.09 : 2.05;
  const glowHeight = (offset ? opening.head - opening.sill : door.head - glowBase) - 0.18;
  p.box('windowGlow', lightU, glowBase + glowHeight / 2, lightDepth + 0.027, lightW * (offset ? 0.74 : 0.62), glowHeight, 0.008);

  const pier = (p.w - width) / 2;
  for (const side of [-1, 1]) {
    const u = side * (width + pier) / 2;
    if (villaWindows) {
      facade(job, 'entry-villa-window', { ...entry, u, width: pier }, [VILLA_WINDOW], trim);
      const windowWidth = pier * (VILLA_WINDOW.right - VILLA_WINDOW.left);
      const windowHeight = VILLA_WINDOW.head - VILLA_WINDOW.sill;
      const glazing = front - depth * VILLA_WINDOW.depth;
      const frame = cached('entry-villa-window-frame', () => {
        const f = new Faces();
        for (const [left, right, bottom, top] of [
          [-0.5, -0.46, 0, 1], [0.46, 0.5, 0, 1], [-0.46, 0.46, 0, 0.045], [-0.46, 0.46, 0.955, 1], [-0.46, 0.46, 0.54, 0.58],
        ]) f.poly([[left, bottom, 0], [right, bottom, 0], [right, top, 0], [left, top, 0]]);
        return f.build();
      });
      p.piece('shopGlass', glass, u, VILLA_WINDOW.sill, glazing, windowWidth, windowHeight, 1, 0, 1);
      p.piece(trim, frame, u, VILLA_WINDOW.sill, glazing + 0.025, windowWidth, windowHeight, 1, 0, 1);
    } else {
      p.box(wall, u, GROUND_H / 2, front - 0.16, pier, GROUND_H, 0.32);
    }
  }
  if (maxCover > 0) {
    const reach = Math.min(maxCover, offset ? 0.08 : 0.58);
    const doorU = p.frontSign * width * (door.left + door.right) / 2;
    p.box(trim, doorU, 2.87, front + reach / 2 - 0.04, width * (door.right - door.left) + 0.44, 0.22, reach + 0.08);
  }
  p.box(trim, 0, GROUND_H + 0.05, front + 0.05, p.w + 0.08, 0.14, 0.14);
}

const HOTEL_LOBBY: readonly Opening[] = [
  { left: -0.455, right: -0.166, sill: 0.39, head: 3.02, depth: 0.52 },
  { left: -0.135, right: 0.135, sill: SIDEWALK_H, head: 3.16, depth: 0.82, door: true },
  { left: 0.166, right: 0.455, sill: 0.39, head: 3.02, depth: 0.52 },
];

const CIVIC_LOBBY: readonly Opening[] = [
  { left: -0.4, right: -0.175, sill: 0.65, head: 2.95, depth: 0.54 },
  { left: -0.105, right: 0.105, sill: SIDEWALK_H, head: 3.1, depth: 0.75, door: true },
  { left: 0.175, right: 0.4, sill: 0.65, head: 2.95, depth: 0.54 },
];

const RESIDENTIAL_LOBBY: readonly Opening[] = [
  { left: -0.36, right: -0.17, sill: 0.72, head: 2.63, depth: 0.43 },
  { left: -0.115, right: 0.095, sill: SIDEWALK_H, head: 2.85, depth: 0.72, door: true },
  { left: 0.16, right: 0.32, sill: 0.55, head: 2.63, depth: 0.63 },
];

export type LobbyProfile = 'hotel' | 'office' | 'civic' | 'residential';

export function recessedLobby(job: Job, profile: LobbyProfile, maxReach = profile === 'residential' ? 1.35 : 2.3): void {
  const openings = profile === 'civic' ? CIVIC_LOBBY : profile === 'residential' ? RESIDENTIAL_LOBBY : HOTEL_LOBBY;
  const { p } = job;
  const { w, d } = p;
  const front = d / 2;
  const reach = Math.min(maxReach, d * 0.25);
  const core = cached(`hotel-lobby-core-${d}-${job.h}-${reach}`, () => {
    const f = new Faces();
    const back = -d / 2 + WALL_T, edge = front - WALL_T;
    const lower = edge - reach;
    f.poly([[-0.5, 0, lower], [0.5, 0, lower], [0.5, GROUND_H, lower], [-0.5, GROUND_H, lower]]);
    if (job.h > GROUND_H) {
      f.poly([[-0.5, GROUND_H, edge], [0.5, GROUND_H, edge], [0.5, job.h, edge], [-0.5, job.h, edge]]);
    }
    f.poly([[0.5, 0, edge], [0.5, 0, back], [0.5, job.h, back], [0.5, job.h, edge]]);
    f.poly([[0.5, 0, back], [-0.5, 0, back], [-0.5, job.h, back], [0.5, job.h, back]]);
    f.poly([[-0.5, 0, back], [-0.5, 0, edge], [-0.5, job.h, edge], [-0.5, job.h, back]]);
    return f.build();
  });
  const threshold = cached(`lobby-threshold-${profile}`, () => {
    const { left, right, depth } = openings[1];
    const f = new Faces();
    const y = SIDEWALK_H + 0.012;
    f.poly([[left, y, 0], [right, y, 0], [right, y, -depth], [left, y, -depth]]);
    return f.build();
  });
  const fittings = cached(`lobby-bronze-${profile}`, () => {
    const f = new Faces();
    for (const { left, right, sill, head, depth, door } of openings) {
      const z = -depth + 0.025;
      const x = (left + right) / 2;
      f.poly([[x - 0.004, sill, z], [x + 0.004, sill, z], [x + 0.004, head, z], [x - 0.004, head, z]]);
      const y = door ? 2.43 : 2.55;
      f.poly([[left, y, z], [right, y, z], [right, y + 0.07, z], [left, y + 0.07, z]]);
    }
    return f.build();
  });
  const glass = cached(`lobby-glass-${profile}`, () => {
    const f = new Faces();
    for (const { left, right, sill, head, depth } of openings) {
      f.poly([[left, sill, -depth], [right, sill, -depth], [right, head, -depth], [left, head, -depth]]);
    }
    return f.build();
  });
  const room = cached('hotel-lobby-room', () => {
    const f = new Faces();
    const z = -0.98;
    f.poly([[-0.47, 0.2, z], [0.47, 0.2, z], [0.47, 3.25, z], [-0.47, 3.25, z]]);
    f.poly([[-0.46, 0.26, -0.43], [0.46, 0.26, -0.43], [0.46, 0.26, z], [-0.46, 0.26, z]]);
    f.poly([[-0.46, 3.22, z], [0.46, 3.22, z], [0.46, 3.22, -0.36], [-0.46, 3.22, -0.36]]);
    return f.build();
  });
  const furniture = cached(`lobby-furnishings-${profile}`, () => {
    const f = new Faces();
    f.poly([[-0.46, 0.26, -0.97], [0.46, 0.26, -0.97], [0.46, 0.82, -0.97], [-0.46, 0.82, -0.97]]);
    const layout = profile === 'hotel' ? [
      [-0.42, -0.27, 0.34, 0.78, 0.74], [-0.38, -0.24, 0.78, 1.09, 0.83],
      [0.035, 0.12, 0.27, 1.11, 0.91],
      [0.25, 0.4, 0.32, 0.9, 0.75], [0.28, 0.35, 0.27, 0.51, 0.62],
    ] : profile === 'residential' ? [
      [-0.35, -0.27, 0.34, 0.83, 0.78], [0.23, 0.31, 0.28, 1.04, 0.85],
    ] : profile === 'civic' ? [
      [-0.33, -0.17, 0.25, 0.96, 0.77], [0.22, 0.37, 0.28, 1.15, 0.86],
    ] : [
      [-0.39, -0.23, 0.27, 1.12, 0.81], [-0.12, -0.04, 0.27, 1.12, 0.9],
      [0.21, 0.41, 0.33, 0.62, 0.74], [0.25, 0.37, 0.62, 1.02, 0.84],
    ];
    for (const [left, right, y, top, depth] of layout) {
      const edge = -depth;
      const back = edge - 0.046;
      f.poly([[left, y, edge], [right, y, edge], [right, top, edge], [left, top, edge]]);
      f.poly([[left, top, edge], [right, top, edge], [right, top, back], [left, top, back]]);
      f.poly([[left, y, back], [left, y, edge], [left, top, edge], [left, top, back]]);
      f.poly([[right, y, edge], [right, y, back], [right, top, back], [right, top, edge]]);
    }
    return f.build();
  });
  const glow = cached(`lobby-glow-${profile}`, () => {
    const f = new Faces();
    for (const { left, right, head } of openings) {
      const x = (left + right) / 2;
      const z = -0.78, y = head - 1.05;
      f.poly([[x - 0.08, 0.6, -0.975], [x + 0.08, 0.6, -0.975], [x + 0.095, 3.05, -0.975], [x - 0.095, 3.05, -0.975]],
        [[0.04, 0], [0.04, 0], [0.29, 0], [0.29, 0]]);
      f.poly([[x - 0.021, y, z], [x + 0.021, y, z], [x + 0.011, y + 0.23, z], [x - 0.011, y + 0.23, z]],
        [[0.79, 0], [0.79, 0], [0.66, 0], [0.66, 0]]);
    }
    return f.build();
  });
  p.piece('shopGlass', core, 0, 0, 0, w - 2 * WALL_T, 1, 1, 0, 1);
  facade(job, `lobby-${profile}`, { width: w, u: 0, v: front, nu: 0, nv: 1, depthScale: reach }, openings, job.trim);
  for (const [material, geometry] of [
    ['houseDoor', threshold], [profile === 'civic' ? 'shopSteel' : 'centralBronze', fittings], [CENTRAL_OFFICE_GLASS, glass], ['centralPlaster', room],
    ['centralWalnut', furniture], [CENTRAL_OFFICE_LIGHT, glow],
  ] as const) p.piece(material, geometry, 0, 0, front, w, 1, reach, 0, 1);
}

export function recessedVitrine(job: StorefrontJob, width: number, head: number, u: number, word: number): number {
  const { p } = job;
  const name = signWord(word);
  const market = name === 'BANCO' || name === 'MERCADO' && width >= 8;
  const bookshop = name === 'LIVROS' || name === 'FLORES' || name === 'FARMA';
  const wide = width >= 17;
  const original = wide ? WIDE : market ? MARKET : bookshop ? BOOKSHOP : BAKERY;
  const id = wide ? 'wide' : market ? 'market' : bookshop ? 'bookshop' : 'bakery';
  const frontage = job.streetFrontage ? Math.floor(p.roll(181 + Math.round(u)) * 3) : 0;
  const layout = frontage === 0 ? original : original.map(opening => {
    const { left, right, sill, head, door } = opening;
    return frontage === 1 ? { ...opening, left: -right, right: -left }
      : { ...opening, sill: door ? sill : sill + 0.22, head: door ? head + 0.05 : head - 0.19 };
  }).sort((a, b) => a.left - b.left);
  const depth = job.storefrontDepth ?? 0.28;
  const variant = `${id}-${word}-${depth}-${job.style.key === 'latin'}-${frontage}`;
  let parts = storefronts.get(variant);
  if (!parts) {
    const byMaterial = new Map<string, BufferGeometry[]>();
    const tile = new Placer({
      box: () => undefined,
      geo(key, geometry, x, y, z, sx, sy, sz, ry) {
        const group = byMaterial.get(key) ?? [];
        group.push(geometry.clone().scale(sx, sy, sz).rotateY(ry).translate(x, y, z));
        byMaterial.set(key, group);
      },
    }, { x: 0, z: 0, sx: 1, sz: 2 }, true, 1, 0);
    const canonical = { ...job, p: tile, wall: 'wall', trim: 'footing' };
    const front: Front = { width: 1, u: 0, v: 0, nu: 0, nv: 1, depthScale: depth };
    facade(canonical, `${id}-${frontage}`, front, layout, canonical.trim);
    for (const opening of layout) insert(canonical, front, opening, word);
    parts = new Map([...byMaterial].map(([material, group]) => [material, cached(`storefront-${variant}-${material}`, () => merged(group))]));
    storefronts.set(variant, parts);
  }
  const heightScale = (head - SIDEWALK_H) / (GROUND_H - SIDEWALK_H);
  for (const [material, geometry] of parts) {
    const key = material === 'wall' ? job.wall : material === 'footing' ? job.trim : material;
    p.piece(key, geometry, u, SIDEWALK_H * (1 - heightScale), p.d / 2 + 0.018, width, heightScale, 1, 0, 1);
  }
  const door = layout.find(opening => opening.door)!;
  return u + p.frontSign * width * (door.left + door.right) / 2;
}

export function streetShopPilot(job: Job, type: 'bakery' | 'bookshop'): void {
  const { p } = job;
  const bakery = type === 'bakery';
  const openings = bakery ? BAKERY : BOOKSHOP;
  const front: Front = { width: p.w, u: 0, v: p.d / 2, nu: 0, nv: 1 };
  const [display, door] = openings;
  facade(job, type, front, openings, job.trim);
  const word = signIndex(bakery ? 'PADARIA' : 'LIVROS');
  for (const opening of openings) insert(job, front, opening, word);
  if (bakery) {
    p.piece('seatRed', storefrontAwningGeo(), p.frontSign * p.w * (door.left + door.right) / 2, door.head + 0.26, front.v, p.w * (door.right - door.left) + 0.4, 0.69, 0.98, 0, 1);
  } else {
    const portal = cached('pilot-store-bookshop-portal', () => {
      const f = new Faces();
      const trim = (left: number, right: number, bottom: number, top: number): void =>
        f.poly([[left, bottom, 0], [right, bottom, 0], [right, top, 0], [left, top, 0]]);
      trim(door.left - 0.027, door.left, door.sill, door.head);
      trim(door.right, door.right + 0.027, door.sill, door.head);
      trim(door.left - 0.027, door.right + 0.027, door.head, door.head + 0.25);
      return f.build();
    });
    p.piece(job.trim, portal, 0, 0, front.v + 0.023, p.w, 1, 1, 0, 1);
  }
  p.piece('shopFrame', outlinedSign(bakery ? (job.reservationGeometry ? 'PAO DA LUZ' : 'PÃO DA LUZ') : 'LIVROS DO BAIRRO'), p.frontSign * p.w * (display.left + display.right) / 2,
    3.25, front.v + 0.014, bakery ? 4 : 2.8, 0.52, 1, 0, 1);
}

export function cornerStorefront(job: Job, side: number, cut: number, diag: { width: number; u: number; v: number }, word: number): void {
  const { p } = job;
  const depthScale = job.streetFrontage && !job.reservationGeometry ? 1.3 : 1;
  const front: Front = { width: p.w - cut, u: -side * cut / 2, v: p.d / 2, nu: 0, nv: 1, depthScale };
  const flank: Front = { width: p.d - cut, u: side * p.w / 2, v: -cut / 2, nu: side, nv: 0, depthScale };
  for (const face of [front, flank]) {
    facade(job, 'market-window', face, MARKET_WINDOW, 'laBandOlive');
    insert(job, face, MARKET_WINDOW[0], word);
  }
  const corner = { ...diag, nu: side, nv: 1, depthScale };
  facade(job, 'market-door', corner, MARKET_DOOR, 'laBandOlive');
  insert(job, corner, MARKET_DOOR[0], word);
  const { bottom, top, reach } = cornerRetailFascia(job);
  if (job.reservationGeometry) {
    const latin = job.style.key === 'latin';
    p.piece('shopCream', retailSign(job, word), front.u, latin ? (bottom + top) / 2 : 3.99,
      front.v + (latin ? reach + 0.014 : 0.014), Math.min(4.1, front.width * 0.64), latin ? 0.23 : 0.37, 1, 0, 1);
    return;
  }
  p.piece('shopCream', retailSign(job, word), front.u, (bottom + top) / 2,
    front.v + reach + 0.04, Math.min(5.8, front.width * 0.78), (top - bottom) * 0.68, 1, 0, 1);
}
