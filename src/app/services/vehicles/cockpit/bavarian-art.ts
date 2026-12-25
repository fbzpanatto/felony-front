import * as THREE from 'three';
import { BAVARIAN_SPECIAL } from '../../../models/vehicle-paints';
import { SHEET, type Rect } from './cabin-kit';
import { type Brush, CHALK, LIME, NIGHT, RED, dice, lettering, mark, painted, repaint, shape, slashes, strokes } from './cabin-paint';
import { type Mirror, type MirrorView, mirror, rearRoad } from './mirror';

/** Where each picture sits on the painted sheet. */
export const ART = {
  door: [0, 0, 1400, 520],
  glovebox: [0, 524, 900, 250],
  plate: [904, 524, 520, 440],
  hub: [1404, 0, 256, 256],
  seat: [1664, 0, 384, 512],
  roof: [1428, 524, 540, 440],
  body: [4, 780, 40, 40],
} as const satisfies Record<string, Rect>;

const BLUE = '#2148bd', SILVER = '#cdd7e6';

interface Coat { readonly base: string; readonly light: string; readonly dark: string; readonly slash?: string }

/** The factory car wears blue and silver; the solid paints keep one colour inside too. */
function coat(color: number): Coat {
  const factory = color === BAVARIAN_SPECIAL, base = new THREE.Color(factory ? BLUE : color);
  const mix = (hex: number, share: number): string => '#' + base.clone().lerp(new THREE.Color(hex), share).getHexString();
  return { base: '#' + base.getHexString(), light: mix(0x9fd0ff, 0.3), dark: mix(0x050b1e, 0.55), slash: factory ? SILVER : undefined };
}

/** Lays a picture in its own rectangle, with x and y from 0 to its size. */
function framed(c: Brush, [x, y, w, h]: Rect, paint: (w: number, h: number) => void): void {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.translate(x, y);
  paint(w, h);
  c.restore();
}

function bolt(c: Brush, x: number, y: number, r: number): void {
  for (const [color, dx, radius] of [['#0a101c', 1.5, r], ['#8794aa', 0, r * 0.86], [CHALK, -r * 0.22, r * 0.34]] as const) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x + dx, y + dx, radius, 0, 7);
    c.fill();
  }
}

/** Bare door skin: the car's slashes, pressed openings in the steel, welds and boot scuffs. */
function door(c: Brush, tone: Coat, w: number, h: number): void {
  c.fillStyle = tone.base;
  c.fillRect(0, 0, w, h);
  strokes(c, w, h, 22, [tone.light + '40', tone.dark + '50'], 7);
  if (tone.slash) {
    const lean = (x: number, wide: number, tip: number): void => {
      shape(c, tone.slash!, [[x, h], [x + wide * 0.86, h], [x + wide + h * 1.5, tip], [x + wide * 0.78 + h * 1.5, tip - 14], [x + wide * 0.5 + h * 0.98, h * 0.31], [x + wide * 0.36 + h, h * 0.27]]);
      shape(c, '#96a6c0', [[x + wide * 0.7, h], [x + wide * 0.86, h], [x + wide + h * 1.5, tip], [x + wide * 0.93 + h * 1.4, tip + 10]]);
    };
    lean(-250, 300, 20);
    lean(210, 190, 34);
    lean(520, 330, 0);
  }
  const deep = c.createLinearGradient(0, 0, 0, h);
  deep.addColorStop(0, '#ffffff26');
  deep.addColorStop(0.12, '#ffffff00');
  deep.addColorStop(0.62, tone.dark + '00');
  deep.addColorStop(1, tone.dark + 'c0');
  c.fillStyle = deep;
  c.fillRect(0, 0, w, h);
  const opening = (x: number, y: number, wide: number, tall: number): void => {
    const lean = tall * 0.34, r = 24;
    const cut = (grow: number, color: string, dy = 0): void => {
      c.fillStyle = color;
      c.beginPath();
      c.save();
      c.transform(1, 0, -0.34, 1, x + lean, y + dy);
      c.roundRect(-grow, -grow, wide + 2 * grow, tall + 2 * grow, r + grow);
      c.restore();
      c.fill();
    };
    cut(13, tone.dark);
    cut(9, tone.light, 4);
    cut(3, tone.base, 1);
    cut(0, '#0b1120');
    cut(-16, '#141d31', 10);
  };
  opening(130, 236, 250, 190);
  opening(500, 222, 330, 205);
  opening(960, 236, 240, 180);
  for (const [x, y] of [[60, 60], [430, 60], [900, 60], [1330, 70], [70, 470], [440, 470], [905, 470], [1330, 460]]) bolt(c, x, y, 11);
  const roll = dice(83);
  for (let i = 0; i < 34; i++) {
    c.fillStyle = i % 3 ? '#0a122460' : '#dfe8f655';
    c.save();
    c.translate(roll() * w, h - 14 - 70 * roll() ** 2);
    c.rotate(-0.2 + 0.3 * roll());
    c.fillRect(0, 0, 30 + 90 * roll(), 2 + 4 * roll());
    c.restore();
  }
}

