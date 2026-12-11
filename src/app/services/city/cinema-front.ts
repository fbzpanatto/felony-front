import * as THREE from 'three';
import { appearancePools, pickAppearance } from '../../models/appearance-rarity';
import { SIDEWALK_H } from '../../models/city-levels';
import { CINEMA_ATLAS, CINEMA_POSTERS } from '../graphics/cinema-posters';
import { block, cached, finPanel, framePanel, letterRow, merged, panePanel, pilasterPanel, Placer, signIndex, WALL_T, wallPanel } from './building-kit';
import { band, eachFace, shopInterior, type Job } from './facade-parts';
import { PARAPET_T } from './facade-roof';

const BILLBOARD_CLEARANCE = 2;
const filmPools = appearancePools(CINEMA_ATLAS.films);

function poster(cell: number): THREE.BufferGeometry {
  return cached(`cinema-poster-${cell}`, () => {
    const geo = new THREE.PlaneGeometry();
    const uv = geo.attributes['uv'];
    const entrance = cell < 0;
    const { width, height, columns, billboardWidth, billboardHeight, posterWidth, posterHeight } = CINEMA_ATLAS;
    const tileWidth = entrance ? posterWidth : billboardWidth;
    const tileHeight = entrance ? posterHeight : billboardHeight;
    const left = entrance ? (-cell - 1) * posterWidth : cell % columns * billboardWidth;
    const bottom = entrance ? 0 : height - (Math.floor(cell / columns) + 1) * billboardHeight;
    const inset = 2;
    for (let i = 0; i < uv.count; i++) {
      const u = left + inset + uv.getX(i) * (tileWidth - inset * 2);
      const v = bottom + inset + uv.getY(i) * (tileHeight - inset * 2);
      uv.setXY(i, u / width, v / height);
    }
    return geo;
  });
}

function canopyCloth(): THREE.BufferGeometry {
  return cached('cinema-canopy-cloth', () => {
    const geo = new THREE.BoxGeometry(1, 1, 0.04, 1, 6);
    const pos = geo.attributes['position'];
    for (let i = 0; i < pos.count; i++) {
      const t = 0.5 - pos.getY(i);
      const curve = 0.28 * (1 - t) + 0.26 * Math.sin(Math.PI * t);
      pos.setXYZ(i, pos.getX(i), curve + pos.getZ(i), t);
    }
    geo.computeVertexNormals();
    return geo;
  });
}

function entranceTower(p: Placer, roof: number): void {
  const width = Math.min(2.25, p.w * 0.13);
  const u = -p.frontSign * p.w * 0.4;
  const v = p.d / 2 - 0.73;
  const base = roof - 0.18;
  const top = base + 3.46;
  p.box('shopWallTeal', u, top / 2, v, width, top, 1.68);
  p.box('shopWallTeal', u, base + 3.75, v, width * 0.72, 0.58, 1.15);
  p.box('shopCream', u, base + 4.11, v, width * 0.77, 0.16, 1.25);
  p.box('cinemaBronze', u, base + 3.99, v, width * 0.73, 0.08, 1.17);
  for (const i of [-1, 0, 1]) {
    const crest = i === 0 ? base + 3.77 : base + 3.15;
    p.box('cinemaBronze', u + i * width * 0.27, (crest + 2.84) / 2, v + 0.86, 0.095, crest - 2.84, 0.14);
  }
}

function cinemaGlazing(): THREE.BufferGeometry {
  return cached('cinema-bronze-glazing', () => merged([
    ...[-0.494, -0.33, -0.165, 0.165, 0.33, 0.494].map(x => block(x, 0.5, 0, 0.012, 1, 0.11)),
    block(0, 0.393, 0.013, 0.009, 0.785, 0.13),
    ...[0.026, 0.785, 0.975].map(y => block(0, y, 0.004, 0.99, 0.05, 0.13)),
    ...[-0.023, 0.023].map(x => block(x, 0.42, 0.087, 0.009, 0.23, 0.045)),
  ]));
}

function cinemaSconces(): readonly [THREE.BufferGeometry, THREE.BufferGeometry] {
  const anchors = [-0.25, 0, 0.25];
  const housings = cached('cinema-sconce-housings', () => merged(anchors.flatMap(x => [
    block(x, 0, 0.085, 0.023, 0.74, 0.17),
    block(x, 0.29, 0.11, 0.031, 0.14, 0.18),
    block(x, -0.29, 0.11, 0.031, 0.14, 0.18),
  ])));
  const lenses = cached('cinema-sconce-lenses', () => merged(anchors.map(x =>
    block(x, 0, 0.169, 0.011, 0.45, 0.026))));
  return [housings, lenses];
}

