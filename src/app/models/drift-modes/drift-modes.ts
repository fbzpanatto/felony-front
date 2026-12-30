const DEG = Math.PI / 180;
const KMH = 1 / 3.6;

/** The player's drift ("Pêndulo D"), chosen by driving. Angles in radians; pushes are shares of the grip under each axle. */
export const DRIFT = {
  /** Front wheel: furthest angle, share that turns by itself towards where the car travels, angle a full stick adds, speed (rad/s). */
  lock: 62 * DEG,
  follow: 0.63,
  hand: 0.34,
  turnRate: 3,
  /** Most the front axle pushes, and the slip angle where it is nearly all there. */
  front: 1.1,
  frontSoft: 11.7 * DEG,
  /** Rear push at once, what it adds as the slide opens, and the share a floored pedal takes away. */
  rear: 0.18,
  dig: 2.05,
  power: 0.6,
  /** 1 = the rear loosens in step with the pedal; above it, half a pedal already does most of it. */
  early: 3.57,
  /** Seconds for the rear tyres to follow the pedal. */
  spinLag: 0.3,
  /** Resistance to rotation, 1 = weight right over the axles, and how strongly the swing is calmed, per second. */
  inertia: 1.7,
  calm: 1.3,
  /** Most speed a powered slide gives away, in m/s². */
  bleed: 0.1,
  /** How fast the same line is driven, at a crawl and on a fast road: 1.2 = 20% more speed on the same curve, 44% more grip. */
  tempo: 1.2,
  tempoFast: 1.3,
  /** Share of the engine left to gain speed in a slide, fading out at `top`, m/s. */
  surge: 0.8,
  top: 95 * KMH,
  /** While the handbrake opens the slide: speed the tyres take away, 1 = all of it, and share of the body's weight that resists the turn at a crawl. */
  drag: 0.2,
  pivot: 0.4,
  /** Seconds the weight takes to reach the front tyres, and a gain in pull to be felt whole. */
  lean: 0.15,
  ease: 0.5,
  /** On a fast road: body weight added against the swing, and share of the wheel's throw across that goes away. */
  heft: 0.9,
  tame: 0.6,
  /** Share of the speed lost in a swing that the pedal does not give back. */
  scrub: 1,
  /** Most the whole car is pulled sideways, against what its tyres hold when driven straight. */
  bite: 1.35,
  /** Grip the car is given back with when the slide ends, against the game's own. */
  landing: 3,
  /** How much lighter the longest cars swing on the handbrake, so a short pull opens them like any other. */
  long: 0.4,
  /** How much of the workshop's drift tyre and differential is felt. */
  parts: 0.4,
  /** Share of the grip a spinning rear tyre has left that pulls the car into the bend the way its nose points, so the pedal draws the line along with the front wheels. */
  shove: 1,
  /** Share of the sideways pull that waits once the wheel is thrown across to change sides: the car keeps going where it was going while the body swings around its middle, and a corner keeps the whole pull. */
  carry: 0.8,
  /** Share of what `carry` holds back that returns once the body has passed the middle, so the car takes the new bend instead of running straight on. */
  regain: 0.5,
  /** Metres the third-person camera moves to the outside of a wide slide. */
  sway: 3,
};
