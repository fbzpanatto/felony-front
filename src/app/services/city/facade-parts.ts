import * as THREE from 'three';
import { FLOOR_H, Faces, Placer, WALL_T, WindowKind, AWNING_DROP, storefrontAwningGeo, deckPanel, gableEnds, gableRoof, mullionGeo, interiorGeo, SignWord, letterRow, signIndex, signWord, shedPrism, shedRoof, shutterGeo, cached, merged } from './building-kit';
import { recessedEntrance, recessedLobby, recessedVitrine, retailInterior } from './storefront';
import { rooftopTank } from './rooftop-tank';
import { SIDEWALK_H, SIDEWALK_PAINT_Y } from '../../models/city-levels';
import { Job, GROUND_H, officeJob, BAY_M, bayCols, face, upperFaces, groundFaces, civicCornerPiers, corners, recessedCore } from './facade-core';
import { roofCap, flatRoof, acUnit, roofKit, plantRoom } from './facade-roof';
import { muralWall } from './mural-wall';
import { approvedRetailSign, outlinedSign, retailSign } from './market-vila-sign';

export * from './facade-core';
export * from './facade-roof';

const AWNING_CLEAR = 2.3;
const BAND_TUCK = 0.02;

const ROOF_OVERHANG = 0.45;
const HOSPITAL_SHARE = 0.2;


const SHOP_WORDS: readonly SignWord[] = ['CAFE', 'MERCADO', 'PADARIA', 'FARMA', 'LANCHES', 'PIZZA', 'LIVROS', 'FLORES', 'BAR', 'OFICINA'];
const LOBBY_WORDS: readonly SignWord[] = ['BANCO', 'HOTEL', 'PORTO'];
/** One roll per shop: the sign word and what the window shows come from it, so they agree. */
export function shopWord(p: Placer, salt: number): number {
  return signIndex(p.pick(SHOP_WORDS, salt));
}

/** Sign over a building entrance (a lobby, no goods). */
export function lobbyWord(p: Placer, salt: number): number {
  return signIndex(p.pick(LOBBY_WORDS, salt));
}

/** Furniture and items behind a shop window; `word` null is a building lobby (desk and a plant). */
export function shopInterior(job: Job, word: number | null, u: number, y: number, v: number, w: number, h: number, bays: number, nu: number = 0, nv: number = 1): void {
  const { p } = job;
  const [kind, items] = retailInterior(word);
  const [frame, goods] = interiorGeo(kind, bays, Math.floor(p.roll(95 + Math.round(u * 3)) * 3));
  p.piece('shopWood', frame, u, y, v, w, h, 0.06, nu, nv);
  p.piece(items, goods, u, y, v, w, h, 0.06, nu, nv);
}

export function fascia(job: Job, open: number, y: number, text: string, plate: string, word: number = shopWord(job.p, 9), height: number = 0.84): void {
  const { p } = job;
  const width = open * (0.72 + 0.26 * p.roll(8));
  const front = p.d / 2;
  const name = signWord(word);
  const approved = approvedRetailSign(job, name);
  if (approved) {
    const [, backing, lettering] = approved;
    p.box(backing, 0, y, front + 0.055, width, height, 0.11);
    p.piece(lettering, retailSign(job, word), 0, y, front + 0.15, Math.min(6.2, width * 0.88), height * 0.7, 1, 0, 1);
    return;
  }
  if (name !== 'LANCHES' && name !== 'FARMA') {
    const neon = name === 'CAFE' || name === 'PIZZA' ? 'shopNeonAmber' : name === 'BAR' ? 'shopNeonCyan' : null;
    p.box(neon ? 'shopPlateDark' : plate, 0, y, front + 0.07, width, height, 0.14);
    const label = SHOP_WORDS.includes(name) ? retailSign(job, word) : job.style.sign(word, false);
    p.piece(neon ?? text, label, 0, y, front + 0.15, Math.min(6.2, width * 0.88), height * 0.76, 1, 0, 1);
    return;
  }

  const pharmacy = name === 'FARMA';
  const lit = pharmacy ? 'pharmacyGreen' : 'dinerCoral';
  const labelWord = job.floors > 3 || pharmacy ? word : signIndex('LANCHONETE');
  const label = job.style.key === 'latin' && job.storefrontPilot !== 'legacy'
    ? retailSign(job, labelWord, !pharmacy)
    : job.floors > 3 ? job.style.sign(word, false) : letterRow(labelWord, false);
  const offset = pharmacy ? -width * 0.1 : 0;
  const labelWidth = Math.min(width * (pharmacy ? 0.64 : 0.88), pharmacy ? 2.65 : 5.8);
  p.box('shopPlateDark', 0, y, front + 0.07, width, height, 0.14);
  const signScale = height / 0.84;
  p.piece(lit, label, offset, y, front + 0.166, labelWidth, 0.51 * signScale, 1, 0, 1);
  const halo = cached('shop-neon-halo', () => new THREE.PlaneGeometry());
  const icon = width * 0.34;
  if (pharmacy) {
    const cross = cached('pharmacy-cross', () => merged([
      new THREE.PlaneGeometry(0.14, 0.52),
      new THREE.PlaneGeometry(0.19, 0.14).translate(-0.165, 0, 0),
      new THREE.PlaneGeometry(0.19, 0.14).translate(0.165, 0, 0),
    ]));
    p.piece(lit, cross, icon, y, front + 0.166, signScale, signScale, 1, 0, 1);
  }
  p.piece(pharmacy ? 'pharmacyHalo' : 'dinerHalo', halo, pharmacy ? icon : 0, y, front + 0.188, pharmacy ? 1.7 : labelWidth * 1.18, (pharmacy ? 1.28 : 1.1) * signScale, 1, 0, 1);
}