export function cinemaSideWalls(job: Job): void {
  const { p, h, wall } = job;
  const recess = 0.48;
  const depthScale = recess / WALL_T;
  const span = p.d - 1.6;
  const cols = 4;
  p.box(wall, 0, h / 2, -0.24, p.w - 2 * recess, h, p.d - 0.48);
  for (const side of [-1, 1]) {
    const edge = side * p.w / 2;
    const shell = edge - side * recess / 2;
    if (!(side < 0 ? job.freeLeft : job.freeRight) || span < 4) {
      p.box(wall, shell, h / 2, -0.24, recess, h, p.d - 0.48);
      continue;
    }
    p.box(wall, shell, h / 2, -p.d / 2 + 0.4, recess, h, 0.8);
    p.box(wall, shell, h / 2, p.d / 2 - 0.64, recess, h, 0.32);
    p.piece(wall, wallPanel('std', cols, 1), edge, 0, 0, span, h, depthScale, side, 0);
    p.piece('cinemaBronze', framePanel('std', cols, 1), edge, 0, 0, span, h, depthScale, side, 0);
    const glass = panePanel('std', cols, 1, 0, 1);
    if (glass) p.piece('shopGlass', glass, edge, 0, 0, span, h, depthScale, side, 0);
    const lit = panePanel('std', cols, 1, Math.floor(p.roll(553 + side) * 8), 0.57);
    if (lit) p.piece('windowGlow', lit, edge + side * 0.012, 0, 0, span, h, depthScale, side, 0);
  }
}

export function cinemaFacade(job: Job, openingW: number, openingH: number): void {
  const { p, h } = job;
  const glazingH = openingH - SIDEWALK_H;
  const front = p.d / 2;
  p.box('windowGlow', 0, SIDEWALK_H + glazingH / 2, front - 0.32, openingW, glazingH, 0.01);
  shopInterior(job, null, 0, SIDEWALK_H, front - 0.25, openingW, glazingH, 6);
  p.piece('cinemaBronze', cinemaGlazing(), 0, SIDEWALK_H, front - 0.1, openingW, glazingH, 1, 0, 1);
  const wing = (p.w - openingW) / 2;
  for (const side of [-1, 1]) {
    const u = side * (openingW + wing) / 2;
    p.box('shopWallTeal', u, 1.57, front + 0.018, wing - 0.13, 2.74, 0.052);
    p.box('cinemaBronze', u, 0.63, front + 0.047, wing - 0.15, 0.048, 0.038);
    p.box('shopCream', side * (openingW / 2 + 0.035), 1.62, front + 0.08, 0.19, 2.9, 0.25);
  }

  const tile = cached('cinema-side-plinth', () => new THREE.BoxGeometry());
  const [sconces, lenses] = cinemaSconces();
  eachFace(job, (span, u, v, nu, nv) => {
    if (nv > 0 || (nu < 0 && !job.freeLeft) || (nu > 0 && !job.freeRight)) return;
    p.piece('shopWallTeal', tile, u, 0.51, v, span - 0.12, 0.64, 0.12, nu, nv);
    p.piece('cinemaBronze', tile, u, 0.851, v, span - 0.14, 0.046, 0.18, nu, nv);
    const pilasters = nu ? finPanel(4, 0.11)! : pilasterPanel(4, 0.11);
    const panelSpan = nu ? span - 1.6 : span - 0.12;
    p.piece('shopCream', pilasters, u, 0.18, v, panelSpan, h - 0.52, 0.9, nu, nv);
    const lampY = h * 0.61;
    const lampU = u + nu * 0.18;
    p.piece('cinemaBronze', sconces, lampU, lampY, v, panelSpan, 1, 1, nu, nv);
    p.piece('shopNeonAmber', lenses, lampU, lampY, v, panelSpan, 1, 1, nu, nv);
  });
  band(job, 'shopWallTeal', h - 0.36, 0.3, 0.083);
  band(job, 'cinemaBronze', h - 0.2, 0.06, 0.12);
  band(job, 'shopCream', h - 0.1, 0.145, 0.17);
}

export function cinemaFront(p: Placer, roof: number): void {
  const front = p.d / 2;
  const canopyWidth = p.w * 0.78;
  const depth = 1.4;
  p.piece('shopAwningTeal', canopyCloth(), 0, 3.28, front, canopyWidth, 1, depth, 0, 1);
  p.box('shopPlateDark', 0, 3.16, front + depth - 0.085, canopyWidth + 0.06, 0.24, 0.2);
  p.box('shopNeonAmber', 0, 3.18, front + depth + 0.026, canopyWidth * 0.96, 0.035, 0.024);
  const bulbs = cached('cinema-marquee-bulbs', () => merged(Array.from({ length: 18 }, (_, i) =>
    new THREE.CircleGeometry(0.032, 4).scale(0.13, 1, 1).translate((i - 8.5) / 19, 0, 0))));
  p.piece('shopNeonAmber', bulbs, 0, 3.09, front + depth + 0.025, canopyWidth, 1, 1, 0, 1);

  const low = roof < 4.4;
  const titleY = low ? 3.14 : 4.13;
  const titleFront = low ? front + depth : front + 0.11;
  const titleWidth = Math.min(7.7, canopyWidth * 0.74);
  if (!low) {
    p.box('cinemaBronze', 0, titleY, titleFront, titleWidth + 0.15, 0.9, 0.15);
    p.box('shopPlateDark', 0, titleY, titleFront + 0.04, titleWidth, 0.79, 0.1);
  }
  p.piece('shopNeonAmber', letterRow(signIndex('CINEMA'), false), 0, titleY, titleFront + 0.105, titleWidth * 0.88, low ? 0.18 : 0.56, 1, 0, 1);

  const posterWidth = Math.min(1.08, p.w * 0.064);
  for (const [index, offset] of [0.365, 0.451, -0.4].entries()) {
    const u = offset * p.w * p.frontSign;
    const mount = front + (offset < 0 ? 0.11 : 0.045);
    p.box('cinemaBronze', u, 1.83, mount + 0.045, posterWidth + 0.13, 1.61, 0.09);
    p.box('shopNeonAmber', u, 2.645, mount + 0.1, posterWidth + 0.11, 0.027, 0.05);
    p.piece(CINEMA_POSTERS, poster(-index - 1), u, 1.83, mount + 0.104, posterWidth, 1.48, 1, 0, 1);
  }

  entranceTower(p, roof);
}

