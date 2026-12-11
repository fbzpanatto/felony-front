import { FAMILY, LogoFn, circle, ellipse, poly, ring, rrect, star, stroke, text } from './draw';

function bull(c: CanvasRenderingContext2D, x: number, y: number, s: number, dir: number, fill: string): void {
  ellipse(c, x, y, s * 0.42, s * 0.2, fill, dir * 0.25);
  ellipse(c, x + dir * s * 0.4, y + s * 0.02, s * 0.16, s * 0.13, fill);
  poly(c, [x + dir * s * 0.45, y - s * 0.08, x + dir * s * 0.62, y - s * 0.28, x + dir * s * 0.5, y - s * 0.02], '#fff3c4');
  for (const lx of [-0.25, -0.05, 0.15, 0.3]) poly(c, [x + lx * s, y + s * 0.1, x + (lx + 0.07) * s, y + s * 0.1, x + (lx + 0.02 + dir * 0.05) * s, y + s * 0.38, x + (lx - 0.03 + dir * 0.05) * s, y + s * 0.38], fill);
  stroke(c, fill, 5, () => { c.moveTo(x - dir * s * 0.4, y - s * 0.05); c.quadraticCurveTo(x - dir * s * 0.6, y - s * 0.3, x - dir * s * 0.55, y - s * 0.4); });
}