export function vitrine(job: Job, open: number, openH: number, u: number, word: number): number {
  if (job.storefrontPilot !== 'legacy') return recessedVitrine(job, open, openH, u, word);
  const { p, wall } = job;
  const inset = p.d / 2 - 0.32;
  const y = SIDEWALK_H + (openH - SIDEWALK_H) / 2;
  const bays = Math.max(2, Math.round(open / 1.5));
  // The core glass box ends WALL_T behind the facade: the interior must sit in front of it.
  p.box('windowGlow', u, y, inset + 0.04, open, openH - SIDEWALK_H, 0.01);
  shopInterior(job, word, u, SIDEWALK_H, inset + 0.09, open, openH - SIDEWALK_H, bays);
  p.box(wall, u, SIDEWALK_H / 2, inset, open, SIDEWALK_H, 0.2);
  p.piece('shopFrame', mullionGeo(bays), u, 0, inset + 0.2, open, openH, 1, 0, 1);
  return u;
}

export function awning(job: Job, open: number, openH: number, door: number = 0): void {
  const { p } = job;
  const legacy = job.storefrontPilot === 'legacy';
  const depth = legacy ? 1.35 : 0.98;
  const y = openH + 0.05;
  const rise = Math.max(0.2, Math.min(depth, (y - AWNING_CLEAR) / AWNING_DROP));
  const cloth = legacy ? p.pick(['shopAwningRed', 'shopAwningTeal', 'shopAwningTan'], 6) : p.pick(['seatRed', 'seatGreen', 'seatYellow'], 6);
  const width = legacy ? Math.min(open + 0.3, 9) : Math.min(open, Math.max(1.35, open * 0.21 + 0.28));
  p.piece(cloth, storefrontAwningGeo(), door, y, p.d / 2, width, rise, depth, 0, 1);
}

