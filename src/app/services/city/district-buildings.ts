import { FLOOR_H, WALL_T, Faces, type Vec, barrelRoof, cached, domeGeo, drumGeo, shutterGeo } from './building-kit';
import { Job, eachFace, entrance, entryShell, entrySign, face, flatRoof, roofCap, shellFaces, tier } from './facade-parts';
import { needleGeo } from './park-kit';

const OBSERVATORY_SIDES = 12;

export function observatoryRadius(width: number, depth: number): number {
  return Math.min(width, depth) * 0.46;
}

function roundObservatory(job: Job, hallHeight: number): void {
  const { p, wall, trim } = job;
  const radius = observatoryRadius(p.w, p.d);
  const points = Array.from({ length: OBSERVATORY_SIDES }, (_, i) => {
    const angle = (i + 0.5) * Math.PI * 2 / OBSERVATORY_SIDES;
    return [Math.sin(angle), Math.cos(angle)] as const;
  });
  for (const material of ['wall', 'glass', 'door', 'light'] as const) {
    const geometry = cached(`round-observatory-${hallHeight}-${material}`, () => {
      const f = new Faces();
      points.forEach(([x, z], i) => {
        const [ex, ez] = points[(i + 1) % points.length];
        const entry = i === points.length - 1;
        const point = (t: number, y: number, depth = 1): Vec => [(x + (ex - x) * t) * depth, y, (z + (ez - z) * t) * depth];
        const panel = (a: number, b: number, lo: number, hi: number, depth = 1): void =>
          f.poly([point(a, lo, depth), point(b, lo, depth), point(b, hi, depth), point(a, hi, depth)]);
        const sill = entry ? 0 : 1.03, head = entry ? 2.65 : 2.8;
        if (material === 'wall') {
          panel(0, 0.19, 0, hallHeight);
          panel(0.81, 1, 0, hallHeight);
          if (!entry) panel(0.19, 0.81, 0, sill);
          panel(0.19, 0.81, head, hallHeight);
          f.poly([point(0.19, sill), point(0.19, sill, 0.96), point(0.19, head, 0.96), point(0.19, head)]);
          f.poly([point(0.81, sill, 0.96), point(0.81, sill), point(0.81, head), point(0.81, head, 0.96)]);
          if (!entry) f.poly([point(0.19, sill), point(0.81, sill), point(0.81, sill, 0.96), point(0.19, sill, 0.96)]);
        } else if (material === 'door' ? entry : material === 'glass' ? !entry : i % 3 === 0 && !entry) {
          panel(0.18, 0.82, material === 'light' ? sill + 0.16 : sill, head, material === 'light' ? 0.972 : 0.96);
        }
      });
      return f.build();
    });
    p.piece({ wall, glass: 'shopGlass', door: 'houseDoor', light: 'windowGlow' }[material], geometry, 0, 0, 0, radius, 1, radius, 0, 1);
  }
  p.piece(trim, drumGeo(), 0, hallHeight - 0.07, 0, radius * 2.025, 0.34, radius * 2.025, 0, 1);
  p.piece('euZinc', domeGeo(), 0, hallHeight + 0.25, 0, radius * 1.92, Math.min(radius * 0.40, 2.5), radius * 1.92, 0, 1);
}

