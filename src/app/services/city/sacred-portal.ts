import { Faces, cached } from './building-kit';
import { GROUND_H, type Job } from './facade-core';
import { SIDEWALK_H } from '../../models/city-levels';

type Portal = 'round' | 'pointed' | 'timber';

export function sacredRose(job: Job, y: number, diameter: number, glow = false): void {
  const { p } = job;
  const front = p.d / 2;
  const stonework = cached('sacred-rose-tracery', () => {
    const f = new Faces();
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, b = a + Math.PI / 6;
      const x = Math.cos(a), z = Math.sin(a), ex = Math.cos(b), ez = Math.sin(b);
      f.poly([[x * 0.44, z * 0.44, 0], [x * 0.5, z * 0.5, 0], [ex * 0.5, ez * 0.5, 0], [ex * 0.44, ez * 0.44, 0]]);
      if (i % 2 === 0) f.poly([[z * 0.015, -x * 0.015, 0], [x * 0.445 + z * 0.015, z * 0.445 - x * 0.015, 0],
        [x * 0.445 - z * 0.015, z * 0.445 + x * 0.015, 0], [-z * 0.015, x * 0.015, 0]]);
    }
    return f.build();
  });
  const glazing = cached('sacred-rose-glass', () => {
    const f = new Faces();
    f.poly(Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6) * 0.46, Math.sin(i * Math.PI / 6) * 0.46, 0] as const));
    return f.build();
  });
  p.piece('shopSkylight', glazing, 0, y, front + 0.055, diameter, diameter, 1, 0, 1);
  if (glow) p.piece('windowGlow', glazing, 0, y, front + 0.079, diameter * 0.94, diameter * 0.94, 1, 0, 1);
  p.piece(job.trim, stonework, 0, y, front + 0.105, diameter, diameter, 1, 0, 1);
}

export function sacredPortal(job: Job, kind: Portal, front = job.p.d / 2): void {
  const { p } = job;
  const width = Math.min(p.w * 0.25, kind === 'timber' ? 4.8 : 3.8);
  const reveal = kind === 'timber' ? 0.34 : 0.48;
  const section = kind === 'round' ? [[-0.5, 2.31], [-0.36, 2.86], [0, 3.10], [0.36, 2.86], [0.5, 2.31]]
    : kind === 'pointed' ? [[-0.5, 2.26], [-0.29, 2.81], [0, 3.28], [0.29, 2.81], [0.5, 2.26]]
      : [[-0.5, 2.78], [0, 2.78], [0.5, 2.78]];
  const opening = width / p.w;
  const wall = cached(`sacred-portal-wall-${kind}-${opening}`, () => {
    const f = new Faces();
    const wing = (l: number, r: number): void => f.poly([[l, 0, 0], [r, 0, 0], [r, GROUND_H, 0], [l, GROUND_H, 0]]);
    wing(-0.5, -opening / 2);
    wing(opening / 2, 0.5);
    for (let i = 1; i < section.length; i++) {
      const [a, lo] = section[i - 1], [b, hi] = section[i];
      f.poly([[a * opening, lo, 0], [b * opening, hi, 0], [b * opening, GROUND_H, 0], [a * opening, GROUND_H, 0]]);
    }
    return f.build();
  });
  const surround = cached(`sacred-portal-surround-${kind}`, () => {
    const f = new Faces();
    const lip = 0.028;
    for (let i = 1; i < section.length; i++) {
      const [a, lo] = section[i - 1], [b, hi] = section[i];
      f.poly([[a, lo, 0], [a, lo, -reveal], [b, hi, -reveal], [b, hi, 0]]);
      f.poly([[a, lo, lip], [b, hi, lip], [b * 1.18, hi + 0.18, lip], [a * 1.18, lo + 0.18, lip]]);
    }
    const head = section[0][1];
    for (const side of [-1, 1]) {
      const x = side * 0.5, out = side * 0.59;
      const revealFace = [[x, 0, 0], [x, 0, -reveal], [x, head, -reveal], [x, head, 0]] as const;
      const jamb = [[out, 0, lip], [x, 0, lip], [x, head, lip], [out, head + 0.18, lip]] as const;
      f.poly(side < 0 ? revealFace : [...revealFace].reverse());
      f.poly(side < 0 ? jamb : [...jamb].reverse());
    }
    f.poly([[-0.5, SIDEWALK_H, 0], [0.5, SIDEWALK_H, 0], [0.5, SIDEWALK_H, -reveal], [-0.5, SIDEWALK_H, -reveal]]);
    return f.build();
  });
  const door = cached(`sacred-portal-door-${kind}`, () => {
    const f = new Faces();
    for (let i = 1; i < section.length; i++) {
      const [x, lo] = section[i - 1], [z, hi] = section[i];
      const a = x === 0 ? 0.006 : x, b = z === 0 ? -0.006 : z;
      f.poly([[a, SIDEWALK_H, 0], [b, SIDEWALK_H, 0], [b, hi, 0], [a, lo, 0]]);
      const rail = kind === 'timber' ? 1.78 : 1.14;
      f.poly([[a, rail, 0.024], [b, rail, 0.024], [b, rail + 0.08, 0.024], [a, rail + 0.08, 0.024]]);
    }
    return f.build();
  });
  p.piece(job.wall, wall, 0, 0, front, p.w, 1, 1, 0, 1);
  p.piece(kind === 'timber' ? 'houseTrimWood' : job.trim, surround, 0, 0, front, width, 1, 1, 0, 1);
  p.piece('houseDoor', door, 0, 0, front - reveal, width, 1, 1, 0, 1);
}