export function shopfront(job: Job, canopy: 'auto' | 'always' | 'none' = 'auto', word: number = shopWord(job.p, 9)): void {
  const { p, wall, trim } = job;
  const { d, w } = p;
  const front = d / 2;
  const pier = 0.55;
  const open = w - 2 * pier;
  const openH = GROUND_H - 1.05;
  const name = signWord(word);
  const legacy = job.storefrontPilot === 'legacy';
  const food = name === 'PADARIA' || name === 'CAFE' || name === 'LANCHES' || name === 'BAR' || name === 'PIZZA';
  const covered = canopy === 'always' ? legacy || name !== 'OFICINA' : canopy === 'auto' && (legacy || food) && p.roll(94) < 0.66;
  if (legacy || name === 'OFICINA') {
    p.box(wall, -w / 2 + pier / 2, GROUND_H / 2, front - WALL_T / 2, pier, GROUND_H, WALL_T);
    p.box(wall, w / 2 - pier / 2, GROUND_H / 2, front - WALL_T / 2, pier, GROUND_H, WALL_T);
    p.box(wall, 0, (openH + GROUND_H) / 2, front - WALL_T / 2, open, GROUND_H - openH, WALL_T);
  }
  p.box(trim, 0, GROUND_H + 0.05, front + 0.05, w + 0.08, 0.14, 0.14);
  if (name === 'OFICINA') {
    const bays = open > 7 ? 2 : 1;
    const bay = open / bays;
    for (let i = 0; i < bays; i++) p.piece('shopShutter', shutterGeo(), -open / 2 + (i + 0.5) * bay, 0, front - WALL_T + 0.08, bay - 0.1, openH, 1, 0, 1);
  } else {
    const door = vitrine(job, legacy ? open : w, legacy ? openH : GROUND_H, 0, word);
    if (covered) awning(job, open, legacy ? (canopy === 'always' ? 2.7 : openH) : 2.87, door);
  }
  if (canopy === 'always' && legacy && name === 'OFICINA') awning(job, open, 2.7);
  const [plate, text] = p.pick(job.style.plates, 7);
  const signBase = legacy ? Math.max(openH + 0.16, canopy === 'always' ? 2.86 : 0) : 3.04;
  fascia(job, open, (GROUND_H + signBase - 0.12) / 2, text, plate, word, GROUND_H - signBase - 0.12);
}

export function wallUnits(job: Job): void {
  const { p, floors } = job;
  if (floors < 2) return;
  const count = Math.min(2, floors - 1);
  for (let i = 0; i < count; i++) {
    if (p.roll(50 + i) < 0.35) continue;
    const u = (p.roll(60 + i) - 0.5) * (p.w - 1.6);
    const y = GROUND_H + i * FLOOR_H + 0.5;
    p.box('shopUnit', u, y, p.d / 2 + 0.17, 0.85, 0.55, 0.34);
    p.box('shopFrame', u, y, p.d / 2 + 0.345, 0.52, 0.38, 0.02);
  }
}

function reserveFormerBladeSign(job: Job, tallest: number): void {
  const { p, h } = job;
  const side = p.roll(72) > 0.5 ? 1 : -1;
  const tall = Math.min(h - GROUND_H - 0.3, tallest);
  p.box('shopPlateDark', side * (p.w / 2 - 0.5), GROUND_H + 0.4 + tall / 2, p.d / 2 + 0.5, 0.14, tall, 1);
}

export function penthouse(job: Job): void {
  const { p, h } = job;
  const w = p.w * 0.62;
  const d = p.d * 0.6;
  const top = h + FLOOR_H;
  const cu = (p.roll(74) - 0.5) * (p.w - w - 1.4);
  p.roof.reserve(cu, 0, w + 0.5, d + 0.5, h, FLOOR_H + 0.16);
  const inner: Job = { ...job, h: top };
  p.box('shopGlass', cu, h + FLOOR_H / 2, 0, w - 2 * WALL_T, FLOOR_H, d - 2 * WALL_T);
  face(inner, 'wide', BAY_M, w, cu, d / 2, 0, 1, h, FLOOR_H, 1, true);
  face(inner, 'wide', BAY_M, w, cu, -d / 2, 0, -1, h, FLOOR_H, 1, true);
  face(inner, 'square', BAY_M, d, cu - w / 2, 0, -1, 0, h, FLOOR_H, 1, true);
  face(inner, 'square', BAY_M, d, cu + w / 2, 0, 1, 0, h, FLOOR_H, 1, true);
  roofCap(job, cu, 0, w, d, top, 0.4);
}

export function buildShop(job: Job): void {
  const { p, h, floors } = job;
  const retail = retailGlazing(job);
  upperFaces({ ...job, exteriorWallOnly: true }, p.pick(job.style.faceWindows, 2), BAY_M);
  groundFaces(job);
  shopfront(retail);
  corners(job);
  flatRoof(job);
  if (floors >= 3 && p.roll(75) < 0.3) penthouse(job);
  else roofKit(job);
  wallUnits(job);
  if (job.reservationGeometry && floors >= 2 && p.roll(70) >= 0.45) reserveFormerBladeSign(job, 3.2);
}