function billboardSupport(width: number): THREE.BufferGeometry {
  const span = Math.max(0.22, Math.round(width * 5.6) / 10);
  return cached(`cinema-billboard-support-${span}`, () => {
    const height = BILLBOARD_CLEARANCE + 0.16;
    const rise = BILLBOARD_CLEARANCE - 0.32;
    const parts = [block(0, BILLBOARD_CLEARANCE - 0.05, 0, span + 0.22, 0.12, 0.16)];
    for (const side of [-1, 1]) {
      const x = side * span / 2;
      parts.push(block(x, 0.045, 0, 0.42, 0.09, 0.38));
      parts.push(block(x, height / 2, 0, 0.18, height, 0.2));
      parts.push(new THREE.BoxGeometry(0.085, Math.hypot(span, rise), 0.055)
        .rotateZ(side * Math.atan2(span, rise))
        .translate(0, 0.16 + rise / 2, side * 0.04 - 0.025));
    }
    return merged(parts);
  });
}

function billboardFloodlight(tilt: number): readonly [THREE.BufferGeometry, THREE.BufferGeometry] {
  const angle = THREE.MathUtils.degToRad(tilt);
  const body = cached(`cinema-floodlight-${tilt}`, () => merged([
    block(0, 0.035, 0, 0.43, 0.07, 0.32),
    block(0, 0.115, 0, 0.26, 0.16, 0.12),
    block(0, 0, 0, 0.4, 0.24, 0.2).rotateX(angle).translate(0, 0.25, 0),
  ]));
  const lens = cached(`cinema-floodlight-lens-${tilt}`, () => new THREE.PlaneGeometry(0.32, 0.17)
    .rotateY(Math.PI).translate(0, 0, -0.112).rotateX(angle).translate(0, 0.25, 0));
  return [body, lens];
}

export function cinemaBillboard(p: Placer, deckY: number): void {
  const halfWidth = p.w / 2 - PARAPET_T - 0.65;
  const frontClearance = Math.min(2.75, p.d * 0.19);
  const rearClearance = PARAPET_T + 0.45;
  const halfDepth = Math.min((p.d - frontClearance - rearClearance) / 2, halfWidth * 0.78);
  if (halfWidth <= 0.24 || halfDepth <= 0.24) return;
  const width = Math.hypot(halfWidth, halfDepth);
  const height = width * CINEMA_ATLAS.billboardHeight / CINEMA_ATLAS.billboardWidth;
  const center = (rearClearance - frontClearance) / 2;
  const panel = cached('cinema-billboard-panel', () => new THREE.BoxGeometry());
  const support = billboardSupport(width);
  const reach = Math.min(1.35, p.d * 0.16);
  const tilt = Math.round(THREE.MathUtils.radToDeg(Math.atan2(BILLBOARD_CLEARANCE + height * 0.42 - 0.25, reach)));
  const [floodlight, lens] = billboardFloodlight(tilt);
  const y = deckY + BILLBOARD_CLEARANCE + (height + 0.24) / 2;
  const film = pickAppearance(filmPools, p.roll(552));
  const artwork = poster(film);
  for (const side of [-1, 1]) for (const end of [-1, 1]) {
    const u = side * halfWidth / 2;
    const v = center + end * halfDepth / 2;
    const nu = side * halfDepth / width;
    const nv = end * halfWidth / width;
    p.piece('shopSteel', support, u - nu * 0.09, deckY, v - nv * 0.09, 1, 1, 1, nu, nv);
    p.piece('shopPlateDark', panel, u, y, v, width, height + 0.24, 0.1, nu, nv);
    p.piece(CINEMA_POSTERS, artwork, u + nu * 0.062, y, v + nv * 0.062, width - 0.24, height, 1, nu, nv);
    const lightU = u + nu * reach;
    const lightV = v + nv * reach;
    p.piece('shopFrame', floodlight, lightU, deckY, lightV, 1, 1, 1, nu, nv);
    p.piece('lampLens', lens, lightU, deckY, lightV, 1, 1, 1, nu, nv);
  }
}
