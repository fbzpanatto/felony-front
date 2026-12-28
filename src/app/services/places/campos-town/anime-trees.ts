import { BufferGeometry, Vector3 } from 'three';
import { mulberry32 } from '../../../models/utils';
import { serraPlace, type SerraPlace } from '../../graphics/serra-place';
import { SerraGrove } from '../real-road/serra-grove';
import { harunaTrees, rastroTrees } from './place-trees';

export const TREE_HEIGHT = 10;

class Araucaria extends SerraGrove {
  constructor(private readonly close: boolean) { super(); }

  protected override branch(a: Vector3, b: Vector3, r0: number, r1: number, sides: number, tone = 1): void {
    if (this.close) return super.branch(a, b, r0, r1, sides, tone);
    if (r0 >= .2) super.branch(a, b, r0, r1, Math.min(sides, 6), tone);
  }

  protected override bough(a: Vector3, b: Vector3, radius: number, sag: number, segments: number): void {
    super.bough(a, b, radius, sag, segments > 2 ? (this.close ? 4 : 2) : 1);
  }
}

class TownGrove extends SerraGrove {
  pine(): void {
    const dice = mulberry32(12354);
    this.branch(new Vector3(0, -.45, 0), new Vector3(0, 9.62, 0), .27, .023, 6);
    for (let i = 0; i < 38; i++) {
      const t = i / 38;
      const a = i * 2.4 + dice() * .28;
      const direction = new Vector3(Math.cos(a), 0, Math.sin(a));
      const reach = (.32 + 1.39 * (1 - t)) * (.82 + dice() * .28);
      const top = new Vector3(0, 1.86 + t * 7.58, 0);
      const tip = top.clone().addScaledVector(direction, reach);
      tip.y += .19 + dice() * .28;
      this.bough(top, tip, .089 - t * .056, .79 - .55 * t, 1);
      const light = .58 + .28 * t + .1 * dice();
      this.spray(tip, 1.18 + reach, 1.06 + .5 * reach, 1, [.84 * light, light, 1.1 * light], direction, .53);
    }
    this.spray(new Vector3(0, 9.55, 0), 1.27, 1.4, 1, [1, 1, .94], new Vector3(0, 1, 0));
  }

  roundCrown(): void {
    const dice = mulberry32(1729);
    this.branch(new Vector3(0, -.45, 0), new Vector3(0, 4.62, 0), .39, .17, 7);
    for (let i = 0; i < 18; i++) {
      const t = i / 18, angle = i * 2.4 + dice() * .24;
      const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle));
      const start = new Vector3(0, 2.9 + 1.54 * t, 0);
      const tip = radial.clone().multiplyScalar((2.66 - 2.15 * t * t) * (.84 + dice() * .28));
      tip.y = 4.14 + 4.13 * t + dice() * .86;
      this.bough(start, tip, .174 - .076 * t, 1.6, 3);
      const fork = start.clone().lerp(tip, 2 / 3);
      fork.y -= 1.6 * 2 / 9;
      const side = tip.clone().add(new Vector3(-radial.z, -.55, radial.x));
      this.bough(fork, side, .062, .52, 2);
      const light = .56 + .43 * t;
      this.spray(tip, 3.34, 2.7, 0, [light, light, .84 * light], radial);
      this.spray(side, 1.93, 1.56, 0, [.9 * light, .89 * light, .82 * light], radial);
    }
  }
}

const models: Partial<Record<SerraPlace, BufferGeometry[]>> = {};

export function townTreeModels(place = serraPlace()): BufferGeometry[] {
  return models[place] ??= place === 'haruna' ? harunaTrees() : place === 'rastro' ? rastroTrees(townTreeModels('campos')) : camposTrees();
}

function camposTrees(): BufferGeometry[] {
  const close = new Araucaria(true), middle = new Araucaria(false);
  for (const tree of [close, middle]) tree.araucaria(0, 0, 0, TREE_HEIGHT, 345, true);
  const pine = new TownGrove(), broad = new TownGrove();
  pine.pine();
  broad.roundCrown();
  return [close, middle, pine, broad].map(tree => tree.geometry()!);
}
