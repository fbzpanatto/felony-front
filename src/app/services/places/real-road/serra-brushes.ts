import type { CanvasTexture, WebGLProgramParametersWithUniforms } from 'three';
import { makeCanvas, toTex } from '../../graphics/canvas-texture';

const size = 512;
let brushes: CanvasTexture | undefined;

function wrap(position: number): number[] {
  if (position < 60) return [0, size];
  if (position > size - 60) return [0, -size];
  return [0];
}

function paintBrushes(): CanvasTexture {
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighten';
  let seed = 1228;
  function random(): number {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function stroke(x: number, y: number, dx: number, dy: number, width: number, bow: number,
                  layer: 'blade' | 'sweep' | 'dab', strength: number): void {
    const value = Math.floor(strength * 255);
    ctx.fillStyle = layer === 'blade' ? `rgb(${value},0,0)`
      : layer === 'sweep' ? `rgb(0,${value},0)` : `rgb(0,0,${value})`;
    const length = Math.hypot(dx, dy), px = -dy / length, py = dx / length;
    const mx = x + dx * .4 + bow * px, my = y + dy * .4 + bow * py;
    ctx.beginPath();
    for (const ox of wrap(x)) for (const oy of wrap(y)) {
      const startX = x + ox - width * .31 * px, startY = y + oy - width * .31 * py;
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(mx + ox - width * px, my + oy - width * py, x + dx + ox, y + dy + oy);
      ctx.quadraticCurveTo(mx + ox + width * px, my + oy + width * py, x + ox + width * .31 * px, y + oy + width * .31 * py);
      ctx.closePath();
    }
    ctx.fill();
  }

  for (let i = 0; i < 70; i++) {
    const x = random() * size, y = random() * size, base = .49 + random() * .64;
    for (let j = 0; j < 4 + random() * 5; j++) {
      const a = x + (random() - .5) * 51, b = y + (random() - .5) * 12;
      const shoot = base * (.6 + random() * .6);
      for (let n = 0; n < 6; n++) {
        const slant = (random() - .29) * 1.51;
        stroke(a + random() * 4, b + random() * 4, slant * 21 * shoot, -(.56 + random() * .56) * 19 * shoot,
          (.85 + random() * 1.38) * shoot, -slant * 4.8, 'blade', .45 + random() * .55);
      }
    }
  }
  for (let i = 0; i < 450; i++) {
    const x = random() * size, y = random() * size, value = random();
    for (let j = 0; j < 4; j++) {
      stroke(x + random() * 14, y + random() * 7, 13 + random() * 32, random() * 11 - 10, 1 + random() * 4, -2, 'sweep', value);
    }
  }
  for (let i = 0; i < 145; i++) {
    const x = random() * size, y = random() * size, value = random();
    for (let j = 0; j < 7; j++) {
      stroke(x + random() * 20, y + random() * 16, random() * 16 - 4, -7 - random() * 14, 1 + random() * 5, -1, 'dab', value);
    }
  }
  // Reserve alpha for scattered wildflowers without a second sampler.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = '#000';
  for (let i = 0; i < 9; i++) {
    const x = random() * size, y = random() * size;
    for (let j = 0; j < 5; j++) {
      const a = x + random() * 39, b = y + random() * 23;
      ctx.beginPath();
      for (const ox of wrap(a)) for (const oy of wrap(b)) {
        for (let petal = 0; petal < 5; petal++) {
          const angle = petal * 2 * Math.PI / 5;
          ctx.moveTo(a + ox, b + oy);
          ctx.ellipse(a + ox + 1.6 * Math.cos(angle), b + oy + 1.6 * Math.sin(angle), 1.9, 1.1, angle, 0, 2 * Math.PI);
        }
      }
      ctx.fill();
    }
  }
  const texture = toTex(canvas, [1, 1], false, false);
  texture.anisotropy = Math.min(4, texture.anisotropy);
  return texture;
}

export function bindSerraBrushes(shader: WebGLProgramParametersWithUniforms): void {
  brushes ??= paintBrushes();
  shader.uniforms['tuftMap'] = { value: brushes };
  shader.fragmentShader = 'uniform sampler2D tuftMap;\n' + shader.fragmentShader;
}