export function buildPencil(job: Job): void {
  const { muralSide } = job;
  const facade = muralSide ? { ...job, left: job.left && muralSide !== -1, right: job.right && muralSide !== 1 } : job;
  const retail = retailGlazing(job);
  upperFaces({ ...facade, exteriorWallOnly: true }, 'tall', 2.6);
  groundFaces(facade);
  shopfront(retail);
  corners(facade);
  if (muralSide) muralWall(job, muralSide);
  flatRoof(job);
  roofKit(job);
  if (job.reservationGeometry) reserveFormerBladeSign(job, job.h - GROUND_H);
}

export function entrance(job: Job, canopyDepth: number = 1.7, villaWindows: boolean = false): void {
  recessedEntrance(job, canopyDepth, villaWindows);
}

export function entryShell(job: Job, kind: WindowKind, bay: number, canopyDepth?: number, lobbyDepth?: number): void {
  if (!job.lobbyFinish || job.h <= GROUND_H) {
    shellFaces(job, kind, bay);
    entrance(job, canopyDepth);
    return;
  }
  const exterior = { ...job, exteriorWallOnly: true };
  upperFaces(exterior, kind, bay);
  groundFaces(exterior);
  recessedLobby(job, job.lobbyFinish, lobbyDepth);
}

export function buildApartment(job: Job): void {
  const { p, h, floors } = job;
  const shop = p.roll(79) < 0.4;
  const retail = shop ? recessedShopCore(job, shopWord(p, 9)) : undefined;
  if (!retail) p.box('shopGlass', 0, h / 2, 0, p.w - 2 * WALL_T, h, p.d - 2 * WALL_T);
  upperFaces({ ...job, exteriorWallOnly: true }, 'wide', 3.6);
  groundFaces(job);
  if (shop) shopfront(retail ?? job, floors > 4 ? 'none' : 'auto');
  else {
    entrance(job, 1.1);
    p.box(job.trim, 0, SIDEWALK_PAINT_Y, p.d / 2 - 0.06, Math.min(5.5, p.w * 0.45), 0.06, 0.6);
  }
  corners(job, 0.18);
  flatRoof(job);
  const room = p.roof.place(-p.w / 4, -p.d / 4, 3, 3, h + 0.1, 2.3);
  if (room) {
    p.box(job.wall, room[0], h + 1.2, room[1], 2.8, 2.2, 2.8);
    p.box('shopFlash', room[0], h + 2.35, room[1], 3, 0.1, 3);
    p.piece('shopShutter', shutterGeo(), room[0], h + 0.2, room[1] + 1.47, 0.8, 1.7, 0.6, 0, 1);
  }
  rooftopTank(p, 'shopTank', (p.w / 2 - 2.4) * (p.roll(81) > 0.5 ? 1 : -1), 0, h + 0.1, 2.6, 3);
  acUnit(p, p.w / 5, p.d / 5, h + 0.1, 1.3);
}

export function buildOffice(job: Job): void {
  const { p, h } = job;
  const office = officeJob(job);
  entryShell(office, 'ribbon', 4.2);
  if (job.lobbyFinish) frontPlate(office, GROUND_H - 0.26, Math.min(6, p.w * 0.45), 0.38, 7, 0, signIndex('OFICINA'));
  else {
    const [, text] = p.pick(job.style.plates, 7);
    fascia(office, (p.w - 1.1) * 0.55, 3.15, text, 'shopPlateDark', lobbyWord(p, 9));
  }
  corners(office);
  flatRoof(office);
  const w = p.w * 0.45, d = p.d * 0.45;
  p.roof.reserve(0, 0, w + 0.3, d + 0.3, h, 2.5);
  plantRoom(office, 0, 0, w, d, h + 0.1, 2.4);
  acUnit(p, -p.w * 0.36, -p.d * 0.3, h + 0.1, 1.6);
  acUnit(p, p.w * 0.36, p.d * 0.3, h + 0.1, 1.6);
  p.roof.reserve(p.w * 0.36, -p.d * 0.3, 0.1, 0.1, h + 0.1, 4.6);
  p.box('shopPipe', p.w * 0.36, h + 2.4, -p.d * 0.3, 0.1, 4.6, 0.1);
}