export const FOOD_LOGOS: Record<string, LogoFn> = {
  guarana: (c, l, x, y, s) => {
    ellipse(c, x - s * 0.55, y - s * 0.55, s * 0.45, s * 0.18, '#7ac143', -0.7);
    ellipse(c, x + s * 0.55, y - s * 0.55, s * 0.45, s * 0.18, '#7ac143', 0.7);
    circle(c, x, y + s * 0.1, s * 0.82, l.accent);
    ellipse(c, x, y + s * 0.15, s * 0.5, s * 0.42, '#ffffff');
    circle(c, x, y + s * 0.18, s * 0.27, '#111111');
    circle(c, x - s * 0.08, y + s * 0.08, s * 0.07, '#ffffff');
  },
  pepsiu: (c, l, x, y, s) => {
    circle(c, x, y, s, '#ffffff');
    c.save();
    c.beginPath();
    c.arc(x, y, s * 0.92, 0, Math.PI * 2);
    c.clip();
    c.fillStyle = l.accent;
    c.beginPath();
    c.moveTo(x - s, y - s);
    c.lineTo(x + s, y - s);
    c.lineTo(x + s, y - s * 0.3);
    c.bezierCurveTo(x + s * 0.3, y - s * 0.05, x - s * 0.3, y - s * 0.45, x - s, y - s * 0.05);
    c.closePath();
    c.fill();
    c.fillStyle = l.bg;
    c.beginPath();
    c.moveTo(x - s, y + s);
    c.lineTo(x + s, y + s);
    c.lineTo(x + s, y + s * 0.05);
    c.bezierCurveTo(x + s * 0.3, y + s * 0.35, x - s * 0.3, y - s * 0.05, x - s, y + s * 0.3);
    c.closePath();
    c.fill();
    c.restore();
  },
  nestre: (c, l, x, y, s) => {
    for (const [bx, by, open] of [[-0.45, 0.05, true], [0, -0.05, true], [0.45, 0.05, true]] as const) {
      circle(c, x + bx * s, y + by * s, s * 0.2, '#8d6e4f');
      poly(c, [x + bx * s - s * 0.08, y + (by - 0.2) * s, x + bx * s + s * 0.08, y + (by - 0.2) * s, x + bx * s, y + (by - (open ? 0.42 : 0.3)) * s], '#f2a33a');
    }
    c.fillStyle = l.fg;
    c.beginPath();
    c.moveTo(x - s, y + s * 0.15);
    c.quadraticCurveTo(x, y + s * 1.15, x + s, y + s * 0.15);
    c.closePath();
    c.fill();
    for (let i = 0; i < 6; i++) stroke(c, '#b08b62', 3, () => { c.moveTo(x - s * 0.9 + i * s * 0.3, y + s * 0.2); c.lineTo(x - s * 0.6 + i * s * 0.25, y + s * 0.55); });
    ellipse(c, x + s * 0.8, y - s * 0.5, s * 0.3, s * 0.17, l.fg, -0.2);
    circle(c, x + s * 0.55, y - s * 0.62, s * 0.13, l.fg);
    poly(c, [x + s * 0.42, y - s * 0.62, x + s * 0.25, y - s * 0.55, x + s * 0.43, y - s * 0.56], '#f2a33a');
  },
  sadiada: (c, l, x, y, s) => {
    ring(c, x, y, s * 0.92, 8, '#ffffff');
    text(c, 'S', x, y + s * 0.08, s * 1.7, '#ffffff', 'italic 700', FAMILY.script);
    ellipse(c, x + s * 0.55, y - s * 0.55, s * 0.18, s * 0.12, '#ffffff');
    rrect(c, x + s * 0.4, y - s * 0.52, s * 0.3, s * 0.12, 3, '#ffffff');
  },
  perdidao: (c, l, x, y, s) => {
    ellipse(c, x - s * 0.1, y + s * 0.15, s * 0.6, s * 0.38, l.accent);
    circle(c, x + s * 0.45, y - s * 0.3, s * 0.24, l.accent);
    poly(c, [x + s * 0.65, y - s * 0.33, x + s * 0.92, y - s * 0.25, x + s * 0.65, y - s * 0.2], '#e94e1b');
    circle(c, x + s * 0.5, y - s * 0.35, s * 0.05, l.bg);
    poly(c, [x - s * 0.6, y + s * 0.05, x - s * 1.0, y - s * 0.3, x - s * 0.8, y + s * 0.25], l.accent);
    text(c, '?', x - s * 0.55, y - s * 0.6, s * 0.7, '#ffffff', '900');
  },
  heinekenga: (c, l, x, y, s) => {
    ellipse(c, x, y, s * 1.05, s * 0.8, '#ffffff');
    ellipse(c, x, y, s * 0.95, s * 0.7, l.bg);
    star(c, x, y + s * 0.04, s * 0.62, s * 0.25, 5, '#ffffff');
    star(c, x, y + s * 0.04, s * 0.5, s * 0.2, 5, l.accent);
  },
  brama: (c, l, x, y, s) => {
    ellipse(c, x, y, s * 0.82, s, l.accent);
    ellipse(c, x, y, s * 0.7, s * 0.88, l.bg);
    text(c, 'B', x, y + s * 0.08, s * 1.2, l.accent, '700', FAMILY.serif);
    poly(c, [x - s * 0.95, y - s * 0.2, x + s * 0.95, y - s * 0.2, x + s * 0.8, y, x + s * 0.95, y + s * 0.2, x - s * 0.95, y + s * 0.2, x - s * 0.8, y], l.accent);
    text(c, 'Nº 2', x, y + s * 0.01, s * 0.3, l.bg, '900', FAMILY.serif);
  },
  eskol: (c, l, x, y, s) => {
    stroke(c, l.accent, s * 0.2, () => {
      c.moveTo(x + s * 0.7, y - s * 0.35);
      c.lineTo(x + s * 0.7, y + s * 0.7);
      c.lineTo(x - s * 0.7, y + s * 0.7);
      c.lineTo(x - s * 0.7, y - s * 0.7);
      c.lineTo(x + s * 0.25, y - s * 0.7);
    });
    poly(c, [x + s * 0.2, y - s * 1.0, x + s * 0.7, y - s * 0.7, x + s * 0.2, y - s * 0.4], l.accent);
  },
  redboi: (c, l, x, y, s) => {
    circle(c, x, y - s * 0.05, s * 0.5, l.accent);
    bull(c, x - s * 0.55, y + s * 0.3, s, 1, '#d4001a');
    bull(c, x + s * 0.55, y + s * 0.3, s, -1, '#d4001a');
  },
  mcdonaldo: (c, l, x, y, s) => {
    stroke(c, l.accent, s * 0.24, () => {
      c.moveTo(x - s * 0.95, y + s * 0.85);
      c.bezierCurveTo(x - s * 0.95, y - s * 1.2, x - s * 0.05, y - s * 1.2, x, y + s * 0.4);
      c.bezierCurveTo(x + s * 0.05, y - s * 1.2, x + s * 0.95, y - s * 1.2, x + s * 0.95, y + s * 0.85);
    });
  },
  burguerkingo: (c, l, x, y, s) => {
    stroke(c, '#1e73be', s * 0.16, () => c.ellipse(x, y, s * 0.98, s * 0.72, -0.35, 0, Math.PI * 2));
    c.fillStyle = '#f5a623';
    c.beginPath();
    c.ellipse(x, y - s * 0.1, s * 0.82, s * 0.5, 0, Math.PI, 0);
    c.fill();
    rrect(c, x - s * 0.78, y - s * 0.08, s * 1.56, s * 0.16, 6, l.accent);
    c.fillStyle = '#f5a623';
    c.beginPath();
    c.ellipse(x, y + s * 0.12, s * 0.8, s * 0.32, 0, 0, Math.PI);
    c.fill();
    text(c, 'KINGO', x, y - s * 0.32, s * 0.36, l.fg, '900', FAMILY.round);
  },
  ifome: (c, l, x, y, s) => {
    rrect(c, x - s * 0.95, y - s * 0.8, s * 1.9, s * 1.45, s * 0.35, '#ffffff');
    poly(c, [x - s * 0.4, y + s * 0.6, x - s * 0.1, y + s * 0.6, x - s * 0.55, y + s * 1.0], '#ffffff');
    text(c, 'i', x - s * 0.4, y - s * 0.1, s * 1.0, l.bg, '900', FAMILY.round);
    stroke(c, l.bg, s * 0.12, () => {
      c.moveTo(x + s * 0.15, y - s * 0.5); c.lineTo(x + s * 0.15, y + s * 0.35);
      c.moveTo(x + s * 0.02, y - s * 0.5); c.lineTo(x + s * 0.02, y - s * 0.15);
      c.moveTo(x + s * 0.28, y - s * 0.5); c.lineTo(x + s * 0.28, y - s * 0.15);
      c.moveTo(x + s * 0.55, y - s * 0.5); c.quadraticCurveTo(x + s * 0.75, y - s * 0.2, x + s * 0.55, y - s * 0.05); c.lineTo(x + s * 0.55, y + s * 0.35);
    });
  },
};
