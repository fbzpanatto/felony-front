import { FAMILY, LogoFn, circle, ellipse, poly, ring, rrect, star, stroke, text } from './draw';

export const AUTO_LOGOS: Record<string, LogoFn> = {
  volksvagui: (c, l, x, y, s) => {
    circle(c, x, y, s, '#ffffff');
    circle(c, x, y, s * 0.86, l.bg);
    stroke(c, '#ffffff', s * 0.13, () => {
      c.moveTo(x - s * 0.42, y - s * 0.7);
      c.lineTo(x, y + s * 0.05);
      c.lineTo(x + s * 0.42, y - s * 0.7);
    });
    text(c, 'G', x, y + s * 0.45, s * 0.7, '#ffffff', '900');
  },
  fiasco: (c, l, x, y, s) => {
    rrect(c, x - s, y - s * 0.8, 2 * s, 1.6 * s, s * 0.25, '#d9d9d9');
    rrect(c, x - s * 0.88, y - s * 0.68, 1.76 * s, 1.36 * s, s * 0.18, '#7a0019');
    for (let i = 0; i < 4; i++) {
      const bx = x - s * 0.62 + i * s * 0.38;
      poly(c, [bx + s * 0.18, y - s * 0.5, bx + s * 0.32, y - s * 0.5, bx + s * 0.08, y + s * 0.5, bx - s * 0.06, y + s * 0.5], '#ffffff');
    }
  },
  pirellada: (c, l, x, y, s) => {
    text(c, 'P', x - s * 0.45, y + s * 0.1, s * 1.9, l.fg, 'italic 900');
    poly(c, [x - s * 0.55, y - s * 0.78, x + s * 1.25, y - s * 0.78, x + s * 1.2, y - s * 0.56, x - s * 0.6, y - s * 0.56], l.fg);
    rrect(c, x - s * 0.9, y + s * 0.75, s * 2.1, s * 0.14, 4, l.accent);
  },
  mercades: (c, l, x, y, s) => {
    ring(c, x, y, s * 0.88, s * 0.12, l.accent);
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + (i * 2 * Math.PI) / 3;
      const b = a + Math.PI / 2;
      poly(c, [x + Math.cos(a) * s * 0.82, y + Math.sin(a) * s * 0.82, x + Math.cos(b) * s * 0.12, y + Math.sin(b) * s * 0.12, x - Math.cos(b) * s * 0.12, y - Math.sin(b) * s * 0.12], l.accent);
    }
    ellipse(c, x - s * 0.18, y - s * 0.86, s * 0.22, s * 0.09, '#3caa3c', -0.5);
    ellipse(c, x + s * 0.18, y - s * 0.86, s * 0.22, s * 0.09, '#3caa3c', 0.5);
  },
  vorvo: (c, l, x, y, s) => {
    ring(c, x - s * 0.08, y + s * 0.08, s * 0.7, s * 0.16, l.accent);
    stroke(c, l.accent, s * 0.16, () => { c.moveTo(x + s * 0.35, y - s * 0.35); c.lineTo(x + s * 0.82, y - s * 0.82); });
    poly(c, [x + s * 0.98, y - s * 0.98, x + s * 0.42, y - s * 0.9, x + s * 0.9, y - s * 0.42], l.accent);
    poly(c, [x - s * 1.05, y + s * 0.05, x + s * 0.9, y - s * 0.35, x + s * 0.92, y - s * 0.18, x - s * 1.02, y + s * 0.22], '#3a6ea5');
  },
  toyotada: (c, l, x, y, s) => {
    const e = (rx: number, ry: number, cy: number, w: number): void => {
      c.strokeStyle = '#ffffff';
      c.lineWidth = w;
      c.beginPath();
      c.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
      c.stroke();
    };
    e(s * 0.95, s * 0.62, y, s * 0.12);
    e(s * 0.22, s * 0.55, y + s * 0.02, s * 0.11);
    e(s * 0.6, s * 0.24, y - s * 0.28, s * 0.11);
  },
  chevrole: (c, l, x, y, s) => {
    const cross = (k: number, fill: string): void => poly(c, [
      x - s * 1.05 * k, y - s * 0.12 * k, x - s * 0.32 * k, y - s * 0.12 * k, x - s * 0.22 * k, y - s * 0.5 * k,
      x + s * 0.42 * k, y - s * 0.5 * k, x + s * 0.32 * k, y - s * 0.12 * k, x + s * 1.05 * k, y - s * 0.12 * k,
      x + s * 0.95 * k, y + s * 0.3 * k, x + s * 0.22 * k, y + s * 0.3 * k, x + s * 0.12 * k, y + s * 0.68 * k,
      x - s * 0.52 * k, y + s * 0.68 * k, x - s * 0.42 * k, y + s * 0.3 * k, x - s * 1.15 * k, y + s * 0.3 * k,
    ], fill);
    cross(1, '#c9c9c9');
    cross(0.8, l.accent);
  },
  forde: (c, l, x, y, s) => {
    ellipse(c, x, y, s * 1.15, s * 0.62, '#c9ced6');
    ellipse(c, x, y, s * 1.05, s * 0.53, l.accent);
    text(c, 'Forde', x, y + s * 0.04, s * 0.62, '#ffffff', 'italic 700', FAMILY.script);
  },
  renold: (c, l, x, y, s) => {
    const diamond = (k: number): void => stroke(c, l.accent, s * 0.12, () => {
      c.moveTo(x, y - s * k);
      c.lineTo(x + s * 0.6 * k, y);
      c.lineTo(x, y + s * k);
      c.lineTo(x - s * 0.6 * k, y);
      c.closePath();
    });
    diamond(1);
    diamond(0.55);
  },
  escandala: (c, l, x, y, s) => {
    circle(c, x, y + s * 0.15, s * 0.82, '#ffffff');
    circle(c, x, y + s * 0.15, s * 0.7, l.bg);
    poly(c, [x - s * 0.35, y + s * 0.6, x - s * 0.3, y - s * 0.1, x - s * 0.05, y - s * 0.38, x + s * 0.35, y - s * 0.35, x + s * 0.5, y - s * 0.12, x + s * 0.22, y - s * 0.1, x + s * 0.15, y + s * 0.1, x + s * 0.3, y + s * 0.6], l.accent);
    circle(c, x + s * 0.1, y - s * 0.2, s * 0.05, '#ffffff');
    poly(c, [x - s * 0.45, y - s * 0.72, x - s * 0.3, y - s * 1.0, x - s * 0.15, y - s * 0.8, x, y - s * 1.05, x + s * 0.15, y - s * 0.8, x + s * 0.3, y - s * 1.0, x + s * 0.45, y - s * 0.72], '#f2c14e');
  },
  michelao: (c, l, x, y, s) => {
    const tire = (cy: number, rx: number, ry: number): void => {
      ellipse(c, x, cy, rx, ry, '#ffffff');
      c.strokeStyle = '#9aa7b8';
      c.lineWidth = 3;
      c.beginPath();
      c.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
      c.stroke();
    };
    tire(y + s * 0.75, s * 0.5, s * 0.17);
    tire(y + s * 0.47, s * 0.58, s * 0.19);
    tire(y + s * 0.15, s * 0.55, s * 0.18);
    ellipse(c, x - s * 0.62, y + s * 0.1, s * 0.28, s * 0.12, '#ffffff', -0.6);
    ellipse(c, x + s * 0.62, y + s * 0.1, s * 0.28, s * 0.12, '#ffffff', 0.6);
    tire(y - s * 0.4, s * 0.38, s * 0.34);
    circle(c, x - s * 0.13, y - s * 0.45, s * 0.05, '#222222');
    circle(c, x + s * 0.13, y - s * 0.45, s * 0.05, '#222222');
    stroke(c, '#222222', 4, () => c.arc(x, y - s * 0.38, s * 0.16, 0.2 * Math.PI, 0.8 * Math.PI));
  },
  goodyeah: (c, l, x, y, s) => {
    rrect(c, x - s * 0.55, y - s * 0.45, s * 0.42, s * 0.95, 10, l.fg);
    ellipse(c, x - s * 0.05, y + s * 0.6, s * 0.75, s * 0.24, l.fg);
    rrect(c, x - s * 0.82, y + s * 0.64, s * 1.5, s * 0.12, 4, l.bg);
    for (let i = 0; i < 4; i++) {
      const fy = y - s * 0.35 + i * s * 0.2;
      poly(c, [x - s * 0.15, fy, x + s * (0.95 - i * 0.1), fy - s * (0.55 - i * 0.05), x + s * (0.8 - i * 0.1), fy - s * 0.25, x - s * 0.15, fy + s * 0.12], l.fg);
    }
  },
  hondaqui: (c, l, x, y, s) => {
    stroke(c, '#ffffff', s * 0.1, () => {
      c.moveTo(x - s * 0.95, y - s * 0.75);
      c.lineTo(x + s * 0.95, y - s * 0.75);
      c.lineTo(x + s * 0.75, y + s * 0.8);
      c.lineTo(x - s * 0.75, y + s * 0.8);
      c.closePath();
    });
    poly(c, [x - s * 0.62, y - s * 0.55, x - s * 0.36, y - s * 0.55, x - s * 0.3, y + s * 0.6, x - s * 0.5, y + s * 0.6], '#ffffff');
    poly(c, [x + s * 0.62, y - s * 0.55, x + s * 0.36, y - s * 0.55, x + s * 0.3, y + s * 0.6, x + s * 0.5, y + s * 0.6], '#ffffff');
    poly(c, [x - s * 0.36, y - s * 0.12, x + s * 0.36, y - s * 0.12, x + s * 0.34, y + s * 0.1, x - s * 0.34, y + s * 0.1], '#ffffff');
  },
  bostch: (c, l, x, y, s) => {
    ring(c, x, y, s * 0.85, s * 0.14, l.fg);
    rrect(c, x - s * 0.55, y - s * 0.07, s * 1.1, s * 0.14, 3, l.fg);
    stroke(c, l.fg, s * 0.14, () => {
      c.moveTo(x - s * 0.4, y - s * 0.55);
      c.quadraticCurveTo(x - s * 0.62, y, x - s * 0.4, y + s * 0.55);
      c.moveTo(x + s * 0.4, y - s * 0.55);
      c.quadraticCurveTo(x + s * 0.62, y, x + s * 0.4, y + s * 0.55);
    });
  },
};