export function sawtooth(job: Job, roof: string): void {
  const { p, h } = job;
  const teeth = Math.max(2, Math.round(p.w / 7));
  const tooth = p.w / teeth;
  const rise = 2;
  for (let i = 0; i < teeth; i++) {
    const u = -p.w / 2 + (i + 0.5) * tooth;
    p.piece(job.wall, shedPrism(), u, h, 0, p.d, rise, tooth, 1, 0);
    p.piece(roof, shedRoof(), u, h, 0, p.d + 0.3, rise, tooth, 1, 0);
    const glassU = u - tooth / 2 - 0.025, glassW = p.d - 1.2;
    p.box('shopSkylight', glassU, h + rise * 0.55, 0, 0.04, rise * 0.8, glassW);
    p.piece('shopFrame', mullionGeo(bayCols(glassW, 2.6), true), glassU - 0.04, h + rise * 0.15, 0, glassW, rise * 0.8 - (job.reservationGeometry ? 0 : 0.065), 1, -1, 0);
  }
}

/** Só beira rua e fim de fileira: encostado, o que passa da parede entra no vizinho. */
export function eaveRect(job: Job, reach: number): { u: number; v: number; su: number; sv: number } {
  const { p } = job;
  const l = job.freeLeft ? reach : 0;
  const r = job.freeRight ? reach : 0;
  const b = job.back ? reach : 0;
  return { u: (r - l) / 2, v: (reach - b) / 2, su: p.w + l + r, sv: p.d + reach + b };
}

/** A band reaches past the wall only where it may; elsewhere it stops short, inside the wall, never flush with it. */
export function band(job: Job, key: string, y: number, height: number, reach: number): void {
  const { p } = job;
  const side = (open: boolean): number => (open && reach > 0 ? reach : -BAND_TUCK);
  const l = side(job.freeLeft), r = side(job.freeRight), b = side(job.back), f = side(true);
  p.box(key, (r - l) / 2, y, (f - b) / 2, p.w + l + r, height, p.d + f + b);
}

/** Geminado com cumeeira para a rua faz um V de telha entre os vizinhos. */
export function ridgeAlongStreet(job: Job, roll: number): boolean {
  return !(job.freeLeft && job.freeRight) || roll < 0.6;
}

export function pitchedTop(job: Job, roof: string, along: boolean, overhang: number, rise: number, ridgeEndInset = 0): void {
  const { p, h, wall } = job;
  const { u, v, su, sv } = eaveRect(job, overhang);
  const len = along ? su : sv;
  const span = along ? p.d : p.w;
  const eave = (along ? job.back : job.freeLeft && job.freeRight) ? overhang : 0;
  const outer = span + 2 * eave;
  const drop = rise * (eave / (outer / 2));
  const nu = along ? 0 : 1;
  const nv = along ? 1 : 0;
  const ridgeU = along ? u : 0;
  const ridgeV = along ? 0 : v;
  p.piece(wall, gableEnds(), 0, h, 0, along ? p.w : p.d, rise - drop, span, nu, nv);
  p.piece(roof, gableRoof(), ridgeU, h - drop, ridgeV, len, rise, outer, nu, nv);
  const ridgeLength = len + 0.02 - 2 * ridgeEndInset;
  if (along) p.box(job.trim, ridgeU, h - drop + rise + 0.02, 0, ridgeLength, 0.12, 0.34);
  else p.box(job.trim, 0, h - drop + rise + 0.02, ridgeV, 0.34, 0.12, ridgeLength);
}

/** Solid lower masonry and recessed glazing: the core must not fill the window reveals. */
export function industrialShell(job: Job, recess = 0): void {
  const { p, h } = job;
  p.box(job.wall, 0, 1.4, -recess / 2, p.w, 2.8, p.d - recess);
  p.box('shopGlass', 0, (h + 2.8) / 2, 0, p.w - 2 * WALL_T, h - 2.8, p.d - 2 * WALL_T);
}

