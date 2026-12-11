import * as THREE from 'three';
import { Faces, Vec, WALL_T, awningGeo, block, cached, doorSurround, merged, mullionGeo, signIndex } from './building-kit';
import { SIDEWALK_H } from '../../models/city-levels';
import { streetDoor } from './styles/street-front';
import { GROUND_H, Job, PARAPET_H, PARAPET_T, acBank, face, roofLife, shopInterior } from './facade-parts';
import { FOOD_WORDS } from './commercial-buildings';
import { cornerRetailFascia, cornerStorefront } from './storefront';
import { MARKET_BASE, MARKET_FASCIA_Y, MARKET_STONE, referenceMarketFront } from './market-reference';

/**
 * Pilot `marketBuilding`: the whole mass follows one footprint with its street corner cut at 45°,
 * so the shopfront, the upper walls, the string course, the roof deck and the parapet all turn the
 * corner together.
 */

/** Footprint in the canonical frame (cut corner at +x, +z): bounds and the chamfer line x + z = k. */
interface Outline { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number; readonly k: number; readonly arc?: number; }

const ARC_N = 3;
export const STANDARD_MARKET_ARC = 4;

const COPING_REACH = 0.16;
const BAND_REACH = 0.12;
const BAND_TUCK = 0.02;

function outline(w: number, d: number, cut: number, arc?: number): Outline {
  return { x0: -w / 2, x1: w / 2, z0: -d / 2, z1: d / 2, k: (w + d) / 2 - cut, arc };
}

/** Moves each side out by its own reach (negative goes in); the chamfer moves with the two street sides, the arc keeps its centre. */
function grow(o: Outline, back: number, far: number, street: number): Outline {
  return { x0: o.x0 - far, x1: o.x1 + street, z0: o.z0 - back, z1: o.z1 + street, k: o.k + street * Math.SQRT2, arc: o.arc === undefined ? undefined : o.arc + street };
}

const q = (n: number): number => Math.round(n * 1000) / 1000;
const key = (o: Outline): string => [o.x0, o.x1, o.z0, o.z1, o.k, o.arc ?? 0].map(q).join(',');

function arcPoints(o: Outline, r: number): [number, number][] {
  const cx = o.x1 - r, cz = o.z1 - r;
  return Array.from({ length: ARC_N + 1 }, (_, i) => [cx + r * Math.cos(i / ARC_N * Math.PI / 2), cz + r * Math.sin(i / ARC_N * Math.PI / 2)]);
}

function corners(o: Outline, s: number): [number, number][] {
  const ring: [number, number][] = o.arc === undefined
    ? [[o.x0, o.z0], [o.x1, o.z0], [o.x1, o.k - o.x1], [o.k - o.z1, o.z1], [o.x0, o.z1]]
    : [[o.x0, o.z0], [o.x1, o.z0], ...arcPoints(o, o.arc), [o.x0, o.z1]];
  return ring.map(([x, z]) => [s * x, z]);
}

/** The two outer chords of the arc as one flat-shaded wall; the middle chord keeps its own windows and door. */
function chordWallsGeo(o: Outline, s: number, y0: number, y1: number): THREE.BufferGeometry {
  return cached(`arc-chords-${key(o)}-${s}-${q(y0)}-${q(y1)}`, () => {
    const f = new Faces(), r = o.arc!, pts = arcPoints(o, r).map(([x, z]): [number, number] => [s * x, z]);
    const hub = [s * (o.x1 - r), o.z1 - r];
    for (const i of [0, ARC_N - 1]) {
      const a = pts[i], b = pts[i + 1];
      poly(f, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [(a[0] + b[0]) / 2 - hub[0], 0, (a[1] + b[1]) / 2 - hub[1]]);
    }
    return f.build();
  });
}

/** Middle chord of the arc: width and centre in u (already mirrored by `side`) and v. */
function arcChord(w: number, d: number, r: number, side: number): { width: number; u: number; v: number } {
  const reach = r * Math.cos(Math.PI / (4 * ARC_N)) * Math.SQRT1_2;
  return { width: 2 * r * Math.sin(Math.PI / (4 * ARC_N)), u: side * (w / 2 - r + reach), v: d / 2 - r + reach };
}

/** Adds a face whose winding points along `out`, whatever order the points came in. */
function poly(f: Faces, pts: Vec[], out: readonly [number, number, number]): void {
  let nx = 0, ny = 0, nz = 0;
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    nx += (a[1] - b[1]) * (a[2] + b[2]);
    ny += (a[2] - b[2]) * (a[0] + b[0]);
    nz += (a[0] - b[0]) * (a[1] + b[1]);
  });
  f.poly(nx * out[0] + ny * out[1] + nz * out[2] < 0 ? [...pts].reverse() : pts);
}

