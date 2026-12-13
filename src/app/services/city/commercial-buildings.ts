import { Faces, SignWord, WALL_T, block, cached, signIndex, signWord, colonnadeGeo, gableEnds, gablePrism, gableRoof, merged, shutterGeo } from './building-kit';
import { GROUND_H, Job, awning, band, entryShell, face, flatRoof, frontPlate, industrialStreetFront, roofCap, shellFaces, shopWord, vitrine } from './facade-parts';
import { cinemaBillboard, cinemaFacade, cinemaFront, cinemaSideWalls } from './cinema-front';
import { approvedRetailSign, outlinedSign, retailSign } from './market-vila-sign';

export const FOOD_WORDS: readonly SignWord[] = ['CAFE', 'PIZZA', 'LANCHES', 'BAR', 'PADARIA'];

const DOCK_DOOR_H = 3.4;

export function supermarket(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 1.2, floors: 2 };
  const market = signIndex('MERCADO');
  vitrine(shellFaces(base, 'ribbon', 5, market), p.w, GROUND_H, 0, market);
  p.piece(job.wall, gableEnds(), 0, base.h, 0, p.w, 1.2, p.d, 0, 1);
  p.piece(p.pick(job.style.shedRoofs, 540), gableRoof(), 0, base.h, 0, p.w, 1.2, p.d, 0, 1);
  const width = p.w * 0.82;
  p.box(job.trim, 0, 3.15, p.d / 2 + 0.6, width, 0.24, 1.2);
  frontPlate(job, 3.67, Math.min(12, width * 0.8), 0.8, 541, 1.05, signIndex('MERCADO'));
}

export function cinema(job: Job): void {
  const { p, h } = job;
  const lobby = { ...job, h: Math.min(h, 4.65), wall: 'euWallLime' };
  const front = p.d / 2;
  const openingH = 2.7;
  const openingW = p.w * 0.63;
  const wing = (p.w - openingW) / 2;
  cinemaSideWalls(lobby);
  for (const side of [-1, 1]) {
    p.box(lobby.wall, side * (p.w - wing) / 2, openingH / 2, front - 0.24, wing, openingH, 0.48);
  }
  p.box(lobby.wall, 0, (lobby.h + openingH) / 2, front - 0.24, p.w, lobby.h - openingH, 0.48);
  cinemaFacade(lobby, openingW, openingH);
  flatRoof(lobby, false);
  cinemaFront(p, lobby.h);
  cinemaBillboard(p, lobby.h + 0.1);
}

export function bank(job: Job): void {
  if (!job.reservationGeometry) {
    const { p, h, trim } = job;
    const front = p.d / 2;
    entryShell({ ...job, lobbyFinish: 'civic' }, 'tall', 4, 0, 1.18);
    const portal = cached('bank-stone-portal', () => merged([
      block(0, 3.31, 0.075, 0.38, 0.34, 0.39),
      ...[-0.14, 0.14].flatMap(u => [
        block(u, 0.33, 0.055, 0.055, 0.24, 0.29),
        block(u, 1.78, 0.04, 0.036, 2.7, 0.21),
        block(u, 3.08, 0.065, 0.052, 0.18, 0.31),
      ]),
    ]));
    p.piece(trim, portal, 0, 0, front, p.w, 1, 1, 0, 1);
    p.piece(trim, gablePrism(), 0, 3.46, front + 0.055, 0.29, 0.52, p.w * 0.36, 1, 0);
    p.piece('shopFrame', outlinedSign('BANCO', false), 0, 3.31, front + 0.295, p.w * 0.19, 0.21, 1, 0, 1);
    band(job, trim, 0.31, 0.2, 0.09);
    const corners = cached(`bank-corners-${p.w}-${p.d}-${job.freeLeft}-${job.freeRight}-${job.back}`, () => merged(
      [-1, 1].flatMap(side => [-1, 1].map(face => {
        const sideEdge = p.w / 2 + ((side < 0 ? job.freeLeft : job.freeRight) ? 0.065 : -0.045);
        const faceEdge = p.d / 2 + (face > 0 || job.back ? 0.065 : -0.045);
        return block(side * (sideEdge - 0.21), 0.5, face * (faceEdge - 0.21), 0.42, 1, 0.42);
      })),
    ));
    p.piece(job.wall, corners, 0, 0.43, 0, 1, h - 0.54, 1, 0, 1);
    band(job, trim, h + 0.02, 0.22, 0.11);
    roofCap(job, 0, 0, p.w - 0.4, p.d - 0.4, h + 0.11, 0.78);
    return;
  }
  const { p, h } = job;
  entryShell(job, 'tall', 4, 0);
  const width = p.w * 0.74;
  const depth = Math.min(0.65, p.d * 0.05);
  p.box(job.trim, 0, 0.12, p.d / 2 + depth / 2, width, 0.24, depth);
  p.piece(job.trim, colonnadeGeo(4, 0.07), 0, 0.24, p.d / 2 + 0.26, width, 3.4, width * 0.07, 0, 1);
  p.box(job.trim, 0, 3.78, p.d / 2 + 0.25, width + 0.2, 0.28, 0.9);
  p.piece(job.trim, gablePrism(), 0, 3.92, p.d / 2 + 0.25, 0.8, 1.1, width + 0.2, 1, 0);
  band(job, job.trim, h - 0.35, 0.3, 0.07);
  flatRoof(job, false);
}

