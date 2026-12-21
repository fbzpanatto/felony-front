import { Vector3 } from 'three';

const MASTER = [
  0x0d0b1a, 0x1c1a33, 0x2e2c4a, 0x45455e, 0x626277, 0x858496, 0xaaa8b3, 0xd0ccd0, 0xf2ece4,
  0x0f2a22, 0x1a3d2a, 0x275634, 0x3b6f38, 0x5a8a3c, 0x82a644, 0xb0c45a, 0xdcd977,
  0x2a1a1a, 0x45291f, 0x663d26, 0x8a5a33, 0xb07d47, 0xd1a565,
  0x0e2238, 0x173a5c, 0x22577e, 0x3478a0, 0x5299bd, 0x80bdd6, 0xb6dcea,
  0x4a1626, 0x7a2131, 0xad3135, 0xd9533a, 0xf08a4b, 0xf7bd6a, 0xffe9a8,
  0x3a1e44, 0x5e2d5c, 0x8c4372, 0xc0608a,
  0x1f4f4f, 0x2f7a6c, 0x4fa58a, 0x8fd1a8,
  0x6d6558, 0x948a76, 0xbdb29a, 0x3d3830, 0x544c40, 0x24273a, 0x33374b, 0x4a4e62,
  0x0a0f1f, 0x10142a, 0x161d3a, 0x1e2748,
  0x4f5f72, 0x5d7385, 0x7e95a8, 0xa9bccd, 0x6f8a8c, 0x4f4a66, 0x6a5a72, 0x8a6a78, 0xa77f88,
  0xff6fae, 0x6fe3ff, 0xc6f24e, 0xfff6d8,
];

export const SWATCH_COUNT = MASTER.length;

const DUSK = new Vector3(1.06, .9, .86);
const NIGHT = new Vector3(.8, .87, 1.1);

function oklab(r: number, g: number, b: number, out: Vector3): Vector3 {
  const lin = (c: number) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
  const [lr, lg, lb] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(.4122214708 * lr + .5363325363 * lg + .0514459929 * lb);
  const m = Math.cbrt(.2119034982 * lr + .6806995451 * lg + .1073969566 * lb);
  const s = Math.cbrt(.0883024619 * lr + .2817188376 * lg + .6299787005 * lb);
  return out.set(
    .2104542553 * l + .793617785 * m - .0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s,
  );
}

export class PixelSwatches {
  readonly colors = MASTER.map(() => new Vector3());
  readonly lab = MASTER.map(() => new Vector3());
  private key = NaN;

  update(night: number): void {
    const key = Math.round(night * 64);
    if (key === this.key) return;
    this.key = key;
    const dusk = 4 * night * (1 - night);
    const tint = new Vector3(1, 1, 1).lerp(NIGHT, night * night).lerp(DUSK, dusk * .7);
    MASTER.forEach((hex, i) => {
      const c = this.colors[i].set((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255)
        .multiply(tint).clampScalar(0, 1);
      oklab(c.x, c.y, c.z, this.lab[i]);
    });
  }
}
