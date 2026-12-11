import { FAMILY, LogoFn, circle, ellipse, poly, ring, rrect, star, stroke, text } from './draw';

/** Bebidas, alimentos e casa. */
export const CONSUMER_LOGOS: Record<string, LogoFn> = {
  itaipavia: (c, l, x, y, s) => {
    ellipse(c, x, y, s * 0.75, s, l.accent);
    ellipse(c, x, y, s * 0.64, s * 0.88, l.bg);
    text(c, 'I', x, y + s * 0.08, s * 1.3, l.accent, '700', FAMILY.serif);
    star(c, x, y - s * 0.62, s * 0.16, s * 0.07, 5, l.accent);
  },
  schinfra: (c, l, x, y, s) => {
    rrect(c, x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7, 10, '#ffffff');
    text(c, 'S', x, y - s * 0.05, s * 1.35, l.bg, '900');
    rrect(c, x - s * 0.6, y + s * 0.55, s * 1.2, s * 0.12, 3, l.bg);
  },
  coronha: (c, l, x, y, s) => {
    poly(c, [x - s * 0.8, y + s * 0.5, x - s * 0.9, y - s * 0.35, x - s * 0.45, y + s * 0.05, x, y - s * 0.6, x + s * 0.45, y + s * 0.05, x + s * 0.9, y - s * 0.35, x + s * 0.8, y + s * 0.5], l.fg);
    rrect(c, x - s * 0.82, y + s * 0.55, s * 1.64, s * 0.22, 4, l.fg);
    for (const [dx, dy] of [[-0.9, -0.42], [0, -0.68], [0.9, -0.42]]) circle(c, x + dx * s, y + dy * s, s * 0.11, l.fg);
    circle(c, x, y + s * 0.65, s * 0.07, l.bg);
  },
  jackdaniela: (c, l, x, y, s) => {
    rrect(c, x - s * 0.9, y - s * 0.75, s * 1.8, s * 1.5, 6, '#ffffff');
    rrect(c, x - s * 0.82, y - s * 0.67, s * 1.64, s * 1.34, 4, l.bg);
    text(c, 'Old', x, y - s * 0.35, s * 0.32, '#ffffff', 'italic 400', FAMILY.serif);
    text(c, 'Nº 0', x, y + s * 0.08, s * 0.6, '#ffffff', '700', FAMILY.serif);
    stroke(c, '#ffffff', 2, () => { c.moveTo(x - s * 0.6, y + s * 0.45); c.lineTo(x + s * 0.6, y + s * 0.45); });
  },
  ipioca: (c, l, x, y, s) => {
    rrect(c, x - s * 0.12, y - s, s * 0.24, s * 0.35, 4, '#2e7d32');
    rrect(c, x - s * 0.45, y - s * 0.6, s * 0.9, s * 1.55, s * 0.25, '#c9a36a');
    for (let i = -3; i <= 3; i++) {
      stroke(c, '#7a5a2e', 3, () => { c.moveTo(x - s * 0.45, y - s * 0.3 + i * s * 0.18); c.lineTo(x + s * 0.45, y + s * 0.1 + i * s * 0.18); });
      stroke(c, '#7a5a2e', 3, () => { c.moveTo(x + s * 0.45, y - s * 0.3 + i * s * 0.18); c.lineTo(x - s * 0.45, y + s * 0.1 + i * s * 0.18); });
    }
  },
  cachaca52: (c, l, x, y, s) => {
    circle(c, x, y, s * 0.92, l.fg);
    ring(c, x, y, s * 0.8, 4, '#ffffff');
    text(c, '52', x, y + s * 0.05, s * 0.95, '#ffffff', '900');
  },
  monstro: (c, l, x, y, s) => {
    for (const dx of [-0.5, 0, 0.5]) {
      poly(c, [x + (dx - 0.12) * s, y - s * 0.95, x + (dx + 0.06) * s, y - s * 0.95, x + (dx + 0.02) * s, y - s * 0.2, x + (dx + 0.12) * s, y - s * 0.25, x + (dx + 0.02) * s, y + s * 0.95, x + (dx - 0.05) * s, y + s * 0.15, x + (dx - 0.15) * s, y + s * 0.2], l.fg);
    }
  },
  nescaos: (c, l, x, y, s) => {
    circle(c, x, y, s * 0.9, '#5a2d0c');
    c.save();
    c.beginPath();
    c.arc(x, y, s * 0.9, 0, Math.PI * 2);
    c.clip();
    for (let i = -2; i <= 2; i++) stroke(c, l.fg, s * 0.14, () => { c.moveTo(x - s, y + i * s * 0.4 - s * 0.3); c.quadraticCurveTo(x, y + i * s * 0.4 + s * 0.3, x + s, y + i * s * 0.4 - s * 0.3); });
    c.restore();
    ring(c, x, y, s * 0.9, 6, l.fg);
  },
  bauduvida: (c, l, x, y, s) => {
    rrect(c, x - s * 0.7, y - s * 0.1, s * 1.4, s * 0.95, 6, l.accent);
    c.fillStyle = '#8b4a1c';
    c.beginPath();
    c.ellipse(x, y - s * 0.1, s * 0.78, s * 0.6, 0, Math.PI, 0);
    c.fill();
    for (const [dx, dy] of [[-0.4, -0.3], [0.1, -0.45], [0.4, -0.2], [-0.1, -0.15]]) circle(c, x + dx * s, y + dy * s, s * 0.06, '#3b1d0a');
    text(c, '?', x, y + s * 0.4, s * 0.6, l.bg, '900');
  },
  miojao: (c, l, x, y, s) => {
    stroke(c, '#5d3a1f', 6, () => { c.moveTo(x + s * 0.2, y - s); c.lineTo(x + s * 0.6, y - s * 0.05); c.moveTo(x + s * 0.4, y - s); c.lineTo(x + s * 0.7, y - s * 0.1); });
    for (let i = 0; i < 4; i++) stroke(c, l.accent, 5, () => { c.moveTo(x - s * 0.6, y - s * 0.1 - i * s * 0.12); c.bezierCurveTo(x - s * 0.3, y - s * 0.3 - i * s * 0.12, x, y + s * 0.1 - i * s * 0.12, x + s * 0.6, y - s * 0.1 - i * s * 0.12); });
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.ellipse(x, y, s * 0.9, s * 0.8, 0, 0, Math.PI);
    c.fill();
    rrect(c, x - s * 0.9, y - s * 0.04, s * 1.8, s * 0.1, 3, '#ffffff');
  },
  quibom: (c, l, x, y, s) => {
    c.fillStyle = l.accent;
    c.beginPath();
    c.moveTo(x, y + s * 0.85);
    c.bezierCurveTo(x - s * 1.3, y, x - s * 0.6, y - s * 1.0, x, y - s * 0.4);
    c.bezierCurveTo(x + s * 0.6, y - s * 1.0, x + s * 1.3, y, x, y + s * 0.85);
    c.fill();
    stroke(c, '#ffffff', s * 0.12, () => { c.moveTo(x - s * 0.6, y - s * 0.05); c.quadraticCurveTo(x - s * 0.2, y - s * 0.35, x, y); c.quadraticCurveTo(x + s * 0.2, y + s * 0.35, x + s * 0.6, y); });
  },
  garotao: (c, l, x, y, s) => {
    c.save();
    c.translate(x, y);
    c.rotate(-0.3);
    rrect(c, -s * 0.9, -s * 0.45, s * 1.8, s * 0.9, 6, '#5a2d0c');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) rrect(c, -s * 0.82 + i * s * 0.42, -s * 0.37 + j * s * 0.42, s * 0.36, s * 0.36, 4, '#7a4220');
    rrect(c, s * 0.1, -s * 0.48, s * 0.85, s * 0.96, 4, l.fg);
    text(c, 'G', s * 0.52, 0, s * 0.6, l.bg, '900');
    c.restore();
  },
  lactacao: (c, l, x, y, s) => {
    circle(c, x, y, s * 0.9, l.accent);
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(x, y - s * 0.6);
    c.bezierCurveTo(x + s * 0.55, y + s * 0.1, x + s * 0.4, y + s * 0.6, x, y + s * 0.6);
    c.bezierCurveTo(x - s * 0.4, y + s * 0.6, x - s * 0.55, y + s * 0.1, x, y - s * 0.6);
    c.fill();
    text(c, 'l', x, y + s * 0.2, s * 0.6, l.bg, '900', FAMILY.round);
  },
  hellmaes: (c, l, x, y, s) => {
    rrect(c, x - s * 0.6, y - s * 0.55, s * 1.2, s * 1.45, s * 0.2, '#fffbe6');
    rrect(c, x - s * 0.62, y - s * 0.85, s * 1.24, s * 0.32, 6, l.fg);
    rrect(c, x - s * 0.6, y - s * 0.1, s * 1.2, s * 0.5, 2, l.fg);
    poly(c, [x - s * 0.75, y - s * 0.1, x - s * 0.6, y + s * 0.15, x - s * 0.75, y + s * 0.4], l.fg);
    poly(c, [x + s * 0.75, y - s * 0.1, x + s * 0.6, y + s * 0.15, x + s * 0.75, y + s * 0.4], l.fg);
    star(c, x, y + s * 0.15, s * 0.16, s * 0.07, 5, l.accent);
  },
  elmaxips: (c, l, x, y, s) => {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      poly(c, [x + Math.cos(a - 0.12) * s * 0.55, y + Math.sin(a - 0.12) * s * 0.55, x + Math.cos(a) * s * 0.95, y + Math.sin(a) * s * 0.95, x + Math.cos(a + 0.12) * s * 0.55, y + Math.sin(a + 0.12) * s * 0.55], l.fg);
    }
    circle(c, x, y, s * 0.55, l.fg);
    ellipse(c, x, y, s * 0.35, s * 0.22, '#f5b041', -0.3);
  },
  piracanjuda: (c, l, x, y, s) => {
    rrect(c, x - s * 0.5, y - s * 0.35, s, s * 1.25, 4, '#ffffff');
    poly(c, [x - s * 0.5, y - s * 0.35, x - s * 0.25, y - s * 0.8, x + s * 0.25, y - s * 0.8, x + s * 0.5, y - s * 0.35], '#e6e6e6');
    rrect(c, x - s * 0.1, y - s * 0.95, s * 0.2, s * 0.18, 2, l.accent);
    ellipse(c, x - s * 0.18, y + s * 0.15, s * 0.16, s * 0.12, l.bg);
    ellipse(c, x + s * 0.2, y + s * 0.5, s * 0.12, s * 0.1, l.bg);
    rrect(c, x - s * 0.5, y + s * 0.72, s, s * 0.12, 2, l.accent);
  },
  danonao: (c, l, x, y, s) => {
    poly(c, [x - s * 0.6, y - s * 0.4, x + s * 0.6, y - s * 0.4, x + s * 0.45, y + s * 0.85, x - s * 0.45, y + s * 0.85], l.fg);
    rrect(c, x - s * 0.7, y - s * 0.55, s * 1.4, s * 0.18, 4, l.accent);
    stroke(c, '#c0c0c0', 8, () => { c.moveTo(x + s * 0.1, y - s * 0.5); c.lineTo(x + s * 0.6, y - s * 1.0); });
    ellipse(c, x + s * 0.65, y - s * 1.0, s * 0.12, s * 0.07, '#c0c0c0', -0.8);
  },
  ypepe: (c, l, x, y, s) => {
    rrect(c, x - s * 0.1, y + s * 0.1, s * 0.2, s * 0.8, 4, '#7a4a26');
    for (const [dx, dy, r] of [[0, -0.4, 0.5], [-0.45, -0.1, 0.38], [0.45, -0.1, 0.38], [0, 0.05, 0.4]]) circle(c, x + dx * s, y + dy * s, r * s, '#ffffff');
    for (const [dx, dy] of [[-0.3, -0.35], [0.2, -0.55], [0.35, -0.05], [-0.1, -0.05]]) circle(c, x + dx * s, y + dy * s, s * 0.09, l.accent);
  },
  omomo: (c, l, x, y, s) => {
    circle(c, x, y, s * 0.9, l.accent);
    stroke(c, '#ffffff', s * 0.13, () => {
      for (let a = 0; a < Math.PI * 4; a += 0.2) {
        const r = s * 0.08 + a * s * 0.055;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (a === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
    });
  },
  bombrium: (c, l, x, y, s) => {
    for (let i = 0; i < 14; i++) {
      const a = i * 0.9;
      stroke(c, i % 2 ? '#d0d0d0' : '#9e9e9e', 4, () => c.ellipse(x + Math.cos(a) * s * 0.15, y + Math.sin(a) * s * 0.12, s * 0.75, s * 0.45, a * 0.3, 0, Math.PI * 2));
    }
  },
  tigrao: (c, l, x, y, s) => {
    poly(c, [x - s * 0.75, y - s * 0.45, x - s * 0.55, y - s * 0.95, x - s * 0.25, y - s * 0.6], l.accent);
    poly(c, [x + s * 0.75, y - s * 0.45, x + s * 0.55, y - s * 0.95, x + s * 0.25, y - s * 0.6], l.accent);
    circle(c, x, y, s * 0.78, l.accent);
    for (const sx of [-1, 1]) {
      poly(c, [x + sx * s * 0.78, y - s * 0.15, x + sx * s * 0.35, y - s * 0.05, x + sx * s * 0.78, y + s * 0.05], '#1b1b1b');
      poly(c, [x + sx * s * 0.72, y + s * 0.25, x + sx * s * 0.35, y + s * 0.2, x + sx * s * 0.68, y + s * 0.38], '#1b1b1b');
      circle(c, x + sx * s * 0.28, y - s * 0.2, s * 0.09, '#1b1b1b');
    }
    poly(c, [x - s * 0.1, y - s * 0.75, x + s * 0.1, y - s * 0.75, x, y - s * 0.35], '#1b1b1b');
    ellipse(c, x, y + s * 0.35, s * 0.32, s * 0.24, '#ffffff');
    poly(c, [x - s * 0.1, y + s * 0.12, x + s * 0.1, y + s * 0.12, x, y + s * 0.25], '#1b1b1b');
  },
  sujinil: (c, l, x, y, s) => {
    c.fillStyle = l.fg;
    c.beginPath();
    c.moveTo(x - s * 0.9, y - s * 0.7);
    c.lineTo(x + s * 0.9, y - s * 0.7);
    c.lineTo(x + s * 0.9, y - s * 0.1);
    for (const [dx, len] of [[0.7, 0.55], [0.35, 0.95], [0, 0.4], [-0.35, 0.8], [-0.7, 0.3]]) {
      c.lineTo(x + (dx + 0.1) * s, y - s * 0.1);
      c.arc(x + dx * s, y - s * 0.1 + len * s, s * 0.1, 0, Math.PI);
      c.lineTo(x + (dx - 0.1) * s, y - s * 0.1);
    }
    c.lineTo(x - s * 0.9, y - s * 0.1);
    c.closePath();
    c.fill();
    rrect(c, x - s * 0.9, y - s * 0.85, s * 1.8, s * 0.18, 4, l.accent);
  },
};
