/** Engine life in the manual gearbox. The limiter cuts the fuel, but after a wrong downshift it is the wheels that turn the engine, and nothing stops them. */
export const engineWear = {
  /** Off, the gearbox refuses the downshift instead. */
  on: true,
};
/** Revs over the redline where valves meet pistons and the engine goes at once. */
export const BURST = 1.5;
/** A car with a broken engine coasts this long before the run ends, s. */
export const WRECK = 2;
/** Pushed by the wheels, parts suffer from a little under the redline. Under power the limiter keeps them safe up to a little over it. */
const PUSHED = .85, POWERED = 1.03, RATE = 6;
/** Below this life the engine loses pull, down to `WORN` of it just before the end. */
const WEAK = .5, WORN = .65;

/** Life lost per second, 1 being a whole engine. `revs` is a share of the redline. */
export function wearRate(revs: number, throttle: number): number {
  if (revs >= BURST) return 1000;
  return RATE * Math.max(0, revs - (throttle > .1 ? POWERED : PUSHED)) ** 3;
}

/** How much harder the engine holds the car back once the wheels turn it past the redline. */
export function overrunDrag(revs: number): number {
  return 1 + 2.5 * Math.max(0, revs - POWERED);
}

/** Share of the drive a worn engine still gives. */
export function enginePull(life: number): number {
  return life <= 0 ? 0 : Math.min(1, WORN + (1 - WORN) * life / WEAK);
}
