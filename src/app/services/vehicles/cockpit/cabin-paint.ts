import * as THREE from 'three';

export type Brush = CanvasRenderingContext2D;

/** The game's own colours, as the HUD and the menus print them. */
export const LIME = '#c3ff43', RED = '#ff2043', CHALK = '#eef3fb', NIGHT = '#0d131f';
const DISPLAY = 'Russo One';

/** Painted once, then again when the game's lettering arrives. */
export function painted(width: number, height: number, paint: (c: Brush) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const map = new THREE.CanvasTexture(canvas);
  repaint(map, paint);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const font = `20px '${DISPLAY}'`;
  if (!document.fonts.check(font)) void document.fonts.load(font).then(() => repaint(map, paint), () => undefined);
  return map;
}

export function repaint(map: THREE.CanvasTexture, paint: (c: Brush) => void): void {
  paint((map.image as HTMLCanvasElement).getContext('2d')!);
  map.needsUpdate = true;
}

/** Repeats the same strokes in every session. */
export function dice(seed: number): () => number {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647;
}

export function shape(c: Brush, color: string | CanvasGradient, points: readonly (readonly [number, number])[]): void {
  c.fillStyle = color;
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  c.fill();
}

/** Slanted lettering, as on the HUD. */
export function lettering(c: Brush, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'center'): void {
  c.save();
  c.transform(1, 0, -0.2, 1, x, y);
  c.fillStyle = color;
  c.font = `400 ${size}px '${DISPLAY}', 'Arial Black', sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'middle';
  c.fillText(text, 0, 0);
  c.restore();
}

/** The mountain mark next to the money on the HUD. */
export function mark(c: Brush, x: number, y: number, width: number, color: string): void {
  c.save();
  c.translate(x - width / 2, y - width * 0.26);
  c.scale(width / 54, width / 54);
  c.fillStyle = color;
  c.fill(new Path2D('M0 28 18 0 26 12 35 0 54 28H43L35 16 27 28 18 15 10 28Z'));
  c.restore();
}

/** Three slashes from the game's title. */
export function slashes(c: Brush, x: number, y: number, height: number, color: string): void {
  const w = height * 0.3, lean = height * 0.42;
  for (let i = 0; i < 3; i++) {
    const at = x + i * w * 1.7;
    shape(c, color, [[at, y + height / 2], [at + w, y + height / 2], [at + w + lean, y - height / 2], [at + lean, y - height / 2]]);
  }
}

/** Broad slanted strokes with dry ends. `tones` are laid in turn. */
export function strokes(c: Brush, w: number, h: number, count: number, tones: readonly string[], seed: number, size = 1): void {
  const roll = dice(seed);
  for (let i = 0; i < count; i++) {
    const x = roll() * w, y = roll() * h, long = (0.1 + 0.26 * roll()) * w * size, thick = (0.012 + 0.05 * roll() ** 2) * w * size;
    c.fillStyle = tones[i % tones.length];
    for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
      c.save();
      c.translate(x + ox, y + oy);
      c.transform(1, -0.62, 0.18, 1, 0, 0);
      c.fillRect(-long / 2, -thick / 2, long, thick);
      for (let k = 0; k < 4; k++) c.fillRect(long / 2, -thick / 2 + thick * (k + 0.2) / 4, long * (0.05 + 0.13 * ((i * 7 + k * 5) % 9) / 9), thick / 9);
      c.restore();
    }
  }
}

let tile: THREE.CanvasTexture | undefined;

/** Light and dark hand strokes around mid grey, shared by every cabin. */
export function brushTile(): THREE.Texture {
  if (tile) return tile;
  tile = painted(512, 512, c => {
    c.fillStyle = '#808080';
    c.fillRect(0, 0, 512, 512);
    strokes(c, 512, 512, 46, ['#6a6a6a', '#989898', '#757575'], 11);
    strokes(c, 512, 512, 60, ['#a8a8a8', '#5e5e5e', '#8c8c8c'], 29, 0.42);
  });
  tile.colorSpace = THREE.NoColorSpace;
  tile.wrapS = tile.wrapT = THREE.RepeatWrapping;
  return tile;
}
