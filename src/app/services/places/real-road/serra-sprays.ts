import * as T from 'three';
import { mulberry32 } from '../../../models/utils';

type Brush = CanvasRenderingContext2D;
type Dice = () => number;

function ellipse(c: Brush, x: number, y: number, w: number, h: number, angle: number, value: number) {
  const v = Math.round(value);
  c.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')';
  c.beginPath();
  c.ellipse(x, y, w, h, angle, 0, Math.PI * 2);
  c.fill();
}

function needles(c: Brush, random: Dice) {
  ellipse(c, 128, 146, 79, 69, 0, 38);
  for (let tier = 0; tier < 3; tier++) {
    const count = 11 - tier * 2;
    for (let i = 0; i < count; i++) {
      const u = (i / (count - 1)) * 2 - 1;
      const x = 128 + u * (90 - 17 * tier) + random() * 11 - 5;
      const y = 166 - tier * 57 + 32 * u * u + random() * 23 - 10;
      const light = [23, 67, 159][tier] + random() * 40;
      ellipse(c, x, y, 25, 30, -0.7 * u, light);
      for (let j = 0; j < 15; j++) {
        const a = (random() - 0.5) * 1.65 + u * 0.89;
        const reach = 24 * random();
        const lift = light + random() * 43;
        ellipse(c, x + Math.sin(a) * reach, y - Math.cos(a) * reach, 4 + random() * 5, 9 + random() * 15, a, lift);
      }
    }
  }
}

function canopy(c: Brush, random: Dice) {
  ellipse(c, 128, 138, 77, 68, 0, 51);
  for (let tier = 0; tier < 5; tier++) {
    const count = [3, 6, 5, 4, 2][tier];
    for (let i = 0; i < count; i++) {
      const x = 128 + (i - (count - 1) / 2) * 34 + random() * 19 - 10;
      const y = 194 - tier * 34 + random() * 32 - 16;
      const lift = 19 + 34 * tier + random() * 56;
      ellipse(c, x, y, 26, 27, 0, lift * 0.85);
      for (let j = 0; j < 28; j++) {
        const a = j * 2.4;
        const dx = Math.cos(a),
          dy = Math.sin(a),
          r = 14 + random() * 21;
        const value = lift * (0.72 + random() * 0.33 - dy * 0.18);
        ellipse(c, x + dx * r, y + dy * r, 8 + random() * 9, 4 + random() * 5, random() * 1.7 - 0.9, value);
      }
    }
  }
}

function tuft(c: Brush, random: Dice, flowers: boolean) {
  for (let i = 0; i < 23; i++) {
    const lean = random() * 2 - 1;
    const base = 128 + (random() - 0.5) * 54;
    const x = 128 + lean * 114;
    const y = 13 + 125 * random() + 68 * lean * lean;
    const shade = Math.round(92 + random() * 155);
    const pigment = c.createLinearGradient(0, 238, 0, y);
    pigment.addColorStop(0, '#202020');
    pigment.addColorStop(1, 'rgb(' + shade + ',' + shade + ',' + shade + ')');
    c.fillStyle = pigment;
    c.beginPath();
    c.moveTo(base - 4, 252);
    c.quadraticCurveTo(base + lean * 22, y + 19, x, y);
    c.quadraticCurveTo(base + lean * 22 + 6, y + 18, base + 4, 252);
    c.fill();
    if (!flowers || i % 3) continue;
    for (let j = 0; j < 5; j++) {
      const a = j * 1.257;
      ellipse(c, x + Math.cos(a) * 6, y + Math.sin(a) * 6, 6, 3.6, a, 252);
    }
    ellipse(c, x, y, 4, 4, 0, 212);
  }
}

export function serraSprays(): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const c = canvas.getContext('2d')!;
  const random = mulberry32(345);
  const grass = mulberry32(43887385);
  for (let i = 0; i < 4; i++) {
    c.setTransform(1, 0, 0, 1, (i % 2) * 256, Math.floor(i / 2) * 256);
    c.save();
    c.beginPath();
    c.rect(2, 2, 252, 252);
    c.clip();
    if (i === 0) canopy(c, random);
    else if (i === 1) needles(c, random);
    else tuft(c, grass, i === 3);
    c.restore();
  }
  const texture = new T.CanvasTexture(canvas);
  texture.flipY = false;
  return texture;
}
