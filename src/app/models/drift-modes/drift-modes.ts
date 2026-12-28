const DEG = Math.PI / 180;
const KMH = 1 / 3.6;

/** One trial drift. Angles in radians; pushes are shares of the grip under each axle. */
export interface DriftMode {
  /** Front wheel: furthest angle, share that turns by itself towards where the car travels, angle a full stick adds, speed (rad/s). */
  readonly lock: number;
  readonly follow: number;
  readonly hand: number;
  readonly turnRate: number;
  /** Most the front axle pushes, and the slip angle where it is nearly all there. */
  readonly front: number;
  readonly frontSoft: number;
  /** Rear push at once, what it adds as the slide opens, and the share a floored pedal takes away. */
  readonly rear: number;
  readonly dig: number;
  readonly power: number;
  /** 1 = the rear loosens in step with the pedal; above it, half a pedal already does most of it. */
  readonly early: number;
  /** Seconds for the rear tyres to follow the pedal. */
  readonly spinLag: number;
  /** Resistance to rotation, 1 = weight right over the axles, and how strongly the swing is calmed, per second. */
  readonly inertia: number;
  readonly calm: number;
  /** Most speed a powered slide gives away, in m/s². */
  readonly bleed: number;
  /** How fast the same line is driven, at a crawl and on a fast road: 1.2 = 20% more speed on the same curve, 44% more grip. */
  readonly tempo: number;
  readonly tempoFast: number;
  /** Share of the engine left to gain speed in a slide, fading out at `top`, m/s. */
  readonly surge: number;
  readonly top: number;
  /** While the handbrake opens the slide: speed the tyres take away, 1 = all of it, and share of the body's weight that resists the turn at a crawl. */
  readonly drag: number;
  readonly pivot: number;
  /** Side changes, all 0 = as light as the pendulum's. Seconds the weight takes to reach the front tyres, and a gain in pull to be felt whole. */
  readonly lean: number;
  readonly ease: number;
  /** On a fast road: body weight added against the swing, and share of the wheel's throw across that goes away. */
  readonly heft: number;
  readonly tame: number;
  /** Share of the speed lost in a swing that the pedal does not give back. */
  readonly scrub: number;
  /** Most the whole car is pulled sideways, against what its tyres hold when driven straight. */
  readonly bite: number;
  /** Grip the car is given back with when the slide ends, against the game's own. */
  readonly landing: number;
  /** How much lighter the longest cars swing on the handbrake, so a short pull opens them like any other. */
  readonly long: number;
  /** How much of the workshop's drift tyre and differential is felt. */
  readonly parts: number;
  /** A real hit ends the slide, so the tail does not throw the car back across the road. */
  readonly yields: boolean;
  /** Grip left on loose ground, where the tyres may let go without the handbrake; absent = only the handbrake opens a slide. */
  readonly gravel?: number;
  /** How much harder braking loads the nose, and the engine share an AWD car sends to the rear. */
  readonly dive?: number;
  readonly awd?: number;
  /** Share of the sideways pull that waits while the body swings across, so both ends swing around the middle instead of the nose around the tail. */
  readonly glide?: number;
}

/** Heavy body: slow to swing, and the swing carries it across. Approved as it is: derive from it, never tune it. */
const pendulum: DriftMode = {
  lock: 62 * DEG, follow: 0.63, hand: 17.2 * DEG, turnRate: 5, front: 1.2, frontSoft: 11.7 * DEG,
  rear: 0.2, dig: 2.17, power: 0.62, early: 3.57, spinLag: 0.3, inertia: 1.7, calm: 1.11, bleed: 0.4,
  tempo: 1, tempoFast: 1, surge: 0, top: 1, drag: 1, pivot: 1, lean: 0, ease: 0, heft: 0, tame: 0, scrub: 0, bite: Infinity, landing: 1, long: 0, parts: 0, yields: false,
};

/** The pendulum's own line driven faster: gains speed when slow, keeps it when fast. */
const swift: DriftMode = {
  ...pendulum, tempo: 1.2, tempoFast: 1.5, surge: 0.8, top: 95 * KMH, drag: 0.2, pivot: 0.6, bleed: 0.1,
};

/** The swift one with weight: a side change takes time, costs speed and never jolts. */
const weighty: DriftMode = { ...swift, tempoFast: 1.3, lean: 0.1, ease: 0.5, heft: 1.1, tame: 0.8, scrub: 0.6, bite: 1.2, landing: 3, long: 0.4, parts: 0.4, yields: true };

/** Gravel: braking, a flick or the pedal loosens the tail by itself. On tarmac it drives as the weighty one. */
const rally: DriftMode = {
  ...weighty, gravel: 0.8, dive: 2, awd: 0.6, follow: 0.8, hand: 0.25, front: 1.2, rear: 0.15, dig: 2.8, power: 0.45,
  inertia: 1, heft: 0.3, calm: 1.8, lean: 0.02,
};

/** The weighty one with a live tail: in a side change the rear swings out as far as the front. */
const swing: DriftMode = { ...weighty, heft: 0.7, glide: 0.7 };

/** By CONFIG.DRIFT_MODE; 0 is the base physics. */
export const DRIFT_MODES: readonly (DriftMode | undefined)[] = [undefined, pendulum, swift, weighty, rally, swing];
/** What a rally car does on the paved stretches of its stage. */
export const TARMAC = weighty;
