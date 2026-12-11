import { FAMILY, LogoFn, circle, ellipse, poly, ring, rrect, star, stroke, text } from './draw';

export const LOGISTICS_LOGOS: Record<string, LogoFn> = {
  corroios: (c, l, x, y, s) => {
    rrect(c, x - s, y - s, 2 * s, 2 * s, s * 0.22, l.fg);
    poly(c, [x - s * 0.75, y - s * 0.6, x - s * 0.05, y - s * 0.6, x + s * 0.45, y - s * 0.05, x - s * 0.05, y - s * 0.05, x - s * 0.45, y - s * 0.4, x - s * 0.75, y - s * 0.4], '#ffd400');
    poly(c, [x + s * 0.75, y + s * 0.6, x + s * 0.05, y + s * 0.6, x - s * 0.45, y + s * 0.05, x + s * 0.05, y + s * 0.05, x + s * 0.45, y + s * 0.4, x + s * 0.75, y + s * 0.4], '#ffd400');
  },
  sedeixa: (c, l, x, y, s) => {
    rrect(c, x - s, y - s * 0.8, 2 * s, 1.6 * s, s * 0.2, l.accent);
    text(c, 'S', x - s * 0.1, y - s * 0.05, s * 1.5, l.bg, 'italic 900');
    poly(c, [x - s * 0.9, y + s * 0.5, x + s * 0.55, y + s * 0.5, x + s * 0.55, y + s * 0.3, x + s * 0.95, y + s * 0.6, x + s * 0.55, y + s * 0.9, x + s * 0.55, y + s * 0.7, x - s * 0.9, y + s * 0.7], l.bg);
  },
  translouca: (c, l, x, y, s) => {
    rrect(c, x - s, y - s * 0.6, s * 1.25, s * 0.95, 6, l.accent);
    poly(c, [x + s * 0.3, y - s * 0.3, x + s * 0.7, y - s * 0.3, x + s, y + s * 0.05, x + s, y + s * 0.35, x + s * 0.3, y + s * 0.35], l.fg);
    poly(c, [x + s * 0.42, y - s * 0.2, x + s * 0.66, y - s * 0.2, x + s * 0.86, y + s * 0.02, x + s * 0.42, y + s * 0.02], '#9fd3ff');
    for (const wx of [-0.65, -0.25, 0.65]) {
      circle(c, x + wx * s, y + s * 0.45, s * 0.2, l.fg);
      circle(c, x + wx * s, y + s * 0.45, s * 0.08, '#bbbbbb');
    }
    stroke(c, l.accent, 8, () => { c.moveTo(x - s * 1.2, y + s * 0.75); c.lineTo(x + s * 1.1, y + s * 0.75); });
  },
  dhell: (c, l, x, y, s) => {
    for (let i = 0; i < 5; i++) {
      const yy = y - s * 0.7 + i * s * 0.33;
      const w = s * (2 - i * 0.18);
      poly(c, [x - s + i * 6, yy, x - s + w + i * 6, yy, x - s + w - 18 + i * 6, yy + s * 0.2, x - s - 18 + i * 6, yy + s * 0.2], l.fg);
    }
  },
  fedeu: (c, l, x, y, s) => {
    rrect(c, x - s, y - s * 0.75, s * 0.95, s * 1.5, 10, l.fg);
    rrect(c, x + s * 0.05, y - s * 0.75, s * 0.95, s * 1.5, 10, l.accent);
    poly(c, [x - s * 0.55, y - s * 0.16, x + s * 0.2, y - s * 0.16, x + s * 0.2, y - s * 0.45, x + s * 0.7, y, x + s * 0.2, y + s * 0.45, x + s * 0.2, y + s * 0.16, x - s * 0.55, y + s * 0.16], '#ffffff');
  },
  upss: (c, l, x, y, s) => {
    const shield = (k: number, fill: string): void => {
      c.fillStyle = fill;
      c.beginPath();
      c.moveTo(x - s * 0.8 * k, y - s * 0.85 * k);
      c.quadraticCurveTo(x, y - s * 1.05 * k, x + s * 0.8 * k, y - s * 0.85 * k);
      c.lineTo(x + s * 0.8 * k, y + s * 0.1 * k);
      c.quadraticCurveTo(x + s * 0.7 * k, y + s * 0.75 * k, x, y + s * k);
      c.quadraticCurveTo(x - s * 0.7 * k, y + s * 0.75 * k, x - s * 0.8 * k, y + s * 0.1 * k);
      c.closePath();
      c.fill();
    };
    shield(1, l.accent);
    shield(0.88, l.bg);
    stroke(c, l.accent, 10, () => { c.moveTo(x - s * 0.7, y - s * 0.55); c.quadraticCurveTo(x, y - s * 0.95, x + s * 0.7, y - s * 0.55); });
    text(c, 'upss', x, y + s * 0.1, s * 0.62, l.accent, '900', FAMILY.round);
  },
  loguei: (c, l, x, y, s) => {
    circle(c, x, y, s, l.accent);
    stroke(c, '#ffffff', s * 0.22, () => {
      c.moveTo(x - s * 0.35, y - s * 0.55);
      c.lineTo(x - s * 0.35, y + s * 0.35);
      c.quadraticCurveTo(x - s * 0.3, y + s * 0.45, x + s * 0.45, y + s * 0.35);
    });
    circle(c, x + s * 0.45, y - s * 0.4, s * 0.14, l.bg);
  },
  jadeu: (c, l, x, y, s) => {
    rrect(c, x - s, y - s, 2 * s, 2 * s, 14, '#ffffff');
    text(c, 'J', x - s * 0.25, y + s * 0.05, s * 1.6, l.bg, 'italic 900');
    poly(c, [x + s * 0.05, y - s * 0.6, x + s * 0.85, y - s * 0.6, x + s * 0.85, y - s * 0.85, x + s * 0.98, y - s * 0.45, x + s * 0.85, y - s * 0.05, x + s * 0.85, y - s * 0.3, x + s * 0.05, y - s * 0.3], l.bg);
  },
  braspressa: (c, l, x, y, s) => {
    poly(c, [x - s * 0.6, y - s * 0.8, x + s, y - s * 0.8, x + s * 0.6, y + s * 0.8, x - s, y + s * 0.8], l.accent);
    text(c, 'B', x, y + s * 0.05, s * 1.35, l.bg, 'italic 900');
    for (let i = 0; i < 3; i++) poly(c, [x - s * 1.25, y - s * 0.4 + i * s * 0.35, x - s * 0.85, y - s * 0.4 + i * s * 0.35, x - s * 0.9, y - s * 0.28 + i * s * 0.35, x - s * 1.3, y - s * 0.28 + i * s * 0.35], l.accent);
  },
  rodonave: (c, l, x, y, s) => {
    for (const [sx, sy] of [[-0.8, -0.7], [0.7, -0.8], [0.9, 0.5], [-0.9, 0.6]]) star(c, x + sx * s, y + sy * s, 9, 4, 4, '#ffffff');
    c.save();
    c.translate(x, y);
    c.rotate(Math.PI / 4);
    poly(c, [0, -s * 0.95, s * 0.28, -s * 0.5, s * 0.28, s * 0.45, -s * 0.28, s * 0.45, -s * 0.28, -s * 0.5], '#ffffff');
    poly(c, [-s * 0.28, s * 0.1, -s * 0.55, s * 0.55, -s * 0.28, s * 0.45], l.accent);
    poly(c, [s * 0.28, s * 0.1, s * 0.55, s * 0.55, s * 0.28, s * 0.45], l.accent);
    circle(c, 0, -s * 0.25, s * 0.13, '#5bc0eb');
    poly(c, [-s * 0.2, s * 0.5, s * 0.2, s * 0.5, 0, s * 0.98], '#ffb000');
    c.restore();
  },
  tntnt: (c, l, x, y, s) => {
    for (const dx of [-0.5, 0, 0.5]) {
      rrect(c, x + dx * s - s * 0.24, y - s * 0.45, s * 0.48, s * 1.3, 10, '#c62828');
      rrect(c, x + dx * s - s * 0.24, y - s * 0.45, s * 0.48, s * 0.12, 4, '#8e1b1b');
    }
    rrect(c, x - s * 0.8, y + s * 0.15, s * 1.6, s * 0.2, 4, l.accent);
    stroke(c, l.accent, 6, () => { c.moveTo(x, y - s * 0.45); c.quadraticCurveTo(x + s * 0.2, y - s * 0.9, x + s * 0.55, y - s * 0.8); });
    star(c, x + s * 0.6, y - s * 0.82, s * 0.28, s * 0.1, 8, '#ffe600');
  },
  totalespera: (c, l, x, y, s) => {
    circle(c, x, y, s, l.accent);
    rrect(c, x - s * 0.5, y - s * 0.72, s, s * 0.12, 4, l.bg);
    rrect(c, x - s * 0.5, y + s * 0.6, s, s * 0.12, 4, l.bg);
    poly(c, [x - s * 0.4, y - s * 0.6, x + s * 0.4, y - s * 0.6, x + s * 0.06, y, x + s * 0.4, y + s * 0.6, x - s * 0.4, y + s * 0.6, x - s * 0.06, y], l.bg);
    poly(c, [x - s * 0.22, y - s * 0.45, x + s * 0.22, y - s * 0.45, x, y - s * 0.12], l.accent);
    poly(c, [x, y + s * 0.2, x + s * 0.3, y + s * 0.55, x - s * 0.3, y + s * 0.55], l.accent);
    ellipse(c, x, y + s * 0.02, 3, s * 0.12, l.accent);
    ring(c, x, y, s * 0.95, 4, l.bg);
  },
};