/** The road sign of a São Paulo state highway. */
function shield(c: Brush, x: number, y: number, s: number, number: string): void {
  const edge = (k: number): (readonly [number, number])[] =>
    [[-0.44, -0.5], [0.44, -0.5], [0.5, -0.1], [0.36, 0.28], [0, 0.55], [-0.36, 0.28], [-0.5, -0.1]].map(([a, b]) => [x + a * s * k, y + b * s * k] as const);
  shape(c, '#0f1626', edge(1.1));
  shape(c, '#f4f6f2', edge(1));
  shape(c, '#161f33', edge(0.88));
  shape(c, '#f4f6f2', edge(0.8));
  lettering(c, 'SP', x, y - s * 0.24, s * 0.22, '#161f33');
  lettering(c, number, x, y + s * 0.07, s * 0.36, '#161f33');
}

function glovebox(c: Brush, w: number, h: number): void {
  c.fillStyle = '#1c2537';
  c.fillRect(0, 0, w, h);
  strokes(c, w, h, 26, ['#26324a', '#141b2a', '#2d3a55'], 17);
  shape(c, RED, [[0, h], [0, h - 26], [w, h - 26], [w, h]]);
  // The driver only sees the first half: everything worth reading stays there.
  shield(c, 116, 106, 124, '070');
  lettering(c, 'FELONY', 302, 76, 56, CHALK);
  lettering(c, 'MOTOR WORKS', 302, 126, 27, '#93a3bd');
  slashes(c, 424, 78, 42, RED);
  mark(c, 700, 96, 190, '#33415e');
  for (const [x, y] of [[22, 22], [w - 22, 22], [22, h - 52], [w - 22, h - 52]]) bolt(c, x, y, 9);
}

/** Switch plate with its labels; the levers and the knobs are real parts on top. */
function plate(c: Brush, w: number, h: number): void {
  c.fillStyle = '#222c40';
  c.fillRect(0, 0, w, h);
  strokes(c, w, h, 18, ['#2c3851', '#1a2233'], 41);
  c.strokeStyle = '#5a6a86';
  c.lineWidth = 5;
  c.strokeRect(9, 9, w - 18, h - 18);
  shape(c, '#161e2e', [[24, 24], [w - 24, 24], [w - 24, 196], [24, 196]]);
  for (const [i, name] of ['BOMBA', 'FAROL', 'VENT.', 'NITRO'].entries()) {
    const x = 85 + i * 117;
    lettering(c, name, x, 52, 27, i === 3 ? RED : CHALK);
    c.fillStyle = i === 2 ? '#3b485f' : LIME;
    c.beginPath();
    c.arc(x, 176, 8, 0, 7);
    c.fill();
  }
  lettering(c, 'FREIO', 100, 226, 25, '#93a3bd');
  lettering(c, 'TRAÇÃO', 256, 226, 25, '#93a3bd');
  lettering(c, 'PARTIDA', 420, 226, 25, LIME);
  for (const x of [100, 256]) for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.75 + 1.5 * i / 8);
    c.strokeStyle = i > 6 ? RED : CHALK;
    c.lineWidth = 5;
    c.beginPath();
    c.moveTo(x + 58 * Math.cos(a), 322 + 58 * Math.sin(a));
    c.lineTo(x + 70 * Math.cos(a), 322 + 70 * Math.sin(a));
    c.stroke();
  }
  for (let i = 0; i < 12; i++) shape(c, i % 2 ? '#f3b546' : NIGHT, [[24 + i * 40, h - 22], [64 + i * 40, h - 22], [52 + i * 40, h - 42], [12 + i * 40, h - 42]]);
}

function hub(c: Brush, s: number): void {
  const disc = (r: number, color: string): void => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(s / 2, s / 2, r * s, 0, 7);
    c.fill();
  };
  c.fillStyle = '#1a2233';
  c.fillRect(0, 0, s, s);
  disc(0.47, NIGHT);
  disc(0.45, RED);
  disc(0.39, '#121a2a');
  c.save();
  c.beginPath();
  c.arc(s / 2, s / 2, 0.39 * s, 0, 7);
  c.clip();
  shape(c, '#26334d', [[0, 0], [s, 0], [s, s * 0.22], [0, s * 0.66]]);
  c.restore();
  mark(c, s / 2, s / 2, s * 0.58, LIME);
}