export function cornerRestaurant(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 1.2, floors: 2 };
  const word = signIndex(p.pick(FOOD_WORDS, 561));
  const door = vitrine(shellFaces(base, 'wide', 3.5, word), p.w, GROUND_H, 0, word);
  awning(base, p.w - 1.1, 2.94, door);
  p.piece(job.wall, gableEnds(), 0, base.h, 0, p.w, 1.2, p.d, 0, 1);
  p.piece(p.pick(job.style.tileRoofs, 560), gableRoof(), 0, base.h, 0, p.w, 1.2, p.d, 0, 1);
  p.box('houseChimney', -p.w * 0.3, h - 0.2, 0, 0.7, 1.4, 0.7);
}

export function shoppingParade(job: Job): void {
  const { p } = job;
  const count = Math.max(2, Math.min(5, Math.floor(p.w / 5)));
  const span = p.w / count;
  const retail = shellFaces({ ...job, floors: 2 }, 'ribbon', span, signIndex('MERCADO'));
  for (let i = 0; i < count; i++) {
    const u = -p.w / 2 + (i + 0.5) * span;
    const word = shopWord(p, 590 + i);
    vitrine(retail, span, GROUND_H, u, word);
    const approved = approvedRetailSign(job, signWord(word));
    const [plate, text] = approved ? [approved[1], approved[2]] : p.pick(job.style.plates, 570 + i);
    p.box(plate, u, 3.25, p.d / 2 + (approved ? 0.065 : 0.08), span - 0.42, 0.42, approved ? 0.13 : 0.16);
    p.piece(text, retailSign(job, word), u, 3.25, p.d / 2 + 0.17, span * 0.7, 0.32, 1, 0, 1);
  }
  flatRoof(job, false);
}

export function workshop(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 1.5, floors: 2, openCorners: !job.reservationGeometry };
  shellFaces(base, 'ribbon', 5);
  p.piece(job.wall, gableEnds(), 0, base.h, 0, p.w, 1.5, p.d, 0, 1);
  p.piece(p.pick(job.style.shedRoofs, 580), gableRoof(), 0, base.h, 0, p.w, 1.5, p.d, 0, 1);
  for (const side of [-1, 1]) p.piece('shopShutter', shutterGeo(), side * p.w * 0.24, 0, p.d / 2 + 0.04, p.w * 0.36, 3.1, 1, 0, 1);
  if (job.reservationGeometry) {
    p.box(job.wall, 0, GROUND_H / 2, p.d / 2 - WALL_T / 2, p.w, GROUND_H, WALL_T);
    p.box('shopPipe', -p.w * 0.3, h - 0.5, 0, 0.3, 2, 0.3);
    frontPlate(job, 3.45, p.w * 0.65, 0.44, 581, 0.05, signIndex('OFICINA'));
    return;
  }
  const front = cached('workshop-ground-wall', () => {
    const f = new Faces();
    f.poly([[-0.5, 0, 0], [0.5, 0, 0], [0.5, GROUND_H, 0], [-0.5, GROUND_H, 0]]);
    return f.build();
  });
  p.piece(job.wall, front, 0, 0, p.d / 2, p.w, 1, 1, 0, 1);
  p.piece('shopFrame', outlinedSign('OFICINA', false), 0, 3.43, p.d / 2 + 0.035, p.w * 0.36, 0.29, 1, 0, 1);
}

export function logisticsCenter(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: h - 1.2, floors: 2, openCorners: !job.reservationGeometry };
  const count = Math.max(2, Math.min(5, Math.floor(p.w / 5)));
  if (!job.reservationGeometry) {
    industrialStreetFront(base, count);
    face(base, 'ribbon', 6, p.d, -p.w / 2, 0, -1, 0, 2.8, base.h - 2.8, 1, job.left);
    face(base, 'ribbon', 6, p.d, p.w / 2, 0, 1, 0, 2.8, base.h - 2.8, 1, job.right);
    face(base, 'ribbon', 6, p.w, 0, -p.d / 2, 0, -1, 2.8, base.h - 2.8, 1, job.back);
    flatRoof(base, false);
    const width = p.w * 0.86, depth = p.d * 0.42;
    const northlight = cached('logistics-northlight', () => {
      const f = new Faces();
      f.poly([[-0.5, 0.06, -0.5], [-0.5, 0.63, 0.5], [0.5, 0.63, 0.5], [0.5, 0.06, -0.5]]);
      f.poly([[-0.5, 0, -0.5], [-0.5, 0, 0.5], [-0.5, 0.63, 0.5], [-0.5, 0.06, -0.5]]);
      f.poly([[0.5, 0, 0.5], [0.5, 0, -0.5], [0.5, 0.06, -0.5], [0.5, 0.63, 0.5]]);
      return f.build();
    });
    p.box('shopSkylight', 0, base.h + 0.61, -p.d * 0.14 + depth / 2 - 0.06, width - 0.04, 1.02, 0.12);
    p.piece('shopFlash', northlight, 0, base.h + 0.12, -p.d * 0.14, width, 1.6, depth, 0, 1);
    return;
  }
  shellFaces(base, 'ribbon', 6);
  flatRoof(base, false);
  const width = p.w * 0.4;
  p.box(job.wall, -p.w * 0.25, h - 0.5, 0, width, 1, p.d * 0.75);
  p.box('shopSteel', -p.w * 0.25, h + 0.03, 0, width, 0.06, p.d * 0.75);
  for (let i = 0; i < count; i++) {
    const u = -p.w / 2 + (i + 0.5) * p.w / count;
    p.piece('shopShutter', shutterGeo(), u, 0, p.d / 2 + 0.05, p.w / count * 0.66, DOCK_DOOR_H, 1, 0, 1);
  }
  p.box(job.wall, 0, GROUND_H / 2, p.d / 2 - WALL_T / 2, p.w, GROUND_H, WALL_T);
  p.box(job.trim, 0, GROUND_H - 0.1, p.d / 2 + 0.65, p.w, 0.18, 1.3);
}
