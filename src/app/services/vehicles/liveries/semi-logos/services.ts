import { FAMILY, LogoFn, circle, ellipse, poly, ring, rrect, stroke, text } from './draw';

/** Varejo, montadoras e serviços. */
export const SERVICES_LOGOS: Record<string, LogoFn> = {
  pontoquente: (c, l, x, y, s) => {
    ellipse(c, x, y + s * 0.2, s * 0.55, s * 0.75, '#111111');
    ellipse(c, x, y + s * 0.3, s * 0.36, s * 0.58, '#ffffff');
    circle(c, x, y - s * 0.55, s * 0.36, '#111111');
    circle(c, x - s * 0.12, y - s * 0.6, s * 0.07, '#ffffff');
    circle(c, x + s * 0.12, y - s * 0.6, s * 0.07, '#ffffff');
    poly(c, [x - s * 0.1, y - s * 0.45, x + s * 0.1, y - s * 0.45, x, y - s * 0.3], '#ff9800');
    for (const [dx, dy] of [[0.55, -0.75], [0.75, -0.45]]) ellipse(c, x + dx * s, y + dy * s, s * 0.06, s * 0.1, '#7fd3ff');
  },
  rennervosa: (c, l, x, y, s) => {
    stroke(c, '#ffffff', 8, () => {
      c.arc(x, y - s * 0.6, s * 0.16, Math.PI, Math.PI * 2.4);
      c.moveTo(x, y - s * 0.44);
      c.lineTo(x, y - s * 0.3);
      c.lineTo(x - s * 0.95, y + s * 0.35);
      c.lineTo(x + s * 0.95, y + s * 0.35);
      c.closePath();
    });
    stroke(c, '#ffffff', 4, () => { c.moveTo(x - s * 0.5, y + s * 0.65); c.lineTo(x - s * 0.3, y + s * 0.5); c.lineTo(x - s * 0.1, y + s * 0.75); c.lineTo(x + s * 0.1, y + s * 0.5); c.lineTo(x + s * 0.3, y + s * 0.75); c.lineTo(x + s * 0.5, y + s * 0.55); });
  },
  riachuela: (c, l, x, y, s) => {
    circle(c, x, y, s * 0.9, l.accent);
    text(c, 'R', x, y + s * 0.05, s * 1.2, '#ffffff', '900', FAMILY.serif);
  },
  leroi: (c, l, x, y, s) => {
    poly(c, [x - s, y + s * 0.7, x, y - s * 0.9, x + s, y + s * 0.7], '#ffffff');
    poly(c, [x - s * 0.72, y + s * 0.55, x, y - s * 0.6, x + s * 0.72, y + s * 0.55], l.bg);
    rrect(c, x - s * 0.18, y + s * 0.1, s * 0.36, s * 0.45, 3, '#ffffff');
  },
  kalungada: (c, l, x, y, s) => {
    c.save();
    c.translate(x, y);
    c.rotate(-Math.PI / 4);
    rrect(c, -s * 0.2, -s * 0.85, s * 0.4, s * 1.35, 3, l.accent);
    rrect(c, -s * 0.2, -s * 1.0, s * 0.4, s * 0.2, 4, '#ff8fb1');
    poly(c, [-s * 0.2, s * 0.5, s * 0.2, s * 0.5, 0, s * 0.95], '#f2d7a0');
    poly(c, [-s * 0.07, s * 0.78, s * 0.07, s * 0.78, 0, s * 0.95], '#222222');
    c.restore();
  },
  sentauro: (c, l, x, y, s) => {
    poly(c, [x - s * 0.5, y + s * 0.9, x - s * 0.3, y - s * 0.2, x - s * 0.1, y - s * 0.65, x + s * 0.4, y - s * 0.95, x + s * 0.85, y - s * 0.55, x + s * 0.75, y - s * 0.35, x + s * 0.35, y - s * 0.45, x + s * 0.25, y, x + s * 0.4, y + s * 0.9], '#ffffff');
    circle(c, x + s * 0.45, y - s * 0.68, s * 0.06, l.bg);
    for (let i = 0; i < 4; i++) poly(c, [x - s * 0.3 - i * s * 0.12, y - s * 0.55 + i * s * 0.25, x - s * 0.15 - i * s * 0.12, y - s * 0.6 + i * s * 0.25, x - s * 0.55 - i * s * 0.12, y - s * 0.2 + i * s * 0.25], '#ffffff');
  },
  xein: (c, l, x, y, s) => {
    stroke(c, l.accent, 8, () => c.arc(x, y - s * 0.4, s * 0.3, Math.PI, 0));
    rrect(c, x - s * 0.7, y - s * 0.4, s * 1.4, s * 1.25, 8, l.accent);
    text(c, 'X', x, y + s * 0.22, s * 0.85, l.bg, '900');
  },
  aliexpresso: (c, l, x, y, s) => {
    for (const dx of [-0.25, 0, 0.25]) stroke(c, '#ffffff', 5, () => { c.moveTo(x + dx * s, y - s * 0.35); c.quadraticCurveTo(x + dx * s + s * 0.15, y - s * 0.6, x + dx * s, y - s * 0.9); });
    poly(c, [x - s * 0.6, y - s * 0.25, x + s * 0.6, y - s * 0.25, x + s * 0.45, y + s * 0.6, x - s * 0.45, y + s * 0.6], '#ffffff');
    stroke(c, '#ffffff', s * 0.1, () => c.arc(x + s * 0.62, y + s * 0.05, s * 0.2, -Math.PI / 2, Math.PI / 2));
    ellipse(c, x, y + s * 0.72, s * 0.85, s * 0.12, l.accent);
    rrect(c, x - s * 0.45, y + s * 0.05, s * 0.9, s * 0.12, 3, l.bg);
  },
  polishopping: (c, l, x, y, s) => {
    stroke(c, l.accent, 5, () => { c.moveTo(x - s * 0.3, y - s * 0.95); c.lineTo(x, y - s * 0.6); c.lineTo(x + s * 0.3, y - s * 0.95); });
    rrect(c, x - s * 0.9, y - s * 0.6, s * 1.8, s * 1.3, 12, l.accent);
    rrect(c, x - s * 0.75, y - s * 0.47, s * 1.5, s * 1.04, 8, l.fg);
    text(c, '!', x, y + s * 0.05, s * 0.9, '#ffffff', '900');
  },
  hyundai: (c, l, x, y, s) => {
    stroke(c, l.accent, s * 0.1, () => c.ellipse(x, y, s * 1.0, s * 0.62, 0, 0, Math.PI * 2));
    text(c, 'H', x, y + s * 0.04, s * 0.95, l.accent, 'italic 900');
  },
  peujo: (c, l, x, y, s) => {
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      poly(c, [x + Math.cos(a - 0.2) * s * 0.5, y + Math.sin(a - 0.2) * s * 0.5, x + Math.cos(a) * s * 0.95, y + Math.sin(a) * s * 0.95, x + Math.cos(a + 0.2) * s * 0.5, y + Math.sin(a + 0.2) * s * 0.5], l.accent);
    }
    circle(c, x, y, s * 0.55, l.accent);
    circle(c, x, y + s * 0.05, s * 0.42, l.bg);
    circle(c, x - s * 0.15, y - s * 0.05, s * 0.06, l.accent);
    circle(c, x + s * 0.15, y - s * 0.05, s * 0.06, l.accent);
    poly(c, [x - s * 0.1, y + s * 0.12, x + s * 0.1, y + s * 0.12, x, y + s * 0.25], l.accent);
    stroke(c, l.accent, 3, () => c.arc(x, y + s * 0.22, s * 0.12, 0.15 * Math.PI, 0.85 * Math.PI));
  },
  mitsubicho: (c, l, x, y, s) => {
    const diamond = (cx: number, cy: number, a: number): void => {
      const ux = Math.cos(a) * s * 0.5;
      const uy = Math.sin(a) * s * 0.5;
      const vx = -Math.sin(a) * s * 0.22;
      const vy = Math.cos(a) * s * 0.22;
      poly(c, [cx, cy, cx + ux / 2 + vx, cy + uy / 2 + vy, cx + ux, cy + uy, cx + ux / 2 - vx, cy + uy / 2 - vy], l.accent);
    };
    diamond(x, y + s * 0.05, -Math.PI / 2);
    diamond(x, y + s * 0.05, Math.PI / 6);
    diamond(x, y + s * 0.05, (5 * Math.PI) / 6);
  },
  jipe: (c, l, x, y, s) => {
    for (const sx of [-1, 1]) {
      circle(c, x + sx * s * 0.75, y, s * 0.24, l.fg);
      circle(c, x + sx * s * 0.75, y, s * 0.15, '#ffe9a8');
    }
    for (let i = 0; i < 7; i++) rrect(c, x - s * 0.47 + i * s * 0.14, y - s * 0.5, s * 0.08, s * 1.0, 4, l.fg);
  },
  iveco: (c, l, x, y, s) => {
    rrect(c, x - s * 0.9, y - s * 0.6, s * 1.8, s * 1.2, s * 0.3, '#ffffff');
    text(c, 'IVC', x, y + s * 0.05, s * 0.75, l.bg, 'italic 900');
  },
  daffo: (c, l, x, y, s) => {
    rrect(c, x - s * 0.95, y - s * 0.5, s * 1.9, s, 8, l.fg);
    rrect(c, x - s * 0.85, y - s * 0.4, s * 1.7, s * 0.8, 6, '#ffffff');
    text(c, 'DF', x, y + s * 0.04, s * 0.7, l.fg, 'italic 900');
    rrect(c, x - s * 0.95, y + s * 0.62, s * 1.9, s * 0.1, 3, l.accent);
  },
  random: (c, l, x, y, s) => {
    const die = (cx: number, cy: number, k: number, rot: number, pips: readonly (readonly [number, number])[]): void => {
      c.save();
      c.translate(cx, cy);
      c.rotate(rot);
      rrect(c, -s * k, -s * k, 2 * s * k, 2 * s * k, s * k * 0.25, '#ffffff');
      for (const [px, py] of pips) circle(c, px * s * k * 0.55, py * s * k * 0.55, s * k * 0.17, l.bg);
      c.restore();
    };
    die(x - s * 0.35, y + s * 0.2, 0.55, -0.25, [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]);
    die(x + s * 0.45, y - s * 0.3, 0.45, 0.35, [[-1, -1], [1, 1], [0, 0]]);
  },
  semparar: (c, l, x, y, s) => {
    poly(c, [x - s * 0.95, y + s * 0.6, x - s * 0.6, y - s * 0.6, x + s * 0.6, y - s * 0.6, x + s * 0.95, y + s * 0.6], l.fg);
    poly(c, [x - s * 0.8, y + s * 0.45, x - s * 0.5, y - s * 0.45, x + s * 0.5, y - s * 0.45, x + s * 0.8, y + s * 0.45], '#9fd3ff');
    rrect(c, x + s * 0.1, y - s * 0.4, s * 0.32, s * 0.22, 4, l.bg);
    text(c, '∞', x - s * 0.2, y + s * 0.1, s * 0.6, l.fg, '900');
  },
  mourada: (c, l, x, y, s) => {
    rrect(c, x - s * 0.9, y - s * 0.5, s * 1.8, s * 1.2, 10, '#ffffff');
    rrect(c, x - s * 0.7, y - s * 0.7, s * 0.3, s * 0.2, 3, '#ffffff');
    rrect(c, x + s * 0.4, y - s * 0.7, s * 0.3, s * 0.2, 3, '#ffffff');
    text(c, '+', x - s * 0.55, y - s * 0.2, s * 0.4, l.bg, '900');
    text(c, '−', x + s * 0.55, y - s * 0.2, s * 0.4, l.bg, '900');
    poly(c, [x + s * 0.1, y - s * 0.35, x - s * 0.25, y + s * 0.15, x - s * 0.02, y + s * 0.15, x - s * 0.15, y + s * 0.6, x + s * 0.25, y + s * 0.0, x + s * 0.02, y + s * 0.0], l.accent);
  },
  vivomorto: (c, l, x, y, s) => {
    circle(c, x, y - s * 0.55, s * 0.24, '#ffffff');
    stroke(c, '#ffffff', s * 0.2, () => {
      c.moveTo(x, y - s * 0.25);
      c.lineTo(x, y + s * 0.3);
      c.moveTo(x - s * 0.7, y - s * 0.45);
      c.quadraticCurveTo(x, y + s * 0.1, x + s * 0.7, y - s * 0.45);
      c.moveTo(x, y + s * 0.3);
      c.lineTo(x - s * 0.4, y + s * 0.85);
      c.moveTo(x, y + s * 0.3);
      c.lineTo(x + s * 0.4, y + s * 0.85);
    });
  },
  timbum: (c, l, x, y, s) => {
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) circle(c, x + (i - 1) * s * 0.55, y + (j - 1) * s * 0.55, s * 0.2, i === 2 && j === 0 ? l.accent : '#ffffff');
  },
  oie: (c, l, x, y, s) => {
    const g = c.createLinearGradient(x - s, y - s, x + s, y + s);
    g.addColorStop(0, '#ff3399');
    g.addColorStop(0.5, '#7b2ff7');
    g.addColorStop(1, '#00c2ff');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x - s * 0.8, y);
    c.bezierCurveTo(x - s * 0.9, y - s * 0.9, x + s * 0.6, y - s * 1.0, x + s * 0.85, y - s * 0.2);
    c.bezierCurveTo(x + s * 1.0, y + s * 0.6, x - s * 0.1, y + s * 1.0, x - s * 0.8, y);
    c.fill();
    text(c, 'oiê', x, y, s * 0.55, '#ffffff', '900', FAMILY.round);
  },
  portoinseguro: (c, l, x, y, s) => {
    poly(c, [x - s * 0.15, y - s * 0.55, x + s * 0.15, y - s * 0.55, x + s * 0.3, y + s * 0.85, x - s * 0.3, y + s * 0.85], '#ffffff');
    for (let i = 0; i < 3; i++) poly(c, [x - s * (0.18 + i * 0.04), y - s * 0.25 + i * s * 0.4, x + s * (0.18 + i * 0.04), y - s * 0.25 + i * s * 0.4, x + s * (0.2 + i * 0.04), y - s * 0.1 + i * s * 0.4, x - s * (0.2 + i * 0.04), y - s * 0.1 + i * s * 0.4], '#e53935');
    rrect(c, x - s * 0.2, y - s * 0.8, s * 0.4, s * 0.25, 4, '#ffe082');
    poly(c, [x + s * 0.2, y - s * 0.75, x + s, y - s * 0.95, x + s, y - s * 0.45, x + s * 0.2, y - s * 0.6], 'rgba(255,224,130,0.6)');
    stroke(c, '#1b1b1b', 3, () => { c.moveTo(x - s * 0.05, y + s * 0.1); c.lineTo(x + s * 0.08, y + s * 0.3); c.lineTo(x - s * 0.04, y + s * 0.45); });
  },
  bradescoisa: (c, l, x, y, s) => {
    stroke(c, '#ffffff', s * 0.14, () => {
      c.moveTo(x - s * 0.75, y + s * 0.05);
      c.quadraticCurveTo(x, y - s * 0.75, x + s * 0.75, y + s * 0.05);
      c.moveTo(x - s * 0.45, y - s * 0.3);
      c.quadraticCurveTo(x, y - s * 1.05, x + s * 0.45, y - s * 0.3);
    });
    rrect(c, x - s * 0.13, y - s * 0.3, s * 0.26, s * 1.05, 4, '#ffffff');
    rrect(c, x - s * 0.55, y + s * 0.7, s * 1.1, s * 0.12, 4, '#ffffff');
  },
  santanderrapa: (c, l, x, y, s) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(x, y - s * 0.95);
    c.bezierCurveTo(x + s * 0.7, y - s * 0.2, x + s * 0.6, y + s * 0.4, x, y + s * 0.5);
    c.bezierCurveTo(x - s * 0.6, y + s * 0.4, x - s * 0.7, y - s * 0.2, x, y - s * 0.95);
    c.fill();
    stroke(c, l.bg, s * 0.1, () => { c.moveTo(x - s * 0.15, y + s * 0.3); c.quadraticCurveTo(x - s * 0.3, y - s * 0.2, x + s * 0.05, y - s * 0.55); });
    rrect(c, x - s * 0.8, y + s * 0.62, s * 1.6, s * 0.14, 4, '#ffffff');
  },
  picpei: (c, l, x, y, s) => {
    rrect(c, x - s * 0.5, y - s * 0.9, s, s * 1.8, s * 0.18, '#ffffff');
    rrect(c, x - s * 0.4, y - s * 0.72, s * 0.8, s * 1.35, 6, l.accent);
    text(c, '$', x, y - s * 0.05, s * 0.8, l.bg, '900');
    circle(c, x, y + s * 0.78, s * 0.07, l.accent);
  },
  ubernada: (c, l, x, y, s) => {
    ring(c, x, y, s * 0.75, s * 0.18, '#ffffff');
    rrect(c, x - s * 0.22, y - s * 0.22, s * 0.44, s * 0.44, 3, '#ffffff');
    rrect(c, x - s * 0.9, y - s * 0.09, s * 0.7, s * 0.18, 2, '#ffffff');
  },
  problemas99: (c, l, x, y, s) => {
    circle(c, x, y, s * 0.92, l.fg);
    text(c, '99', x, y + s * 0.05, s * 0.95, l.bg, '900');
  },
  rapidinho: (c, l, x, y, s) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(x, y - s * 0.05);
    c.bezierCurveTo(x - s * 0.3, y - s * 0.45, x - s * 0.8, y - s * 0.3, x - s * 0.95, y + s * 0.1);
    c.bezierCurveTo(x - s * 0.7, y - s * 0.05, x - s * 0.4, y + s * 0.3, x, y + s * 0.15);
    c.bezierCurveTo(x + s * 0.4, y + s * 0.3, x + s * 0.7, y - s * 0.05, x + s * 0.95, y + s * 0.1);
    c.bezierCurveTo(x + s * 0.8, y - s * 0.3, x + s * 0.3, y - s * 0.45, x, y - s * 0.05);
    c.fill();
  },
};
