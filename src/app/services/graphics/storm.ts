import { Vector3 } from 'three';

/** Thunder on its way: the bang of a strike comes later than its light. */
export interface Thunder { wait: number; far: number }

const SOUND = 343;
/** Shortest and longest wait between two strikes, as shares of the usual one. */
const GAP = [.4, 1.6] as const;
/** The first strike comes early, so nobody wonders if the storm works. */
const FIRST = [3, 7] as const;
/** The light of one strike is over after this, s. Long enough that two strikes never share a second. */
const LAST = 1.6;
/** The base of the cloud over the road, m. */
const CLOUD = 900;

const between = ([from, to]: readonly [number, number]) => from + (to - from) * Math.random();

/** Lightning of the rain trial: when it strikes, where, and how bright the cloud is right now. The picture and the sound read it. */
export class Storm {
  /** Light over the land now, 0 to about 1. */
  flash = 0;
  /** Light of the channel itself, 0 while the strike stays inside the cloud. */
  bolt = 0;
  /** Compass bearing of the strike, its height on the sky as a slope, and the dice of its shape. */
  bearing = 0;
  tall = 1;
  seed = 0;
  readonly toward = new Vector3(0, .5, 1);
  readonly thunder: Thunder[] = [];
  /** True while it rains hard enough to strike. */
  brewing = false;
  /** Seconds to the first strike, then the share of the usual wait that is left. */
  private soon = between(FIRST);
  private wait = 0;
  private age = LAST;
  private strong = 0;
  private bare = false;
  private strokes: readonly { at: number; power: number }[] = [];
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)');

  rest(): void {
    this.flash = this.bolt = this.thunder.length = 0;
    this.age = LAST;
    this.soon = between(FIRST);
    this.wait = 0;
    this.brewing = false;
  }

  /** @param rate strikes per minute. @param ahead bearing of the view, so most strikes land where the player looks. */
  update(dt: number, rain: number, downpour: boolean, rate: number, ahead: number): void {
    this.brewing = rain >= .5 && rate > 0;
    if (!this.brewing) {
      this.flash = this.bolt = 0;
      return;
    }
    this.age += dt;
    this.soon -= dt;
    this.wait -= dt * rate / 60;
    if (this.soon <= 0 && this.wait <= 0 && this.age >= LAST) this.strike(downpour, ahead);
    const { age, strong } = this;
    if (age >= LAST) {
      this.flash = this.bolt = 0;
      return;
    }
    // Whoever asked the system for less motion gets one soft swell.
    if (this.calm.matches) {
      this.flash = .3 * strong * Math.sin(Math.PI * age / LAST) ** 2;
      this.bolt = 0;
      return;
    }
    let snap = 0, glow = 0;
    for (const { at, power } of this.strokes) {
      if (age < at) continue;
      snap += power * Math.exp(-(age - at) / .05);
      glow += power * Math.exp(-(age - at) / .24);
    }
    this.flash = strong * (.72 * snap + .28 * glow);
    this.bolt = this.bare ? Math.min(1, snap + .25 * glow) : 0;
  }

  /** @param far metres to the strike, drawn from the kind of rain when left out. */
  strike(downpour: boolean, ahead: number, far = downpour ? 260 + 2900 * Math.random() ** 1.5 : 900 + 5200 * Math.random()): void {
    this.wait = between(GAP);
    this.age = 0;
    this.seed = Math.floor(Math.random() * 400);
    this.bearing = ahead + (Math.random() < .7 ? 1.5 : 2 * Math.PI) * (Math.random() - .5);
    this.tall = Math.min(1.5, Math.max(.3, CLOUD / far));
    this.toward.set(Math.sin(this.bearing), .35 + .4 * this.tall, Math.cos(this.bearing)).normalize();
    this.strong = 1 / (1 + far / 3600);
    this.bare = Math.random() < (downpour ? .7 : .55);
    // Never more than three flashes in a second, which is the limit for people with light-sensitive epilepsy.
    const second = .12 + .1 * Math.random();
    this.strokes = [{ at: 0, power: 1 }, { at: second, power: .45 + .45 * Math.random() }, { at: second + .16 + .2 * Math.random(), power: Math.random() < .5 ? .2 + .5 * Math.random() : 0 }];
    this.thunder.push({ wait: far / SOUND, far });
  }
}

export const storm = new Storm();