function sides(f: Faces, ring: [number, number][], y0: number, y1: number, inward: boolean): void {
  const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const mx = (a[0] + b[0]) / 2 - cx, mz = (a[1] + b[1]) / 2 - cz, sign = inward ? -1 : 1;
    poly(f, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [sign * mx, 0, sign * mz]);
  });
}

/** Solid chamfered block between y0 and y1, in metres (local x already mirrored by `s`). */
function prismGeo(o: Outline, s: number, y0: number, y1: number): THREE.BufferGeometry {
  return cached(`chamfer-prism-${key(o)}-${s}-${q(y0)}-${q(y1)}`, () => {
    const f = new Faces(), ring = corners(o, s);
    poly(f, ring.map(([x, z]) => [x, y1, z]), [0, 1, 0]);
    poly(f, ring.map(([x, z]) => [x, y0, z]), [0, -1, 0]);
    sides(f, ring, y0, y1, false);
    return f.build();
  });
}

/** Chamfered ring wall between an outer and an inner outline: outer, inner and top faces. */
function ringGeo(outer: Outline, inner: Outline, s: number, y0: number, y1: number): THREE.BufferGeometry {
  return cached(`chamfer-ring-${key(outer)}-${key(inner)}-${s}-${q(y0)}-${q(y1)}`, () => {
    const f = new Faces(), a = corners(outer, s), b = corners(inner, s);
    sides(f, a, y0, y1, false);
    sides(f, b, y0, y1, true);
    a.forEach((p, i) => {
      const n = (i + 1) % a.length;
      poly(f, [[p[0], y1, p[1]], [a[n][0], y1, a[n][1]], [b[n][0], y1, b[n][1]], [b[i][0], y1, b[i][1]]], [0, 1, 0]);
    });
    return f.build();
  });
}