export function industrialStreetFront(job: Job, bays: number, factory = false): void {
  const { p, h } = job;
  const front = p.d / 2;
  const reveal = 0.42;
  const width = p.w / bays;
  const opening = Math.min(4.8, width * 0.66) / width;
  const doors = factory ? [Math.floor((bays - 1) / 2)] : Array.from({ length: bays }, (_, i) => i);
  industrialShell(job, reveal);
  const facade = cached(`industrial-street-${h}-${bays}-${opening}-${factory}`, () => {
    const f = new Faces();
    const face = (x0: number, x1: number, y0: number, y1: number, z = 0): void => {
      f.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]]);
    };
    const panel = (i: number, a: number, b: number, lo: number, hi: number): void =>
      face((i + a) / bays - 0.5, (i + b) / bays - 0.5, lo, hi);
    const left = (1 - opening) / 2, right = 1 - left;
    for (let i = 0; i < bays; i++) {
      panel(i, 0, left, 0, h);
      panel(i, right, 1, 0, h);
      const dock = doors.includes(i);
      panel(i, left, right, dock ? 3.48 : 0, h - 1.25);
      panel(i, left, right, h - 0.5, h);
      if (!dock) continue;
      const a = (i + left) / bays - 0.5, b = (i + right) / bays - 0.5;
      f.poly([[a, 0, 0], [a, 0, -reveal], [a, 3.48, -reveal], [a, 3.48, 0]]);
      f.poly([[b, 0, -reveal], [b, 0, 0], [b, 3.48, 0], [b, 3.48, -reveal]]);
      f.poly([[a, 3.48, 0], [a, 3.48, -reveal], [b, 3.48, -reveal], [b, 3.48, 0]]);
    }
    f.poly([[-0.5, 0, -reveal], [-0.5, 0, 0], [-0.5, 2.8, 0], [-0.5, 2.8, -reveal]]);
    f.poly([[0.5, 0, 0], [0.5, 0, -reveal], [0.5, 2.8, -reveal], [0.5, 2.8, 0]]);
    return f.build();
  });
  p.piece(job.wall, facade, 0, 0, front, p.w, 1, 1, 0, 1);
  for (const i of doors) {
    const u = -p.w / 2 + (i + 0.5) * width;
    p.piece('shopShutter', shutterGeo(), u, 0, front - reveal + 0.06, width * opening, 3.48, 1, 0, 1);
  }
}

export function buildWarehouse(job: Job): void {
  const { p, h, trim } = job;
  const reserve = job.reservationGeometry;
  const bays = Math.max(1, Math.round(p.w / 7));
  if (reserve) {
    industrialShell(job);
    p.box(job.wall, 0, (h + 2.8) / 2, p.d / 2 - WALL_T / 2, p.w, h - 2.8, WALL_T);
  } else industrialStreetFront(job, bays);
  const high: Job = { ...job, floors: 1, openCorners: !reserve };
  face(high, 'square', 5.4, p.w, 0, -p.d / 2, 0, -1, 2.8, h - 2.8, 1, job.back);
  face(high, 'square', 5.4, p.d, -p.w / 2, 0, -1, 0, 2.8, h - 2.8, 1, job.left);
  face(high, 'square', 5.4, p.d, p.w / 2, 0, 1, 0, 2.8, h - 2.8, 1, job.right);
  const front = p.d / 2;
  const bay = p.w / bays;
  const doorW = Math.min(4.8, bay * 0.7);
  for (let i = 0; reserve && i < bays; i++) {
    const u = -p.w / 2 + (i + 0.5) * bay;
    p.piece('shopShutter', shutterGeo(), u, 0, front + 0.1, doorW, 3.8, 1, 0, 1);
    p.box(trim, u, 4, front + 0.5, doorW + 0.6, 0.14, 1.2);
    p.box(trim, u, h - 1.1, front, Math.min(3.4, bay * 0.5), 0.9, 0.12);
  }
  const edge = p.w / 2 - 0.23;
  for (let i = 0; reserve && i <= bays; i++) p.box(trim, Math.max(-edge, Math.min(edge, -p.w / 2 + i * bay)), h / 2, front + 0.06, 0.42, h, 0.14);
  const roof = p.pick(job.style.shedRoofs, 82);
  if (p.roll(83) < 0.5) sawtooth(job, roof);
  else pitchedTop(job, roof, ridgeAlongStreet(job, p.roll(84)), 0.3, 2.4);
}

