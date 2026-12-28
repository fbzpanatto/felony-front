import * as THREE from 'three';
import { type Brush, CHALK, LIME, NIGHT, RED, lettering, painted, repaint, shape } from './cabin-paint';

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

export function dialAngle(value: number, max: number): number {
  return DIAL_FROM - DIAL_SWEEP * Math.min(1, Math.max(0, value / max));
}

function drawDial(c: Brush, cx: number, cy: number, r: number, face: DialFace): void {
  const angle = (value: number): number => -dialAngle(value, face.max);
  const ring = (from: number, to: number, radius: number, width: number, color: string): void => {
    c.beginPath();
    c.arc(cx, cy, radius, from, to);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  };
  const depth = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  depth.addColorStop(0, '#22304a');
  depth.addColorStop(0.5, '#111a2b');
  depth.addColorStop(1, '#0a101c');
  c.beginPath();
  c.arc(cx, cy, r, 0, Math.PI * 2);
  c.fillStyle = depth;
  c.fill();
  ring(0, Math.PI * 2, r * 0.975, r * 0.05, '#8d9bb3');
  ring(Math.PI * 0.95, Math.PI * 1.6, r * 0.975, r * 0.05, CHALK);
  ring(angle(0), angle(face.max), r * 0.87, r * 0.09, '#2b3850');
  ring(angle(face.red), angle(face.max), r * 0.87, r * 0.09, RED);
  const count = Math.round(face.max / face.step);
  for (let i = 0; i <= count; i++) {
    const a = angle(i * face.step), major = i % face.label === 0;
    const inner = r * (major ? 0.68 : 0.75);
    c.beginPath();
    c.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    c.lineTo(cx + Math.cos(a) * r * 0.81, cy + Math.sin(a) * r * 0.81);
    c.lineWidth = r * (major ? 0.045 : 0.022);
    c.strokeStyle = CHALK;
    c.stroke();
    if (major) lettering(c, String(i * face.step), cx + Math.cos(a) * r * 0.5, cy + Math.sin(a) * r * 0.5, r * 0.21, i * face.step >= face.red ? '#ff6b80' : CHALK);
  }
  lettering(c, face.unit, cx, cy + r * 0.62, r * 0.14, LIME);
}

/** Speed on the left, revs on the right and room for the gear between them, on a 1024 x 420 face. */
export const FACE = [1024, 420] as const;
export const DIAL_R = 200;
export const DIAL_AT = [212, 812] as const;

/** `show` prints the other speed face when the player changes the unit. */
export function dialTexture(faces: readonly DialFace[], revs: DialFace): { map: THREE.CanvasTexture; show(face: number): void } {
  let shown = 0;
  const paint = (c: Brush): void => {
    c.fillStyle = NIGHT;
    c.fillRect(0, 0, ...FACE);
    shape(c, '#18233a', [[380, 0], [644, 0], [600, 420], [424, 420]]);
    drawDial(c, DIAL_AT[0], 212, DIAL_R, faces[shown]);
    drawDial(c, DIAL_AT[1], 212, DIAL_R, revs);
    lettering(c, faces[shown].unit, 512, 300, 27, '#93a3bd');
  };
  const map = painted(...FACE, paint);
  return {
    map,
    show: face => {
      if (face === shown) return;
      shown = face;
      repaint(map, paint);
    },
  };
}

/** Three figures, blank where the speed has fewer. */
export function digits(w: number, h: number, material = new THREE.MeshBasicMaterial({ transparent: true })): { mesh: THREE.Mesh; show(value: number): void } {
  material.map = painted(1024, 128, c => {
    c.clearRect(0, 0, 1024, 128);
    for (let i = 0; i < 10; i++) lettering(c, String(i), 46 + i * 93, 68, 118, '#ffffff');
  });
  const geo = new THREE.BufferGeometry(), at: number[] = [];
  for (let i = 0; i < 3; i++) for (const [x, y] of [[0, 1], [0, 0], [1, 1], [1, 1], [0, 0], [1, 0]]) at.push((i - 1.5 + x) * w, (y - 0.5) * h, 0);
  const uv = new THREE.BufferAttribute(new Float32Array(36), 2);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  geo.setAttribute('uv', uv);
  let shown = -1;
  return {
    mesh: new THREE.Mesh(geo, material),
    show: value => {
      const next = Math.min(999, Math.max(0, Math.round(value)));
      if (next === shown) return;
      shown = next;
      const figures = String(next).padStart(3);
      for (let i = 0; i < 3; i++) {
        const cell = figures[i] === ' ' ? 10 : Number(figures[i]);
        for (const [k, [x, y]] of [[0, 1], [0, 0], [1, 1], [1, 1], [0, 0], [1, 0]].entries()) uv.setXY(i * 6 + k, (cell + x) * 93 / 1024, y);
      }
      uv.needsUpdate = true;
    },
  };
}

const GEARS = ['R', 'N', '1', '2', '3', '4', '5', '6', '7', '8'];

/** One gear per cell on the HUD's slanted lime plate; `show` slides the strip. */
export function gearPlate(w: number, h: number): { mesh: THREE.Mesh; show(gear: number | undefined): void } {
  const map = painted(128 * GEARS.length, 128, c => {
    c.fillStyle = '#18233a';
    c.fillRect(0, 0, 128 * GEARS.length, 128);
    GEARS.forEach((gear, i) => {
      const x = i * 128;
      shape(c, gear === 'R' ? RED : LIME, [[x + 24, 6], [x + 124, 6], [x + 104, 122], [x + 4, 122]]);
      lettering(c, gear, x + 64, 68, 104, NIGHT);
    });
  });
  map.repeat.x = 1 / GEARS.length;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }));
  return { mesh, show: gear => { map.offset.x = (gear === undefined ? 1 : gear < 0 ? 0 : Math.min(gear + 2, GEARS.length - 1)) / GEARS.length; } };
}

/** A row of lit cells; `fill` shows the first ones. `at` gives the four corners of a cell in reading order. */
export function cells(count: number, at: (i: number) => readonly (readonly [number, number])[], color: (i: number) => number): { mesh: THREE.Mesh; fill(share: number): void } {
  const position: number[] = [], tint: number[] = [], shade = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const [a, b, c, d] = at(i);
    shade.setHex(color(i));
    for (const [x, y] of [a, c, b, b, c, d]) position.push(x, y, 0), tint.push(shade.r, shade.g, shade.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tint, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  return { mesh, fill: share => geo.setDrawRange(0, 6 * Math.round(count * Math.min(1, Math.max(0, share)))) };
}

/** Lit part of a dial's outer track, lime up to the red mark. */
export function dialArc(r: number, face: DialFace, count = 54): ReturnType<typeof cells> {
  return cells(count, i => [i, i + 0.82].flatMap(k => {
    const a = DIAL_FROM - DIAL_SWEEP * k / count;
    return [0.915, 0.825].map((s): [number, number] => [Math.cos(a) * r * s, Math.sin(a) * r * s]);
  }), i => i / count < face.red / face.max ? 0xc3ff43 : 0xff2043);
}

export function needle(length: number, material: THREE.Material): THREE.Group {
  const blade = new THREE.Shape([[-0.22, -0.07], [1, -0.018], [1, 0.018], [-0.22, 0.07]].map(([x, y]) => new THREE.Vector2(x * length, y * length)));
  const pivot = new THREE.Group();
  pivot.add(new THREE.Mesh(new THREE.ShapeGeometry(blade), material));
  return pivot;
}
