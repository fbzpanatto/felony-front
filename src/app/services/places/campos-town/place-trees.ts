import { Vector3, type BufferGeometry } from 'three';
import { mulberry32 } from '../../../models/utils';
import { SerraGrove } from '../real-road/serra-grove';

const point = (x: number, y: number, z: number) => new Vector3(x, y, z);
const up = point(0, 1, 0);

/** Same ten-metre box and tuft brushes as the Campos trees, so the atlas, budget and shadows need no change. */
class PlaceGrove extends SerraGrove {
  /** Sugi and larch: a tall narrow spire. */
  spire(): this {
    const dice = mulberry32(3390);
    this.branch(point(0, -.45, 0), point(0, 9.7, 0), .23, .02, 6);
    for (let i = 0; i < 40; i++) {
      const t = i / 40, a = i * 2.4 + dice() * .3;
      const direction = point(Math.cos(a), 0, Math.sin(a));
      const reach = (.12 + .82 * (1 - t) ** .8) * (.8 + dice() * .3);
      const root = point(0, 1.7 + t * 7.7, 0);
      const tip = root.clone().addScaledVector(direction, reach);
      tip.y -= .1 + .2 * (1 - t);
      this.bough(root, tip, .06 - t * .035, .16, 1);
      const light = .55 + .33 * t + .12 * dice();
      this.spray(tip, .82 + .78 * (1 - t), 1.42 - .4 * t, 1, [light, light, light], direction, .42);
    }
    this.spray(point(0, 9.5, 0), .62, 1.3, 1, [1, 1, 1], up);
    return this;
  }

  /** Japanese maple: a low fork under flat layered pads with sky between them. */
  maple(): this {
    const dice = mulberry32(8033);
    this.branch(point(0, -.45, 0), point(.12, 2.1, 0), .33, .21, 7);
    for (const [height, radius, count, turn] of [[4.1, 3.15, 7, 0], [5.8, 2.75, 6, .5], [7.4, 1.85, 5, .2], [8.75, .7, 3, .9]]) {
      for (let i = 0; i < count; i++) {
        const a = (i + turn + dice() * .35) * Math.PI * 2 / count;
        const direction = point(Math.cos(a), .35, Math.sin(a));
        const tip = point(Math.cos(a) * radius, height + (dice() - .5) * .7, Math.sin(a) * radius).multiplyScalar(.94 + dice() * .1);
        this.bough(point(.12, 1.95 + .32 * (height - 4), 0), tip, .15 - .012 * height, .5, 2);
        const light = .5 + .055 * height + .1 * dice();
        this.spray(tip, 3.05 - .09 * height, 1.62, 0, [light, light, light], direction, .55);
        const inner = tip.clone().multiplyScalar(.52).setY(tip.y + .16);
        if (i % 2) this.spray(inner, 2.35, 1.3, 0, [.8 * light, .8 * light, .8 * light], direction, .5);
      }
    }
    return this;
  }

  /** Atlantic forest crown: a bare trunk under a deep, closed dome. */
  canopy(): this {
    const dice = mulberry32(3907);
    this.branch(point(0, -.45, 0), point(.1, 4.4, .05), .36, .19, 7, .85);
    for (let i = 0; i < 24; i++) {
      const t = i / 24, a = i * 2.4 + dice() * .3;
      const radial = point(Math.cos(a), 0, Math.sin(a));
      const root = point(.1, 3 + 1.7 * t, .05);
      const tip = radial.clone().multiplyScalar(3.35 * Math.sqrt(1 - t * t * .93) * (.8 + dice() * .28));
      tip.y = 4.6 + 4.1 * t + dice() * .5;
      if (i < 15) this.bough(root, tip, .17 - .07 * t, 1.1, 2);
      const light = .44 + .5 * t + .08 * dice();
      this.spray(tip, 3.3 + .5 * dice(), 2.6, 0, [light, light, light], radial, .52);
    }
    return this;
  }

  /** Palmito palm; short and wide it reads as a tree fern. */
  palm(): this {
    const dice = mulberry32(5519);
    this.branch(point(0, -.45, 0), point(.18, 7.35, 0), .17, .11, 6, 1.35);
    const crown = point(.18, 7.5, 0);
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4 + dice() * .2, lift = i / 15;
      const out = point(Math.cos(a), 0, Math.sin(a)), side = point(-out.z, 0, out.x);
      const reach = 2.75 + dice() * .5;
      const spine = (t: number) => crown.clone().addScaledVector(out, reach * (t - .16 * t * t * (1 - lift)))
        .setY(7.5 + (.9 + 1.9 * lift) * t - (2.7 - .7 * lift) * t * t);
      const light = .66 + .42 * lift;
      for (let k = 0; k < 6; k++) {
        const t = k / 6, base = spine(t), next = spine(t + 1 / 6), width = .74 * Math.sin(Math.PI * (.14 + .8 * t));
        for (const hand of [-1, 1]) {
          const leaf = next.clone().addScaledVector(side, hand * width).addScaledVector(up, -.36 * width);
          this.blade(base, next, leaf, [.42 * light, 3.5 * light, 3.1 * light], point(hand * side.x * .45, .9, hand * side.z * .45));
        }
      }
    }
    return this;
  }
}

/** Order: species 0 close and middle, species 1, species 2. */
export function harunaTrees(): BufferGeometry[] {
  const maple = new PlaceGrove().maple().geometry()!;
  return [maple, maple, new PlaceGrove().spire().geometry()!, maple];
}

export function rastroTrees([close, middle]: readonly BufferGeometry[]): BufferGeometry[] {
  return [close, middle, new PlaceGrove().palm().geometry()!, new PlaceGrove().canopy().geometry()!];
}