export function buildParking(job: Job): void {
  const { p, h, floors, trim } = job;
  const cols = Math.max(3, Math.round(p.w / 5));
  const front = p.d / 2;
  p.box('shopFrame', 0, h / 2, 0, p.w - 2.4, h, p.d - 2.4);
  p.piece(trim, deckPanel(cols, floors), 0, 0, 0, p.w, h, p.d, 0, 1);
  p.box(p.pick(job.style.roofDecks, 80), 0, h + 0.06, 0, p.w - 0.2, 0.1, p.d - 0.2);
  if (job.reservationGeometry) {
    p.box('shopPlateBlue', p.w / 2 - 1.3, h + 1.1, front - 0.2, 1.8, 2.2, 0.2);
    p.piece('signWhite', job.style.sign(1, true), p.w / 2 - 1.3, h + 1.1, front - 0.08, 1.2, 1.8, 1, 0, 1);
  } else {
    p.piece('centralBlue', outlinedSign('P', false), p.w / 2 - 1.3, h * 0.36 / floors, front + 0.027, 0.6, 0.64, 1, 0, 1);
  }
  plantRoom(job, -p.w / 2 + 2.2, -p.d / 2 + 2.2, 3.4, 3.4, h + 0.1, 2.3);
}

export function buildPitched(job: Job): void {
  const { p } = job;
  const retail = shellFaces(job, p.pick(job.style.faceWindows, 2), BAY_M, shopWord(p, 9));
  shopfront(retail);
  corners(job);
  const roof = p.pick(job.style.tileRoofs, 85);
  const along = ridgeAlongStreet(job, p.roll(86));
  pitchedTop(job, roof, along, ROOF_OVERHANG, Math.min(2.8, (along ? p.d : p.w) * 0.24));
}

function hospitalMarks(job: Job): void {
  const { p, h } = job;
  const front = p.d / 2 + 0.1;
  const relief = job.reservationGeometry ? 0 : 0.03;
  const y = Math.min(h - 1.6, GROUND_H + 1.7);
  p.box('shopCream', 0, y, front, 2.8, 2.8, 0.12);
  p.box('signRed', 0, y, front + 0.08, 2.1, 0.62, 0.05);
  p.box('signRed', 0, y, front + 0.08 + relief, 0.62, 2.1, 0.05);
  const pad = Math.min(p.w, p.d) * 0.4;
  p.box('shopCream', 0, h + 0.14, 0, pad, 0.08, pad);
  p.box('shopCrossRed', 0, h + 0.2, 0, pad * 0.56, 0.05, pad * 0.16);
  p.box('shopCrossRed', 0, h + 0.2 + relief, 0, pad * 0.16, 0.05, pad * 0.56);
  acUnit(p, -p.w * 0.38, -p.d * 0.34, h + 0.1, 1.6);
  acUnit(p, p.w * 0.38, -p.d * 0.34, h + 0.1, 1.6);
}

export function buildCivic(job: Job): void {
  const { p, h, trim } = job;
  const reserve = job.reservationGeometry;
  const facade = reserve ? job : { ...job, openCorners: true, storefrontDepth: 0.245, entranceLayerGap: 0.025 };
  entryShell(facade, 'std', 3.4, reserve ? undefined : 0, reserve ? undefined : 1.15);
  if (reserve) corners(job);
  else civicCornerPiers(facade, 0, h);
  flatRoof(job, Boolean(reserve));
  if (!reserve) p.roof.decks.push(h + 0.1);
  if (p.roll(119) < HOSPITAL_SHARE) hospitalMarks(job);
  else roofKit(job);
  if (reserve) p.box(trim, 0, GROUND_H + 0.1, p.d / 2 + 0.1, p.w, 0.2, 0.2);
  else p.box(trim, 0, 3.43, p.d / 2 + 0.1, p.w * 0.44, 0.34, 0.4);
}

