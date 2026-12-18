import { type Texture } from 'three';
import { mulberry32 } from '../../../models/utils';

let pattern: HTMLCanvasElement | undefined;

function leafPattern(): HTMLCanvasElement {
  if (pattern) return pattern;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 256;
  const ctx = tile.getContext('2d')!;
  const random = mulberry32(1975);
  ctx.fillStyle = '#222';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 190; i++) {
    const x = random()*256, y = random()*256, turn = random()*Math.PI*2;
    const light = 75 + random()*92;
    for (let j = 0; j < 12; j++) {
      const angle = turn + (j%2 ? 1 : -1)*(.35 + .8*random());
      const u = x + j*1.8*Math.cos(turn) + 6*Math.cos(angle);
      const v = y + j*1.8*Math.sin(turn) + 6*Math.sin(angle);
      const shade = Math.round(light + random()*68);
      const length = 5 + random()*6, width = 1.6 + random()*2.6;
      ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
      const a = (u+256)%256, b = (v+256)%256;
      for (let dx = a > 245 ? -256 : 0; dx <= (a < 11 ? 256 : 0); dx += 256) {
        for (let dy = b > 245 ? -256 : 0; dy <= (b < 11 ? 256 : 0); dy += 256) {
          ctx.beginPath();
          ctx.ellipse(a+dx, b+dy, length, width, angle, 0, Math.PI*2);
          ctx.fill();
        }
      }
    }
  }
  pattern = tile;
  return tile;
}

export function detailFoliage(map: Texture, name: string): void {
  const image = map.image;
  if (!(image instanceof HTMLImageElement || image instanceof HTMLCanvasElement ||
      (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap))) return;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0);
  const scale = name === 'araucaria' ? .65 : .34;
  ctx.scale(scale, scale);
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha = name === 'pinheiro' ? .32 : .39;
  ctx.fillStyle = ctx.createPattern(leafPattern(), 'repeat')!;
  ctx.fillRect(0, 0, image.width / scale, image.height / scale);
  map.image = canvas;
  map.needsUpdate = true;
}
