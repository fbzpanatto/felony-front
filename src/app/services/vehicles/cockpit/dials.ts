import * as THREE from 'three';

/** Both dials sweep clockwise from here, in radians from the +x axis. */
export const DIAL_FROM = Math.PI * 1.25;
export const DIAL_SWEEP = Math.PI * 1.5;

export interface DialFace {
  readonly max: number;
  readonly step: number;
  /** Numbers are printed every `label` steps. */
  readonly label: number;
  readonly red: number;
  readonly unit: string;
}

const INK = '#e9eef8';
const AMBER = '#ffab3d';
const RED = '#ff4a3d';
const FACE = '#10141f';

function drawDial(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, face: DialFace): void {
  const angle = (value: number): number => -(DIAL_FROM - DIAL_SWEEP * value / face.max);
  const ring = (from: number, to: number, radius: number, width: number, color: string): void => {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, from, to);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  };
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#1b2233';
  ctx.fill();
  ring(0, Math.PI * 2, r * 0.97, r * 0.05, '#aeb7c6');
  ring(angle(face.red), angle(face.max), r * 0.84, r * 0.1, RED);
  const count = Math.round(face.max / face.step);
  for (let i = 0; i <= count; i++) {
    const a = angle(i * face.step), major = i % face.label === 0;
    const inner = r * (major ? 0.7 : 0.8);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * r * 0.9, cy + Math.sin(a) * r * 0.9);
    ctx.lineWidth = r * (major ? 0.05 : 0.025);
    ctx.strokeStyle = INK;
    ctx.stroke();
    if (!major) continue;
    ctx.fillStyle = INK;
    ctx.font = `700 ${r * 0.21}px sans-serif`;
    ctx.fillText(String(i * face.step), cx + Math.cos(a) * r * 0.53, cy + Math.sin(a) * r * 0.53);
  }
  ctx.fillStyle = AMBER;
  ctx.font = `700 ${r * 0.16}px sans-serif`;
  ctx.fillText(face.unit, cx, cy + r * 0.62);
}

function drawGauge(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, level: number, marks: readonly [string, string]): void {
  const from = Math.PI * 0.8, to = Math.PI * 2.2;
  ctx.lineCap = 'round';
  for (const [end, color] of [[to, '#2a3348'], [from + (to - from) * level, AMBER]] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.8, from, end);
    ctx.lineWidth = r * 0.2;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.fillStyle = INK;
  ctx.font = `700 ${r * 0.42}px sans-serif`;
  ctx.fillText(marks[0], cx - r * 0.55, cy + r * 0.85);
  ctx.fillText(marks[1], cx + r * 0.55, cy + r * 0.85);
}

/** Cluster in the top 1024 x 320 of the canvas, console display in the strip below. */
export function dialTexture(speed: DialFace, revs: DialFace): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = FACE;
  ctx.fillRect(0, 0, 1024, 512);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  drawDial(ctx, 340, 160, 150, speed);
  drawDial(ctx, 684, 160, 150, revs);
  drawGauge(ctx, 96, 190, 76, 0.72, ['E', 'F']);
  drawGauge(ctx, 928, 190, 76, 0.5, ['C', 'H']);
  ctx.fillStyle = '#1a1208';
  ctx.fillRect(16, 336, 480, 160);
  ctx.fillStyle = AMBER;
  ctx.textAlign = 'left';
  ctx.font = '700 62px monospace';
  ctx.fillText('FM 98.5', 44, 388);
  for (let i = 0; i < 22; i++) {
    const bar = 14 + 38 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6));
    ctx.fillRect(44 + i * 19, 476 - bar, 12, bar);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

/** Plane showing a pixel rectangle of the dial canvas, facing +z. */
export function facePlane(w: number, h: number, [x, y, pw, ph]: readonly [number, number, number, number]): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(w, h);
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * pw) / 1024, 1 - (y + (1 - uv.getY(i)) * ph) / 512);
  return geo;
}

export function needle(length: number, material: THREE.Material): THREE.Group {
  const shape = new THREE.Shape([[-0.2, -0.045], [1, -0.014], [1, 0.014], [-0.2, 0.045]].map(([x, y]) => new THREE.Vector2(x * length, y * length)));
  const pivot = new THREE.Group();
  pivot.add(new THREE.Mesh(new THREE.ShapeGeometry(shape), material));
  return pivot;
}

export function dialAngle(value: number, max: number): number {
  return DIAL_FROM - DIAL_SWEEP * Math.min(1, Math.max(0, value / max));
}