export function recessedShopCore(job: Job, word: number): Job | undefined {
  if (!job.streetFrontage || job.reservationGeometry || job.storefrontPilot === 'legacy' ||
      job.p.d < 4 || signWord(word) === 'OFICINA') return undefined;
  const { p, h } = job;
  const core = cached(`storefront-core-${p.d}-${h}`, () => {
    const f = new Faces();
    const front = p.d / 2 - WALL_T;
    const rear = -front;
    const openingTop = Math.min(h, GROUND_H);
    const inset = front - 1.2;
    f.poly([[-0.5, 0, inset], [0.5, 0, inset], [0.5, openingTop, inset], [-0.5, openingTop, inset]]);
    if (h > openingTop) f.poly([[-0.5, openingTop, front], [0.5, openingTop, front], [0.5, h, front], [-0.5, h, front]]);
    f.poly([[0.5, 0, front], [0.5, 0, rear], [0.5, h, rear], [0.5, h, front]]);
    f.poly([[0.5, 0, rear], [-0.5, 0, rear], [-0.5, h, rear], [0.5, h, rear]]);
    f.poly([[-0.5, 0, rear], [-0.5, 0, front], [-0.5, h, front], [-0.5, h, rear]]);
    return f.build();
  });
  p.piece(job.windowSurface ?? 'shopGlass', core, 0, 0, 0, p.w - 2 * WALL_T, 1, 1, 0, 1);
  return { ...job, storefrontDepth: 1.05 };
}

export function retailGlazing(job: Job): Job {
  const { p, h } = job;
  const recessed = recessedShopCore(job, shopWord(p, 9));
  if (recessed) return recessed;
  const material = job.windowSurface ?? 'shopGlass';
  const width = p.w - 2 * WALL_T;
  const depth = p.d - 2 * WALL_T;
  if (job.storefrontPilot === 'legacy' || depth <= 1.5 || job.storefrontPilot === undefined && signWord(shopWord(p, 9)) === 'OFICINA') {
    p.box(material, 0, h / 2, 0, width, h, depth);
    return job;
  }
  recessedCore(job, 1.1);
  return { ...job, storefrontDepth: 0.8 };
}

export function shellFaces(job: Job, kind: WindowKind, bay: number, retailWord?: number): Job {
  const { p, h } = job;
  const retail = retailWord === undefined ? undefined : recessedShopCore(job, retailWord);
  if (!retail) p.box(job.windowSurface ?? 'shopGlass', 0, h / 2, 0, p.w - 2 * WALL_T, h, p.d - 2 * WALL_T);
  upperFaces({ ...job, exteriorWallOnly: true }, kind, bay);
  groundFaces(job);
  return retail ?? job;
}

export function tier(job: Job, w: number, d: number, y0: number, y1: number, kind: WindowKind, bay: number, u = 0, v = 0): void {
  const { p } = job;
  const rows = Math.max(1, Math.round((y1 - y0) / FLOOR_H));
  const inner: Job = { ...job, h: y1, exteriorWallOnly: true };
  const h = y1 - y0;
  p.box('shopGlass', u, y0 + h / 2, v, w - 2 * WALL_T, h, d - 2 * WALL_T);
  face(inner, kind, bay, w, u, v + d / 2, 0, 1, y0, h, rows, true);
  face(inner, kind, bay, w, u, v - d / 2, 0, -1, y0, h, rows, true);
  face(inner, kind, bay, d, u - w / 2, v, -1, 0, y0, h, rows, true);
  face(inner, kind, bay, d, u + w / 2, v, 1, 0, y0, h, rows, true);
}

export function frontPlate(job: Job, y: number, width: number, height: number, salt: number, out: number = 0, word?: number): void {
  const { p } = job;
  const index = word ?? shopWord(p, salt + 1);
  const approved = word === signIndex('LIVROS') ? undefined : approvedRetailSign(job, signWord(index));
  const [plate, text] = approved ? [approved[1], approved[2]] : p.pick(job.style.plates, salt);
  const v = p.d / 2 + 0.07 + out;
  p.box(plate, 0, y, v - (approved ? 0.015 : 0), width, height, approved ? 0.11 : 0.14);
  const label = approved || word === undefined || word === signIndex('MERCADO') || word === signIndex('OFICINA')
    ? retailSign(job, index)
    : job.style.sign(index, false);
  p.piece(text, label, 0, y, v + 0.08, width * 0.9, height * 0.74, 1, 0, 1);
}

/** Sign in the solid band between the `entrance` canopy and the first window sill. */
export function entrySign(job: Job, width: number, salt: number): void {
  frontPlate(job, GROUND_H - 0.33, width, 0.5, salt, 0, lobbyWord(job.p, salt + 1));
}

export function cornice(job: Job, y: number, reach: number): void {
  band(job, job.trim, y + 0.11, 0.22, reach);
  band(job, job.wall, y - 0.09, 0.18, reach / 2);
}
