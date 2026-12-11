import { SemiFont, SemiLivery } from '../../../../models/vehicle-liveries';

export type Ctx = CanvasRenderingContext2D;
/** Desenha o logo centrado em (x, y), cabendo num quadrado de meia-aresta `s`. */
export type LogoFn = (c: Ctx, l: SemiLivery, x: number, y: number, s: number) => void;

export const FAMILY: Record<SemiFont, string> = {
  sans: 'Arial Black, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  script: '"Brush Script MT", "Segoe Script", cursive',
  round: '"Arial Rounded MT Bold", "Trebuchet MS", sans-serif',
};

export function circle(c: Ctx, x: number, y: number, r: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}

export function ring(c: Ctx, x: number, y: number, r: number, width: number, color: string): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.stroke();
}

export function poly(c: Ctx, pts: readonly number[], fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
  c.closePath();
  c.fill();
}

export function star(c: Ctx, x: number, y: number, r1: number, r2: number, n: number, fill: string, rot = -Math.PI / 2): void {
  const pts: number[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? r1 : r2;
    const a = rot + (i * Math.PI) / n;
    pts.push(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  poly(c, pts, fill);
}

export function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

export function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill: string, rot = 0): void {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  c.fill();
}

export function text(c: Ctx, t: string, x: number, y: number, size: number, fill: string, weight = '900', family = FAMILY.sans): void {
  c.fillStyle = fill;
  c.font = `${weight} ${size}px ${family}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(t, x, y);
}

export function stroke(c: Ctx, color: string, width: number, draw: () => void): void {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  draw();
  c.stroke();
}