function seat(c: Brush, tone: Coat, w: number, h: number): void {
  c.fillStyle = '#28334a';
  c.fillRect(0, 0, w, h);
  strokes(c, w, h, 20, ['#313e5a', '#1f283b'], 53);
  c.strokeStyle = '#161d2c';
  c.lineWidth = 6;
  for (let y = 40; y < h; y += 46) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y - 12);
    c.stroke();
  }
  shape(c, tone.base, [[0, h * 0.78], [w, h * 0.42], [w, h * 0.62], [0, h]]);
  shape(c, tone.slash ?? CHALK, [[0, h * 0.7], [w, h * 0.34], [w, h * 0.4], [0, h * 0.77]]);
  mark(c, w / 2, h * 0.17, w * 0.44, LIME);
}

/** Roof skin seen from below, with its pressed ribs. */
function roof(c: Brush, tone: Coat, w: number, h: number): void {
  c.fillStyle = tone.dark;
  c.fillRect(0, 0, w, h);
  strokes(c, w, h, 18, [tone.base + '90', '#0b122490'], 61);
  for (const x of [0.2, 0.5, 0.8]) {
    c.fillStyle = tone.base;
    c.fillRect(w * x - 16, 0, 32, h);
    c.fillStyle = tone.light;
    c.fillRect(w * x - 16, 0, 6, h);
    c.fillStyle = '#080d1a';
    c.fillRect(w * x + 14, 0, 5, h);
  }
}

/** Inside mirror: rear window frame, roll cage and wing over the road behind. */
function rearWindow(c: Brush): void {
  const w = 512, h = 128;
  // The wing sits low, so it never hides the light bar of a patrol.
  shape(c, '#101727', [[104, 90], [408, 90], [416, 99], [96, 99]]);
  for (const s of [-1, 1]) shape(c, '#101727', [[256 + s * 84, 96], [256 + s * 94, 96], [256 + s * 98, 114], [256 + s * 86, 114]]);
  c.fillStyle = '#131b2d';
  c.beginPath();
  c.rect(0, 0, w, h);
  c.moveTo(108, 14);
  c.quadraticCurveTo(256, 4, 404, 14);
  c.lineTo(462, 104);
  c.quadraticCurveTo(256, 118, 50, 104);
  c.closePath();
  c.fill('evenodd');
  c.strokeStyle = '#c9d3e4';
  c.lineWidth = 9;
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(256 + s * 216, h);
    c.lineTo(256 + s * 176, 6);
    c.stroke();
  }
}

/** Door mirror: the car's own flank on the inner side. */
function flank(c: Brush, tone: Coat): void {
  const w = 512, h = 128;
  shape(c, tone.base, [[w, 34], [424, 58], [404, 82], [418, h], [w, h]]);
  if (tone.slash) shape(c, tone.slash, [[w, 74], [440, 88], [428, 104], [w, 100]]);
  shape(c, NIGHT, [[w, 14], [436, 48], [424, 58], [w, 34]]);
}

const INSIDE: MirrorView = { centre: 0.5, horizon: 0.58, wide: 1.07, tall: 4.3, x: 0, share: 0.42 };
const OUTSIDE: MirrorView = { centre: 0.62, horizon: 0.61, wide: 1.3, tall: 2.45, x: 0.9, share: 0.3 };

/** Every picture of the cabin. `dress` paints the ones that show the car's colour again. */
export function bavarianArt(): { sheet: THREE.CanvasTexture; inside: Mirror; outside: Mirror; dress(color: number): void } {
  let worn = BAVARIAN_SPECIAL;
  const cabin = (c: Brush): void => {
    const tone = coat(worn);
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, ...SHEET);
    framed(c, ART.door, (w, h) => door(c, tone, w, h));
    framed(c, ART.glovebox, (w, h) => glovebox(c, w, h));
    framed(c, ART.plate, (w, h) => plate(c, w, h));
    framed(c, ART.hub, w => hub(c, w));
    framed(c, ART.seat, (w, h) => seat(c, tone, w, h));
    framed(c, ART.roof, (w, h) => roof(c, tone, w, h));
    framed(c, ART.body, (w, h) => { c.fillStyle = tone.base; c.fillRect(0, 0, w, h); });
  };
  const sheet = painted(...SHEET, cabin);
  const inside = mirror(c => rearRoad(c, [170, 342], [-40, 552]), rearWindow, INSIDE);
  const outside = mirror(c => rearRoad(c, [226, 366], [-60, 520], 78), c => flank(c, coat(worn)), OUTSIDE);
  return {
    sheet, inside, outside,
    dress: color => {
      if (color === worn) return;
      worn = color;
      repaint(sheet, cabin);
      outside.repaint();
    },
  };
}