export function freightDepot(job: Job): void {
  const { p, h, trim } = job;
  const front = p.d / 2;
  const lintel = h - 1.2;
  const shell = { ...job, wall: 'amWallConcrete', openCorners: !job.reservationGeometry };
  const recess = job.reservationGeometry ? 0 : 0.36;
  p.box(shell.wall, 0, lintel / 2, -recess / 2, p.w, lintel, p.d - recess);
  p.box('shopGlass', 0, lintel + 0.6, 0, p.w - 2 * WALL_T, 1.2, p.d - 2 * WALL_T);
  eachFace(job, (span, u, v, nu, nv) => face(shell, 'ribbon', 5, span, u, v, nu, nv, lintel, 1.2, 1, true));
  const canopy = job.reservationGeometry ? barrelRoof() : cached('freight-double-gable', () => {
    const f = new Faces();
    const section = [[-0.5, 0], [-0.28, 0.83], [0, 0.19], [0.24, 1], [0.5, 0]] as const;
    for (let i = 1; i < section.length; i++) {
      const [a, low] = section[i - 1], [b, high] = section[i];
      f.poly([[a, low, -0.5], [a, low, 0.5], [b, high, 0.5], [b, high, -0.5]]);
      for (const z of [0.5, -0.5]) {
        const end: [number, number, number][] = [[a, 0, z], [b, 0, z]];
        if (high > 0) end.push([b, high, z]);
        if (low > 0) end.push([a, low, z]);
        f.poly(z > 0 ? end : end.reverse());
      }
    }
    return f.build();
  });
  p.piece('euZinc', canopy, 0, h, 0, p.w, 1.8, p.d, 0, 1);
  const bays = Math.max(1, Math.min(5, Math.floor(p.w / 5)));
  const width = p.w / bays;
  p.box('amWallConcrete', 0, 0.55, front + 0.65, p.w, 1.1, 1.3);
  if (recess) {
    const portal = cached(`freight-bay-front-${bays}-${lintel}`, () => {
      const f = new Faces();
      f.poly([[-0.5, 4.55, 0], [0.5, 4.55, 0], [0.5, lintel, 0], [-0.5, lintel, 0]]);
      for (let i = 0; i < bays; i++) {
        const a = i / bays - 0.5, b = (i + 1) / bays - 0.5;
        const l = a + 0.16 / bays, r = b - 0.16 / bays;
        f.poly([[a, 1.1, 0], [l, 1.1, 0], [l, 4.55, 0], [a, 4.55, 0]]);
        f.poly([[r, 1.1, 0], [b, 1.1, 0], [b, 4.55, 0], [r, 4.55, 0]]);
        f.poly([[l, 4.45, 0], [r, 4.45, 0], [r, 4.55, 0], [l, 4.55, 0]]);
        f.poly([[l, 1.1, 0], [l, 1.1, -0.36], [l, 4.45, -0.36], [l, 4.45, 0]]);
        f.poly([[r, 1.1, -0.36], [r, 1.1, 0], [r, 4.45, 0], [r, 4.45, -0.36]]);
      }
      return f.build();
    });
    p.piece(shell.wall, portal, 0, 0, front, p.w, 1, 1, 0, 1);
  }
  for (let i = 0; i < bays; i++) {
    const u = (i + 0.5) * width - p.w / 2;
    p.piece('shopShutter', shutterGeo(), u, 1.1, front + 0.09 - recess, width * 0.68, 3.3, 1, 0, 1);
    if (!recess) p.box('shopFrame', u, 0.93, front + 1.31, width * 0.5, 0.24, 0.12);
  }
  if (!recess) p.box(trim, 0, 4.72, front + 0.75, p.w, 0.22, 1.5);
}

export function terraceFlats(job: Job): void {
  const { p, floors, h } = job;
  const base: Job = { ...job, h: h - FLOOR_H, floors: floors - 1 };
  entryShell(job.reservationGeometry ? base : { ...base, openCorners: true, storefrontDepth: 0.245, entranceLayerGap: 0.025 },
    'wide', 3.4, job.reservationGeometry ? undefined : 0, job.reservationGeometry ? undefined : 1.18);
  flatRoof(base, false);
  const revised = !job.reservationGeometry;
  const w = p.w * (revised ? 0.56 : 0.68), d = p.d * (revised ? 0.65 : 0.62);
  const u = revised ? p.w * 0.15 * (p.roll(171) < 0.5 ? -1 : 1) : 0;
  const v = revised ? -p.d * 0.12 : 0;
  const top = revised ? { ...job, wall: 'centralStone', openCorners: true, showCurtains: false } : job;
  tier(top, w, d, base.h + 0.1, h, 'tall', 3, u, v);
  roofCap(top, u, v, w, d, h);
}

export function observatory(job: Job): void {
  const { p, h, floors } = job;
  const hall: Job = { ...job, h: h - FLOOR_H, floors: floors - 1 };
  if (!job.reservationGeometry && job.freeLeft && job.freeRight && job.back) {
    roundObservatory(job, hall.h);
    return;
  }
  shellFaces(hall, 'arched', 3.6);
  entrance(hall);
  flatRoof(hall, false);
  const diameter = Math.min(p.w, p.d) * 0.7;
  const rise = Math.min(diameter * 0.35, FLOOR_H - 0.9);
  p.piece('amWallConcrete', drumGeo(), 0, hall.h + 0.1, 0, diameter, 0.7, diameter, 0, 1);
  p.piece('euZinc', domeGeo(), 0, hall.h + 0.8, 0, diameter, rise, diameter, 0, 1);
  p.piece('shopFrame', domeGeo(), 0, hall.h + 0.8, 0, diameter * 0.09, rise + 0.09, diameter + 0.12, 0, 1);
  entrySign(job, Math.min(6, p.w * 0.5), 411);
}

export function memorial({ p, h }: Job): void {
  const side = Math.min(p.w, p.d);
  p.box('euWallGrey', 0, 0.45, 0, p.w, 0.9, p.d);
  p.slab('euWallLime', 0, 1.1, 0, p.w * 0.83, 0.4, p.d * 0.83, 'bottom');
  p.slab('euWallGrey', 0, 1.5, 0, side * 0.45, 0.4, side * 0.45, 'bottom');
  const base = Math.min(4, side * 0.32);
  p.slab('shopWallStone', 0, 2.4, 0, base, 1.4, base, 'bottom');
  p.box('shopFlash', 0, 2.4, base / 2 + 0.03, base * 0.54, 0.54, 0.08);
  p.piece('euWallLime', needleGeo(), 0, 3.1, 0, base * 0.66, h - 3.1, base * 0.66, 0, 1);
}
