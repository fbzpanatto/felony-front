import { DataTexture, LinearFilter, MathUtils, RGFormat } from 'three';
import type { RealRoad } from './real-road';

const TEXELS = 2048;
/** A few leaves blow everywhere, so a clean stretch never looks swept. */
const STRAY = .035;
/** A bend turns tighter than this radius, m, and a hairpin turns more than this in one go, rad. */
const BEND = 85, HAIRPIN = 1.7;
/** Bends of one side with less road than this between them count as one, m. */
const JOIN = 14;
const GOLDEN = .618034;

type Sections = readonly Pick<RealRoad['sections'][number], 'meters' | 'tx' | 'tz'>[];
interface Bend { from: number; to: number; side: 1 | -1; turn: number }

const fract = (value: number) => value - Math.floor(value);

/** Bends in the order they come. `side` is the outer edge, as in `reach` of the leaves on the road. */
export function roadBends(sections: Sections): Bend[] {
  const bends: Bend[] = [];
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i], run = b.meters - a.meters;
    const turn = Math.atan2(a.tz * b.tx - a.tx * b.tz, a.tx * b.tx + a.tz * b.tz);
    if (run <= 0 || Math.abs(turn) / run < 1 / BEND) continue;
    // `turn` above zero is a bend to the side of +reach, so the outer edge is the other one.
    const side = turn > 0 ? -1 : 1, last = bends.at(-1);
    if (last && last.side === side && a.meters - last.to < JOIN) {
      last.to = b.meters;
      last.turn += Math.abs(turn);
    } else bends.push({ from: a.meters, to: b.meters, side, turn: Math.abs(turn) });
  }
  return bends.filter(({ turn }) => turn > .22);
}

/** How many leaves lie along each edge of a road, 0 to 1: heaps in most hairpins, some in a few bends, one patch in a few straights and hardly any elsewhere. */
export class LeafSpots {
  private readonly share = new Float32Array(TEXELS * 2).fill(STRAY);
  readonly map: DataTexture;
  readonly span: number;

  constructor(sections: Sections) {
    this.span = sections[sections.length - 1].meters;
    const bends = roadBends(sections);
    // Steps of the golden ratio spread the rich spots along the road. Plain dice would bunch them up.
    let hairpin = 0, curve = 0, straight = 0, clean = 0;
    for (const { from, to, side, turn } of bends) {
      this.lay(clean, from, straight++);
      clean = to;
      if (turn > HAIRPIN) {
        const luck = fract(.13 + GOLDEN * hairpin++);
        if (luck < .68) this.heap(from - 6, to + 10, side, 1 - .3 * luck, .62);
      } else {
        const luck = fract(.47 + GOLDEN * curve++), middle = (from + to) / 2;
        // The wind of the cars leaves them where they brake or where they speed up, seldom along the whole bend.
        if (luck < .34) this.heap(luck < .17 ? from - 8 : middle, luck < .17 ? middle : to + 12, side, .55 + 1.1 * luck, .2);
      }
    }
    this.lay(clean, this.span, straight);
    this.map = new DataTexture(Uint8Array.from(this.share, value => Math.round(255 * value)), TEXELS, 1, RGFormat);
    this.map.minFilter = this.map.magFilter = LinearFilter;
    this.map.needsUpdate = true;
  }

  /** One patch on one side of a straight, for some of the straights. */
  private lay(from: number, to: number, index: number): void {
    const length = to - from, luck = fract(.29 + GOLDEN * index);
    if (length < 45 || luck > (length > 220 ? .7 : .36)) return;
    const size = 16 + 30 * fract(luck * 7.7), at = from + 8 + (length - size - 16) * fract(luck * 13.1);
    this.heap(at, at + size, fract(luck * 29.3) < .5 ? -1 : 1, .5 + .4 * fract(luck * 5.3), .12);
  }

  private heap(from: number, to: number, side: 1 | -1, most: number, across: number): void {
    const step = this.span / TEXELS, fade = 11;
    for (let i = Math.max(0, Math.floor((from - fade) / step)); i <= Math.min(TEXELS - 1, Math.ceil((to + fade) / step)); i++) {
      const at = i * step, level = most * MathUtils.smoothstep(at, from - fade, from + fade) * (1 - MathUtils.smoothstep(at, to - fade, to + fade));
      for (const [edge, amount] of [[side, level], [-side, level * across]]) {
        const k = 2 * i + (edge > 0 ? 1 : 0);
        this.share[k] = Math.max(this.share[k], amount);
      }
    }
  }

  at(side: number, meters: number): number {
    const i = MathUtils.clamp(Math.round(meters / this.span * TEXELS), 0, TEXELS - 1);
    return this.share[2 * i + (side > 0 ? 1 : 0)];
  }

  /** The richer edge around `meters`, for the leaves in the air. */
  around(meters: number): number {
    let most = 0;
    for (let away = -30; away <= 30; away += 15) most = Math.max(most, this.at(1, meters + away), this.at(-1, meters + away));
    return most;
  }
}

/** Shared by the road paint of every mountain. `leafSpotted` at 0 spreads the leaves evenly. */
export const leafUniforms = {
  leafMap: { value: null as DataTexture | null },
  leafSpan: { value: 1 },
  leafSpotted: { value: 0 },
};
/** Leaves around the driven car, 0 to 1. Roads without spots of their own keep 1. */
export const leavesHere = { value: 1 };

export function dressLeaves(spots: LeafSpots | undefined): void {
  leafUniforms.leafMap.value = spots?.map ?? null;
  leafUniforms.leafSpan.value = spots?.span ?? 1;
  leafUniforms.leafSpotted.value = Number(!!spots);
  if (!spots) leavesHere.value = 1;
}
