import { drawBullHorns, drawMercadoLivreLogo } from '../emblems';
import { FAMILY, LogoFn, circle, ellipse, poly, rrect, stroke, text } from './draw';

/** As marcas que já rodavam no caminhão pequeno, agora com logo próprio. */
export const TRUCK_BRAND_LOGOS: Record<string, LogoFn> = {
  sprunk: (c, l, x, y, s) => {
    rrect(c, x - s * 0.45, y - s * 0.85, s * 0.9, s * 1.7, s * 0.18, '#7ddc6f');
    rrect(c, x - s * 0.4, y - s * 0.95, s * 0.8, s * 0.14, 6, '#d9d9d9');
    circle(c, x, y + s * 0.1, s * 0.38, l.fg);
    circle(c, x, y + s * 0.1, s * 0.3, '#f8ffb0');
    for (let i = 0; i < 6; i++) stroke(c, l.fg, 3, () => { c.moveTo(x, y + s * 0.1); c.lineTo(x + Math.cos(i * Math.PI / 3) * s * 0.3, y + s * 0.1 + Math.sin(i * Math.PI / 3) * s * 0.3); });
  },
  ecola: (c, l, x, y, s) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.moveTo(x - s * 0.12, y - s * 0.95);
    c.lineTo(x + s * 0.12, y - s * 0.95);
    c.bezierCurveTo(x + s * 0.14, y - s * 0.5, x + s * 0.4, y - s * 0.4, x + s * 0.32, y);
    c.bezierCurveTo(x + s * 0.25, y + s * 0.3, x + s * 0.42, y + s * 0.5, x + s * 0.36, y + s * 0.95);
    c.lineTo(x - s * 0.36, y + s * 0.95);
    c.bezierCurveTo(x - s * 0.42, y + s * 0.5, x - s * 0.25, y + s * 0.3, x - s * 0.32, y);
    c.bezierCurveTo(x - s * 0.4, y - s * 0.4, x - s * 0.14, y - s * 0.5, x - s * 0.12, y - s * 0.95);
    c.fill();
    text(c, 'e', x, y + s * 0.45, s * 0.5, l.bg, '700', FAMILY.script);
  },
  gopostal: (c, l, x, y, s) => {
    rrect(c, x - s * 0.8, y - s * 0.5, s * 1.6, s * 1.05, 8, l.fg);
    stroke(c, '#ffffff', 7, () => { c.moveTo(x - s * 0.8, y - s * 0.5); c.lineTo(x, y + s * 0.1); c.lineTo(x + s * 0.8, y - s * 0.5); });
    for (let i = 0; i < 3; i++) rrect(c, x - s * 1.2, y - s * 0.3 + i * s * 0.3, s * 0.32, s * 0.1, 3, l.accent);
  },
  logger: (c, l, x, y, s) => {
    rrect(c, x - s * 0.95, y - s * 0.35, s * 1.5, s * 0.7, 4, '#8d5a34');
    for (let i = 0; i < 3; i++) stroke(c, '#5d3a1f', 3, () => { c.moveTo(x - s * 0.9, y - s * 0.15 + i * s * 0.17); c.lineTo(x + s * 0.5, y - s * 0.15 + i * s * 0.17); });
    ellipse(c, x + s * 0.55, y, s * 0.38, s * 0.38, '#d9a66b');
    for (const r of [0.28, 0.18, 0.08]) stroke(c, '#8d5a34', 3, () => c.arc(x + s * 0.55, y, s * r, 0, Math.PI * 2));
  },
  friboi: (c, l, x, y, s) => drawBullHorns(c, x, y, s / 100),
  mercadosolto: (c, l, x, y, s) => drawMercadoLivreLogo(c, x, y, s * 0.8),
  jamaicanas: (c, l, x, y, s) => {
    rrect(c, x - s * 0.85, y - s * 0.85, s * 1.7, s * 1.7, s * 0.3, '#ffffff');
    text(c, 'J', x, y + s * 0.05, s * 1.4, l.bg, '900');
    text(c, '%', x + s * 0.55, y - s * 0.5, s * 0.45, l.bg, '900');
  },
  ambreja: (c, l, x, y, s) => {
    rrect(c, x - s * 0.55, y - s * 0.45, s * 0.95, s * 1.3, 10, '#ffd34d');
    stroke(c, '#ffffff', s * 0.14, () => c.arc(x + s * 0.45, y + s * 0.15, s * 0.3, -Math.PI / 2, Math.PI / 2));
    for (const [dx, r] of [[-0.4, 0.25], [-0.1, 0.3], [0.2, 0.26]]) circle(c, x + dx * s, y - s * 0.5, r * s, '#ffffff');
    for (let i = 0; i < 3; i++) circle(c, x - s * 0.25 + i * s * 0.22, y + s * 0.3 - i * s * 0.25, s * 0.05, '#fff3c4');
  },
  nudebank: (c, l, x, y, s) => text(c, 'nu', x, y - s * 0.05, s * 1.3, '#ffffff', '900', FAMILY.round),
  itao: (c, l, x, y, s) => {
    rrect(c, x - s * 0.9, y - s * 0.9, s * 1.8, s * 1.8, 12, l.accent);
    text(c, 'itaó', x, y + s * 0.05, s * 0.75, '#ffcc00', 'italic 900');
  },
  caixao: (c, l, x, y, s) => {
    poly(c, [x - s * 0.3, y - s, x + s * 0.3, y - s, x + s * 0.55, y - s * 0.45, x + s * 0.35, y + s, x - s * 0.35, y + s, x - s * 0.55, y - s * 0.45], '#7b4a26');
    text(c, 'X', x, y + s * 0.05, s * 1.0, l.accent, '900');
  },
};
