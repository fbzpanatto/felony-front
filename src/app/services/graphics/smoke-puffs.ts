import * as THREE from 'three';
import { mulberry32 } from '../../models/utils';

const CELL = 256;
const SIDE = 2;
/** Different puff drawings in the sheet. */
export const PUFFS = SIDE * SIDE;

/** Rings of balls that pile up into one cauliflower puff: how many, radius range, distance range from the middle. */
const LOBES = [[6, .3, .42, 0, .3], [15, .17, .28, .36, .54], [34, .09, .16, .52, .68]] as const;

let sheet: THREE.DataTexture | undefined;

function wisps(random: () => number): (x: number, y: number) => number {
  const grid = Float32Array.from({ length: 4096 }, random);
  const at = (x: number, y: number) => grid[((y & 63) << 6) | (x & 63)];
  const layer = (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y);
    const u = THREE.MathUtils.smoothstep(x - i, 0, 1), v = THREE.MathUtils.smoothstep(y - j, 0, 1);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(i, j), at(i + 1, j), u), THREE.MathUtils.lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
  return (x, y) => .55 * layer(x * 5, y * 5) + .3 * layer(x * 11, y * 11) + .15 * layer(x * 23, y * 23);
}

/** Red and green: which way the surface faces. Blue: how thick the smoke is. Alpha: grain that tears it apart as it ages. */
export function smokePuffs(): THREE.DataTexture {
  if (sheet) return sheet;
  const size = CELL * SIDE;
  const data = new Uint8Array(size * size * 4);
  const [grains, warpX, warpY, weight, faceX, faceY, thick] = Array.from({ length: 7 }, () => new Float32Array(CELL * CELL));
  for (let cell = 0; cell < PUFFS; cell++) {
    const random = mulberry32(7919 * (cell + 1));
    const grain = wisps(random);
    for (let k = 0; k < grains.length; k++) {
      const x = (k % CELL) / CELL, y = Math.floor(k / CELL) / CELL;
      grains[k] = grain(x, y);
      warpX[k] = x * 2 - 1 + .3 * (grain(x + 5, y) - .5);
      warpY[k] = y * 2 - 1 + .3 * (grain(x, y + 5) - .5);
    }
    for (const field of [weight, faceX, faceY, thick]) field.fill(0);
    for (const [count, small, large, near, far] of LOBES) {
      const turn = random() * 6.28;
      for (let i = 0; i < count; i++) {
        const angle = turn + (i + random() * .7) / count * 6.28;
        const away = near + (far - near) * random(), radius = small + (large - small) * random();
        const cx = Math.cos(angle) * away, cy = Math.sin(angle) * away, cz = .4 * (1 - away);
        const from = (v: number) => Math.max(0, Math.floor((v - radius + .85) / 2 * CELL));
        const to = (v: number) => Math.min(CELL - 1, Math.ceil((v + radius + 1.15) / 2 * CELL));
        for (let y = from(cy); y <= to(cy); y++) {
          for (let x = from(cx); x <= to(cx); x++) {
            const k = y * CELL + x, dx = warpX[k] - cx, dy = warpY[k] - cy;
            const depth = radius * radius - dx * dx - dy * dy;
            if (depth <= 0) continue;
            const height = Math.sqrt(depth);
            // Weighing by height melts the seams between balls; taking the highest one alone draws soap bubbles.
            const share = Math.exp(9 * (height + cz)) * (height / radius);
            weight[k] += share;
            faceX[k] += share * dx / radius;
            faceY[k] += share * dy / radius;
            thick[k] += height * height / radius;
          }
        }
      }
    }
    const corner = (Math.floor(cell / SIDE) * size + (cell % SIDE)) * CELL;
    for (let k = 0; k < grains.length; k++) {
      const at = 4 * (corner + Math.floor(k / CELL) * size + k % CELL), share = weight[k] || 1;
      data[at] = 127.5 + 127.5 * faceX[k] / share;
      data[at + 1] = 127.5 + 127.5 * faceY[k] / share;
      data[at + 2] = 255 * (1 - Math.exp(-3.4 * thick[k]));
      data[at + 3] = 255 * grains[k];
    }
  }
  sheet = new THREE.DataTexture(data, size, size);
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.magFilter = THREE.LinearFilter;
  sheet.generateMipmaps = true;
  sheet.needsUpdate = true;
  return sheet;
}
