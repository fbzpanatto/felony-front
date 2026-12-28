import { CanvasTexture, LinearMipmapLinearFilter, RepeatWrapping, type BufferGeometry } from 'three';
import { serraPlace, type SerraPlace } from '../../graphics/serra-place';
import { serraInk } from '../real-road/serra-ink';
import { TREE_HEIGHT, townTreeModels } from './anime-trees';

export const TREE_VIEWS = 8;
export const TREE_SPAN = 1.44;
const CELL = 128;
export const TREE_PITCHES = [-25, 0, 35, 70];
const atlases: Partial<Record<SerraPlace, CanvasTexture>> = {};

function project(ctx: CanvasRenderingContext2D, sprays: HTMLCanvasElement, model: BufferGeometry, az: number, pitch: number) {
  const pos = model.getAttribute('position'), brush = model.getAttribute('brush'), pigment = model.getAttribute('color');
  const index = model.index!.array;
  const scale = CELL / (TREE_HEIGHT * TREE_SPAN);
  const cos = Math.cos(az), sin = Math.sin(az);
  const up = Math.cos(pitch), tilt = Math.sin(pitch);
  const x = new Float32Array(pos.count), y = new Float32Array(pos.count);
  const tufts: { i: number; depth: number }[] = [], blades: { n: number; depth: number }[] = [];
  for (let i = 0; i < pos.count; i++) {
    const forward = pos.getX(i) * sin + pos.getZ(i) * cos;
    const height = pos.getY(i) - TREE_HEIGHT * .5;
    x[i] = CELL * .5 + scale * (pos.getX(i) * cos - pos.getZ(i) * sin + brush.getX(i));
    y[i] = CELL * .5 - scale * (height * up - forward * tilt + brush.getY(i));
    if (brush.getZ(i) >= 0 && brush.getX(i) < 0 && brush.getY(i) > 0) {
      tufts.push({ i, depth: forward * up + height * tilt });
    }
  }
  ctx.fillStyle = '#552611';
  ctx.strokeStyle = '#552611';
  ctx.lineWidth = .25;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let n = 0; n < index.length; n += 3) {
    const a = index[n], b = index[n + 1], c = index[n + 2];
    if (brush.getZ(a) >= 0) continue;
    if (pigment.getY(a) > 2 * pigment.getX(a)) {
      blades.push({ n, depth: pos.getX(c) * sin + pos.getZ(c) * cos });
      continue;
    }
    if ((x[b]-x[a]) * (y[c]-y[a]) < (y[b]-y[a]) * (x[c]-x[a])) continue;
    ctx.moveTo(x[a], y[a]);
    ctx.lineTo(x[b], y[b]);
    ctx.lineTo(x[c], y[c]);
    ctx.closePath();
  }
  ctx.fill();
  ctx.stroke();
  blades.sort((a,b) => a.depth - b.depth);
  for (const { n } of blades) {
    const [a, b, c] = [index[n], index[n + 1], index[n + 2]];
    // Grey reads as leaf in the card shader; brown would turn the fronds into bark.
    const tone = Math.round(62 * pigment.getY(a) - 34 + 9 * (n % 5));
    ctx.fillStyle = ctx.strokeStyle = `rgb(${tone},${tone},${tone})`;
    ctx.beginPath();
    ctx.moveTo(x[a], y[a]);
    ctx.lineTo(x[b], y[b]);
    ctx.lineTo(x[c], y[c]);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  tufts.sort((a,b) => a.depth - b.depth);
  for (const { i } of tufts) {
    ctx.drawImage(sprays, brush.getZ(i) * 256, 0, 256, 256, x[i], y[i], x[i+1]-x[i], y[i+2]-y[i]);
  }
}

export function townTreeAtlas(): CanvasTexture {
  return atlases[serraPlace()] ??= paintAtlas();
}

function paintAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * TREE_VIEWS;
  canvas.height = CELL * TREE_PITCHES.length * 3;
  const ctx = canvas.getContext('2d')!;
  const sprays: HTMLCanvasElement = serraInk().uniforms['sprites'].value.image;
  const [araucaria, , pine, broad] = townTreeModels();
  [araucaria, pine, broad].forEach((model, species) => {
    TREE_PITCHES.forEach((pitch, row) => {
      for (let i = 0; i < TREE_VIEWS; i++) {
        ctx.setTransform(1, 0, 0, 1, i * CELL, (species * TREE_PITCHES.length + row) * CELL);
        project(ctx, sprays, model, i * Math.PI * 2 / TREE_VIEWS, pitch * Math.PI / 180);
      }
    });
  });
  const atlas = new CanvasTexture(canvas);
  atlas.flipY = false;
  atlas.wrapS = RepeatWrapping;
  atlas.premultiplyAlpha = true;
  atlas.minFilter = LinearMipmapLinearFilter;
  return atlas;
}
