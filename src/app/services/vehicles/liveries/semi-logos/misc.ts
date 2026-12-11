import { FAMILY, LogoFn, circle, ellipse, poly, ring, rrect, stroke, text } from './draw';

export const MISC_LOGOS: Record<string, LogoFn> = {
  petrobraco: (c, l, x, y, s) => {
    rrect(c, x - s, y - s * 0.75, 2 * s, 1.5 * s, 8, l.accent);
    rrect(c, x - s * 0.9, y - s * 0.65, 1.8 * s, 1.3 * s, 6, l.bg);
    text(c, 'BR', x - s * 0.3, y + s * 0.05, s * 0.85, l.accent, '900');
    stroke(c, '#f2c79b', s * 0.2, () => { c.moveTo(x + s * 0.3, y + s * 0.45); c.lineTo(x + s * 0.72, y + s * 0.3); c.lineTo(x + s * 0.68, y - s * 0.2); });
    ellipse(c, x + s * 0.5, y + s * 0.25, s * 0.18, s * 0.13, '#f2c79b', -0.4);
    circle(c, x + s * 0.68, y - s * 0.3, s * 0.15, '#f2c79b');
  },
  ipirangou: (c, l, x, y, s) => {
    poly(c, [x, y - s, x + s * 0.9, y, x, y + s, x - s * 0.9, y], l.fg);
    poly(c, [x - s * 0.45, y - s * 0.5, x + s * 0.1, y - s * 0.95, x + s * 0.55, y - s * 0.5, x, y - s * 0.05], '#ffcc00');
    text(c, 'i', x + s * 0.05, y + s * 0.35, s * 0.9, '#ffffff', 'italic 900');
  },
  xeu: (c, l, x, y, s) => {
    const fan = (k: number, fill: string): void => {
      c.fillStyle = fill;
      c.beginPath();
      c.moveTo(x - s * 0.5 * k, y + s * 0.7 * k);
      for (let i = 0; i <= 6; i++) {
        const a = Math.PI * (1.05 + (i / 6) * 0.9);
        const r = s * 0.9 * k;
        c.arc(x + Math.cos(a) * r * 0.82, y + s * 0.15 + Math.sin(a) * r * 0.82, r * 0.22, a - 1.2, a + 1.2);
      }
      c.lineTo(x + s * 0.5 * k, y + s * 0.7 * k);
      c.closePath();
      c.fill();
    };
    fan(1.08, l.fg);
    fan(0.95, '#ffd500');
    rrect(c, x - s * 0.5, y + s * 0.6, s, s * 0.22, 4, l.fg);
    for (let i = -2; i <= 2; i++) stroke(c, l.fg, 4, () => { c.moveTo(x + i * s * 0.08, y + s * 0.55); c.lineTo(x + i * s * 0.32, y - s * 0.45); });
  },
  mobio: (c, l, x, y, s) => {
    text(c, 'M', x - s * 0.3, y + s * 0.05, s * 1.3, l.fg, '900');
    ring(c, x + s * 0.62, y + s * 0.2, s * 0.32, s * 0.16, l.accent);
    rrect(c, x - s, y + s * 0.72, s * 2, s * 0.08, 3, l.fg);
  },
  magaloca: (c, l, x, y, s) => {
    stroke(c, '#ffffff', 8, () => { c.arc(x, y - s * 0.45, s * 0.3, Math.PI, 0); });
    rrect(c, x - s * 0.7, y - s * 0.45, s * 1.4, s * 1.25, 14, '#ffffff');
    const g = c.createLinearGradient(x - s * 0.7, 0, x + s * 0.7, 0);
    for (const [k, col] of [[0, '#ff6b00'], [0.25, '#ffd600'], [0.5, '#2fc65f'], [0.75, '#00b4ff'], [1, '#ff2d78']] as const) g.addColorStop(k, col);
    c.fillStyle = g;
    c.fillRect(x - s * 0.7, y + s * 0.6, s * 1.4, s * 0.2);
    text(c, 'm', x, y + s * 0.1, s * 0.9, l.bg, '900', FAMILY.round);
  },
  amazoff: (c, l, x, y, s) => {
    text(c, 'a', x, y - s * 0.15, s * 1.4, '#ffffff', '700', FAMILY.round);
    stroke(c, l.accent, s * 0.13, () => { c.moveTo(x - s * 0.75, y + s * 0.45); c.quadraticCurveTo(x, y + s * 0.85, x + s * 0.65, y + s * 0.4); });
    poly(c, [x + s * 0.5, y + s * 0.3, x + s * 0.9, y + s * 0.3, x + s * 0.75, y + s * 0.65], l.accent);
    text(c, 'z', x + s * 0.75, y - s * 0.75, s * 0.4, '#9fb3c8', '700');
    text(c, 'z', x + s * 0.95, y - s * 0.95, s * 0.3, '#9fb3c8', '700');
  },
  casasbahiada: (c, l, x, y, s) => {
    poly(c, [x - s, y - s * 0.05, x, y - s * 0.9, x + s, y - s * 0.05], l.accent);
    rrect(c, x - s * 0.75, y - s * 0.1, s * 1.5, s * 0.95, 4, '#ffffff');
    rrect(c, x - s * 0.2, y + s * 0.3, s * 0.4, s * 0.55, 3, l.bg);
    text(c, 'CB', x, y + s * 0.08, s * 0.45, l.bg, '900');
  },
  carrefuro: (c, l, x, y, s) => {
    poly(c, [x - s * 0.1, y - s * 0.9, x - s, y, x - s * 0.1, y + s * 0.9], l.accent);
    poly(c, [x + s * 0.1, y - s * 0.9, x + s, y, x + s * 0.1, y + s * 0.9], l.fg);
    text(c, 'C', x - s * 0.08, y + s * 0.05, s * 1.0, '#ffffff', '900');
  },
  paodeacucar: (c, l, x, y, s) => {
    poly(c, [x - s, y + s * 0.7, x - s * 0.75, y - s * 0.1, x - s * 0.5, y - s * 0.3, x - s * 0.25, y + s * 0.1, x - s * 0.1, y + s * 0.7], l.fg);
    c.fillStyle = l.fg;
    c.beginPath();
    c.moveTo(x - s * 0.2, y + s * 0.7);
    c.bezierCurveTo(x - s * 0.1, y - s * 1.0, x + s * 0.7, y - s * 1.0, x + s, y + s * 0.7);
    c.closePath();
    c.fill();
    stroke(c, '#333333', 3, () => { c.moveTo(x - s * 0.5, y - s * 0.3); c.lineTo(x + s * 0.35, y - s * 0.55); });
    rrect(c, x - s * 0.12, y - s * 0.48, s * 0.18, s * 0.13, 3, '#e53935');
    rrect(c, x - s, y + s * 0.72, s * 2, s * 0.1, 3, '#2a7fd4');
  },
  havaianadas: (c, l, x, y, s) => {
    ellipse(c, x, y + s * 0.05, s * 0.48, s * 0.95, l.fg, 0.35);
    ellipse(c, x, y + s * 0.05, s * 0.4, s * 0.86, '#ffffff', 0.35);
    stroke(c, l.accent, s * 0.14, () => { c.moveTo(x - s * 0.42, y + s * 0.3); c.lineTo(x + s * 0.08, y - s * 0.45); c.lineTo(x + s * 0.45, y + s * 0.15); });
    circle(c, x + s * 0.08, y - s * 0.45, s * 0.09, '#ffd700');
  },
  bancodobrasiu: (c, l, x, y, s) => {
    const half = (sx: number): void => poly(c, [
      x + sx * s * 0.05, y - s * 0.9, x + sx * s * 0.95, y, x + sx * s * 0.05, y + s * 0.9, x + sx * s * 0.05, y + s * 0.45,
      x + sx * s * 0.5, y, x + sx * s * 0.05, y - s * 0.45,
    ], l.fg);
    half(1);
    half(-1);
    poly(c, [x - s * 0.22, y - s * 0.12, x + s * 0.22, y - s * 0.12, x + s * 0.22, y + s * 0.12, x - s * 0.22, y + s * 0.12], l.fg);
  },
  escuro: (c, l, x, y, s) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const b = a + 0.12;
      poly(c, [x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, x + Math.cos(a + 0.06) * s, y + Math.sin(a + 0.06) * s, x + Math.cos(b) * s * 0.55, y + Math.sin(b) * s * 0.55], l.accent);
    }
    circle(c, x, y, s * 0.5, l.accent);
    circle(c, x + s * 0.12, y - s * 0.05, s * 0.48, l.bg);
  },
};
