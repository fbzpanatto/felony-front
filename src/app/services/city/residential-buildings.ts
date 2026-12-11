import { SIDEWALK_H } from '../../models/city-levels';
import { recessedCore, residentialFront, streetDoor } from './styles/street-front';
import { BALCONY_DEPTH, FLOOR_H, balconyPanel, doorSurround, gablePrism, gableRoof, hipRoof } from './building-kit';
import { apartmentRailings } from './apartment-railings';
import { GROUND_H, Job, entrance, entryShell, face, flatRoof, roofCap, shellFaces, tier, groundFaces, upperFaces } from './facade-parts';

export function rowHomes(job: Job): void {
  const { p, h } = job;
  const rise = Math.min(1.5, h * 0.2);
  const body = { ...job, h: h - rise };
  shellFaces(body, 'tall', 3);
  const count = Math.max(2, Math.min(4, Math.round(p.w / 6)));
  const span = p.w / count;
  const roof = p.pick(job.style.tileRoofs, 510);
  const front = p.d / 2;
  p.piece(job.wall, gablePrism(), 0, body.h, 0, p.w, rise, p.d, 0, 1);
  const over = 0.28, pitch = 2 * rise / p.d;
  p.piece(roof, gableRoof(), 0, body.h - over * pitch, 0, p.w, rise + over * pitch, p.d + 2 * over, 0, 1);
  for (let i = 0; i < count; i++) {
    const u = -p.w / 2 + (i + 0.5) * span;
    const doorBay = Math.min(1.9, span * 0.42), side = i % 2 ? 1 : -1;
    const doorU = u + side * (span - doorBay) / 2;
    face(body, 'tall', span, span - doorBay, u - side * doorBay / 2, front, 0, 1, 0, GROUND_H, 1, true);
    p.piece(job.wall, doorSurround(doorBay, GROUND_H - SIDEWALK_H), doorU, SIDEWALK_H, front, 1, 1, 1, 0, 1);
    streetDoor(job, doorU, front, job.trim);
    p.box(job.trim, doorU, SIDEWALK_H / 2, front + 0.22, doorBay, SIDEWALK_H, 0.44);
    if (i % 2 === 0) {
      p.box('houseChimney', u + span * 0.36, h, 0, 0.62, 1.4, 0.72);
      p.box(job.trim, u + span * 0.36, h + 0.73, 0, 0.76, 0.12, 0.86);
    }
  }
}

export function gardenVilla(job: Job): void {
  const { p, h } = job;
  const base = { ...job, h: GROUND_H, floors: 1, storefrontDepth: 0.78 };
  recessedCore(base, 0.78);
  groundFaces(base);
  entrance(base, 0.58, true);
  flatRoof(base, false);
  const width = p.w * (p.roll(520) < 0.5 ? 0.58 : 0.72);
  const depth = p.d * 0.66;
  const top = h - 1.2;
  tier(job, width, depth, GROUND_H + 0.1, top, 'square', 3.5);
  p.piece(p.pick(job.style.tileRoofs, 521), hipRoof(0.5), 0, top, 0, width, 1.2, depth, 0, 1);
  p.box(job.trim, 0, GROUND_H + 0.16, p.d * 0.37, p.w * 0.76, 0.12, p.d * 0.22);
}

export function slabBlock(job: Job): void {
  const { p, h, floors } = job;
  const front = p.d / 2, inset = front - BALCONY_DEPTH;
  recessedCore(job, BALCONY_DEPTH, true);
  groundFaces(job);
  residentialFront(job, inset);
  upperFaces(job, 'wide', 3.5, false);
  const spine = Math.min(4.4, p.w * 0.24), span = (p.w - spine) / 2;
  const rows = floors - 1, height = h - GROUND_H;
  face(job, 'tall', spine, spine, 0, front, 0, 1, GROUND_H, height, rows, true);
  if (rows > 0) {
    p.box('shopGlass', 0, GROUND_H + height / 2, front - BALCONY_DEPTH / 2 - 0.12, spine - 0.24, height, BALCONY_DEPTH);
    for (const side of [-1, 1]) {
      const u = side * (spine + span) / 2;
      p.box(job.wall, side * (spine / 2 - 0.08), GROUND_H + height / 2, front - BALCONY_DEPTH / 2, 0.16, height, BALCONY_DEPTH);
      face(job, 'balconyDoor', 3.5, span, u, inset, 0, 1, GROUND_H, height, rows, true);
      const cols = Math.max(1, Math.round(span / 3.5));
      p.piece(job.trim, balconyPanel(cols, rows, true), u, GROUND_H, inset, span - 0.12, height, 1, 0, 1);
      p.piece('euIron', apartmentRailings(cols, rows, true, 4), u, GROUND_H, inset, span - 0.12, height, 1, 0, 1);
    }
  }
  flatRoof(job, false);
  const serviceW = p.w * 0.2;
  const serviceD = p.d * 0.55, serviceU = -p.w * 0.34;
  p.box(job.trim, serviceU, h + 0.2, 0, serviceW + 0.14, 0.2, serviceD + 0.14);
  p.box(job.wall, serviceU, h + 1.2, 0, serviceW, 1.8, serviceD);
  p.box('shopFlash', serviceU, h + 2.16, 0, serviceW + 0.3, 0.12, serviceD + 0.3);
  p.box('houseDoor', serviceU, h + 1.15, serviceD / 2 + 0.03, 0.9, 1.7, 0.06);
}

export function setbackTower(job: Job): void {
  const { p, h, floors } = job;
  const low = GROUND_H + FLOOR_H;
  const middle = low + (h - low) * 0.55;
  entryShell({ ...job, h: low, floors: 2 }, 'wide', 4);
  flatRoof({ ...job, h: low }, false);
  const width = p.w * (p.roll(530) < 0.5 ? 0.72 : 0.8);
  tier(job, width, p.d * 0.74, low + 0.1, middle, 'tall', 3.3);
  roofCap(job, 0, 0, width, p.d * 0.74, middle);
  tier({ ...job, floors }, p.w * 0.5, p.d * 0.52, middle + 0.1, h, 'square', 3);
  roofCap(job, 0, 0, p.w * 0.5, p.d * 0.52, h);
}