export function marketCorner(job: Job, side: number, arc?: number): void {
  const { p, h } = job;
  const upper = { ...job, floors: 2 };
  const glassH = 2.95, cut = arc ?? Math.min(2.25, p.w * 0.22, p.d * 0.22);
  // Local x of a front-facing piece runs along frontSign * u, so the canonical corner lands on the street corner.
  const s = side * p.frontSign;
  const put = (k: string, g: THREE.BufferGeometry): void => p.piece(k, g, 0, 0, 0, 1, 1, 1, 0, 1);
  const body = outline(p.w, p.d, cut, arc);
  const diag = arc === undefined ? { width: cut * Math.SQRT2, u: side * (p.w - cut) / 2, v: (p.d - cut) / 2 } : arcChord(p.w, p.d, arc, side);
  const farOpen = side > 0 ? job.left : job.right;
  const farFree = side > 0 ? job.freeLeft : job.freeRight;
  const reference = job.storefrontPilot === 'market' && arc === undefined;

  put('shopGlass', prismGeo(grow(body, -WALL_T, -WALL_T, -WALL_T), s, GROUND_H, h));
  const rows = upper.floors - 1, height = h - GROUND_H;
  const windowKind = reference ? 'tall' : 'wide';
  const bay = reference ? 4.5 : 3.5;
  const streetUpper = reference ? { ...upper, frame: 'shopWood' } : upper;
  face(streetUpper, windowKind, bay, p.w - cut, -side * cut / 2, p.d / 2, 0, 1, GROUND_H, height, rows, true);
  face(streetUpper, windowKind, bay, p.d - cut, side * p.w / 2, -cut / 2, side, 0, GROUND_H, height, rows, true);
  if (reference) {
    const wall = cached('market-reference-upper-corner', () => {
      const f = new Faces();
      f.poly([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]]);
      return f.build();
    });
    p.piece(job.wall, wall, diag.u, GROUND_H, diag.v, diag.width, height, 1, side, 1);
  } else face(upper, 'wide', 3.5, diag.width, diag.u, diag.v, side, 1, GROUND_H, height, rows, true);
  if (arc !== undefined) put(job.wall, chordWallsGeo(body, s, 0, h));
  face(upper, 'wide', 3.5, p.w, 0, -p.d / 2, 0, -1, GROUND_H, height, rows, job.back);
  face(upper, 'wide', 3.5, p.d, -side * p.w / 2, 0, -side, 0, GROUND_H, height, rows, farOpen);

  face(job, 'std', 3.5, p.w, 0, -p.d / 2, 0, -1, 0, GROUND_H, 1, job.back);
  face(job, 'std', 3.5, p.d, -side * p.w / 2, 0, -side, 0, 0, GROUND_H, 1, farOpen);
  const word = signIndex(p.pick(FOOD_WORDS, 562));
  const shopFace = (span: number, u: number, v: number, nu: number, nv: number): void => {
    const width = span - 0.52, bays = Math.max(2, Math.round(width / 1.8));
    p.box('windowGlow', u - 0.165 * nu, glassH / 2, v - 0.165 * nv, nu ? 0.01 : width, glassH, nu ? width : 0.01);
    shopInterior(job, word, u - 0.11 * nu, 0, v - 0.11 * nv, width, glassH, bays, nu, nv);
    p.piece('shopFrame', mullionGeo(bays), u - 0.04 * nu, 0, v - 0.04 * nv, width, glassH, 1, nu, nv);
    p.box(job.wall, u, (GROUND_H + glassH) / 2, v, nu ? 0.24 : span - 0.24, GROUND_H - glassH, nu ? span - 0.24 : 0.24);
    p.box(job.trim, u, 0.26, v, nu ? 0.2 : width, 0.52, nu ? width : 0.2);
  };
  const front = p.d / 2 - 0.12, edge = side * (p.w / 2 - 0.12);
  if (reference) {
    referenceMarketFront(job, side, cut, diag);
    put(MARKET_BASE, prismGeo(grow(body, -0.02, -0.02, 0.18), s, MARKET_FASCIA_Y, 3.64));
  } else if (job.storefrontPilot !== 'legacy') {
    const market = job.storefrontPilot === 'market' || !job.reservationGeometry && p.roll(563) < 0.25;
    cornerStorefront(job, side, cut, diag, market ? signIndex('MERCADO') : word);
    const { bottom, top, reach } = cornerRetailFascia(job);
    put('laBandOlive', prismGeo(grow(body, -0.07, -0.07, reach), s, bottom, top));
  } else {
    shopFace(p.w - cut, -side * cut / 2, front, 0, 1);
    shopFace(p.d - cut, edge, -cut / 2, side, 0);
    for (const odd of [false, true]) {
      p.piece('shopAwningRed', awningGeo(odd), -side * cut / 2, glassH + 0.22, front, p.w - cut - 0.52, 1.1, 1.35, 0, 1);
      p.piece('shopAwningRed', awningGeo(odd), edge, glassH + 0.22, -cut / 2, p.d - cut - 0.52, 1.1, 1.35, side, 0);
    }
    for (const [u, v] of [[edge - side * cut, front], [edge, front - cut], [-edge, front]]) {
      p.box(job.trim, u, GROUND_H / 2, v, 0.32, GROUND_H, 0.32);
    }
    const surround = doorSurround(diag.width, GROUND_H - SIDEWALK_H);
    if (!surround.boundingBox) surround.computeBoundingBox();
    const bounds = surround.boundingBox!;
    const widthScale = diag.width / (bounds.max.x - bounds.min.x);
    p.piece(job.wall, surround, diag.u, SIDEWALK_H, diag.v, widthScale, 1, 1, side, 1);
    streetDoor(job, diag.u - side * 0.12, diag.v - 0.12, job.trim, SIDEWALK_H, side);
  }

  const tuck = (open: boolean, reach: number): number => (open ? reach : -BAND_TUCK);
  put(reference ? MARKET_STONE : job.trim, prismGeo(grow(body, tuck(job.back, BAND_REACH), tuck(farFree, BAND_REACH), reference ? 0.23 : BAND_REACH), s,
    reference ? 3.64 : GROUND_H - 0.1, GROUND_H + 0.1));

  const decks = job.style.roofDecks;
  put(p.pick(decks, 80), prismGeo(grow(body, -PARAPET_T / 2, -PARAPET_T / 2, -PARAPET_T / 2), s, h, h + 0.1));
  const inner = grow(body, -PARAPET_T, -PARAPET_T, -PARAPET_T);
  put(job.wall, ringGeo(body, inner, s, h, h + PARAPET_H - 0.1));
  const coping = grow(body, tuck(job.back, COPING_REACH), tuck(farFree, COPING_REACH), COPING_REACH);
  put(reference ? MARKET_STONE : job.trim, ringGeo(coping, grow(inner, 0.04, 0.04, 0.04), s, h + PARAPET_H - 0.1, h + PARAPET_H));
  // The cut corner is not roof: keep rooftop clutter and the AC bank out of its square.
  p.roof.reserve(side * (p.w - cut) / 2, (p.d - cut) / 2, cut + 1, cut + 1, h, 99);
  if (job.streetFrontage && !job.reservationGeometry && !reference && arc !== STANDARD_MARKET_ARC) return;
  p.roof.decks.push(h + 0.1);
  if (reference) {
    const tank = cached('market-reference-roof-tank', () => merged([
      new THREE.CylinderGeometry(0.76, 0.8, 0.87, 8).translate(0, 0.86, 0),
      block(0, 0.215, 0, 0.66, 0.43, 0.66),
    ]));
    const spot = p.roof.place(-side * p.w * 0.19, -p.d * 0.21, 1.6, 1.6, h + 0.1, 1.3);
    if (spot) p.piece('tankWood', tank, spot[0], h + 0.1, spot[1], 1, 1, 1, 0, 1);
  } else {
    if (side > 0) roofLife(job);
    acBank(job, h + 0.1);
  }
}
