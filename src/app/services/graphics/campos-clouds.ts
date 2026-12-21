import { DataTexture, LinearFilter, RepeatWrapping } from 'three';
import { mulberry32 } from '../../models/utils';

const WIDTH = 3072, HEIGHT = 384;
let sky: DataTexture | undefined;

export function camposClouds(): DataTexture {
  if (sky) return sky;
  const data = new Uint8Array(WIDTH * HEIGHT * 4);
  const dice = mulberry32(10213);

  // RG stores the local slope for moving sunlight. B also feeds the water and bodywork reflections.
  function lobe(cx: number, cy: number, rx: number, ry: number, light: number) {
    const drift = (dice() - .5) * .39;
    const phase = dice() * 6.28;
    const end = Math.min(HEIGHT - 2, cy + ry);
    for (let y = Math.max(0, Math.ceil(cy - ry)); y <= end; y++) {
      const v = (y - cy) / ry;
      const span = 1 - v * v;
      const r = rx * Math.sqrt(Math.max(0, span));
      const center = cx + drift * (y - cy) + Math.sin(y * .51 + phase) * Math.min(.92, .09 * r);
      for (let x = Math.ceil(center - r); x <= center + r; x++) {
        const u = (x - center) / rx;
        const z = span - u * u;
        const i = (y * WIDTH + (x + WIDTH) % WIDTH) * 4;
        data[i] = 127 + 126 * u;
        data[i + 1] = 127 + 126 * v;
        data[i + 2] = Math.min(255, light * (226 + 29 * z));
        data[i + 3] = 255;
      }
    }
  }

  function plume(x: number, y: number, w: number, h: number, light: number) {
    for (let i = 0; i < 8; i++) {
      const a = (i + dice() * .65) * .47 - .25;
      const r = .12 + dice() * .30;
      const px = x + w * Math.cos(a) * (1 - r * .56);
      const py = y + h * Math.sin(a) * (1 - r * .46);
      const width = w * r, height = h * r;
      const tone = light * (.96 + .08 * dice());

      if (width < 2) continue;
      for (let j = 0; j < 4; j++) {
        const b = a + (dice() - .5) * 2.7;
        const size = .16 + .31 * dice();
        lobe(px + Math.cos(b) * width * .86, py + Math.sin(b) * height * .86,
          width * size, height * size, tone * (.92 + .16 * dice()));
      }
      lobe(px, py, width * .96, height * .96, tone);
    }
    lobe(x, y, w * .96, h * .96, light);
  }

  function bank(x: number, y: number, w: number, h: number) {
    const peak = dice() * .96 - .48;
    const tilt = (dice() - .5) * .18;
    const count = w > 170 ? 7 : 4;
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < count; i++) {
        const t = (i + .54 * dice()) * 2 / count - .91;
        const arch = Math.max(.1, 1 - Math.abs(t - peak));
        const rise = h * (.16 + .84 * arch) * (.68 + .36 * dice()) * (row ? .51 : 1);
        const foot = y + h * (tilt * t + .06 * dice() - row * .06);
        const radius = w * (.095 + .059 * dice()) + rise * .13;
        const center = x + t * w * .45;
        const crown = Math.min(rise * .58, radius * 1.08);
        const tone = row ? .55 + dice() * .21 : .88 + dice() * .085;
        if (rise > 2 * crown) lobe(center, foot + rise * .39, radius, rise * .51, .74);
        plume(center, foot + rise - crown, radius, crown, tone);
      }
    }
    for (let i = 0; i < 11; i++) {
      const t = dice() * 2 - 1;
      const width = w * (.024 + .081 * dice());
      const foot = y + h * (tilt * t - .13 * dice());
      lobe(x + t * w * .5, foot, width, width * (.072 + .19 * dice()), .48 + .23 * dice());
    }
  }

  for (const [x, y, w, h] of [
    [225, 141, 378, 174], [546, 222, 174, 85], [829, 129, 328, 166],
    [1160, 182, 216, 96], [1445, 132, 341, 158], [1800, 217, 281, 104],
    [2091, 124, 244, 79], [2386, 145, 329, 169], [2760, 117, 245, 107],
  ]) bank(x, y, w, h);
  for (let i = 0; i < 24; i++) {
    bank((i + dice() * .83) * WIDTH / 24, 59 + dice() * 55, 44 + dice() * 121, 8 + dice() * 36);
  }
  for (let i = 0; i < 34; i++) {
    const width = 3 + 12 * dice();
    const x = dice() * WIDTH, y = 117 + dice() * 158;
    for (let j = 0; j < 6; j++) {
      lobe(x + dice() * width * 2, y + dice() * 4, width * (.3 + .34 * dice()), width * (.12 + .25 * dice()), .95);
    }
  }
  sky = new DataTexture(data, WIDTH, HEIGHT);
  sky.wrapS = RepeatWrapping;
  sky.minFilter = sky.magFilter = LinearFilter;
  sky.needsUpdate = true;
  return sky;
}
