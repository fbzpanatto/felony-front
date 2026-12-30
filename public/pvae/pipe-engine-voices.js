// @ts-check
/** Notes of the straight-cut gears behind the gearbox. Each partial is a multiple of the final tooth rate and its strength;
 * `swell` is how much each one breathes, `flutter` how much the pitch shakes and `coast` what is left off the throttle.
 * @typedef {{ coast: number, swell: number, swellSeconds: number, flutter: number, partials: readonly (readonly [ratio: number, gain: number])[] }} GearChord */
/** Belt-driven supercharger: rotor turns per crank turn, air pockets per rotor turn, what the open `bypass` leaves off the throttle,
 * loudness of each harmonic of the whine and the housing it rings through.
 * @typedef {{ ratio: number, lobes: number, bypass: number, hiss: number, uneven: number, partials: readonly number[], scoop: readonly (readonly [hz: number, q: number, gain: number])[] }} Blower */
/** Jet turbine with its own shaft: top whistle in Hz, share of its speed left at `idle`, seconds to spool up and down,
 * share of the roar left off the throttle, each whistle as a multiple of the top one and the bands the roar rings in.
 * `boom` is the punch when the fuel catches, `crackle` the tearing of the hot jet and `flutter` the air that beats back after the lift.
 * @typedef {{ hz: number, idle: number, spoolUp: number, spoolDown: number, coast: number, whistle: readonly (readonly [ratio: number, gain: number])[], roar: readonly (readonly [hz: number, q: number, gain: number])[],
 * boom: number, crackle: number, flutter: readonly [hz: number, gain: number] }} Turbine */
/** Exhaust turbocharger: top whistle in Hz, seconds to spool up, loudness of the whistle and of the rushing air, tone and loudness of the
 * air let out after the lift. `chop` beats that air this many times a second (no blow-off valve); 0 is one clean sigh.
 * @typedef {{ hz: number, lag: number, whistle: number, hiss: number, vent: readonly [hz: number, gain: number], chop: number }} Turbo */
/** Diesel knock: every burn hits the block like a hammer. Loudness, length of the blow and the notes the iron rings with.
 * @typedef {{ level: number, seconds: number, tones: readonly (readonly [hz: number, q: number])[] }} Knock */
/** One engine built from its pipes. Lengths in meters, tones in Hz; `cylinders` lists firing angle over 720 degrees, bank and primary length.
 * `pace` is how fast the crank that is heard turns against the one on the dial. `mouth` is the open end of the tailpipe, `cabin` the shell around the driver, `overrun` the stray burns after the foot lifts.
 * `shift` is how long an upshift takes the drive away and how loud it comes back; `cam` is the rpm where a variable cam takes its tall lobes.
 * @typedef {{ cylinders: readonly (readonly [degrees: number, bank: 0 | 1, meters: number])[], area: number, secondary: readonly [number, number], tail: readonly [number, number], crossover: number,
 * silencer: readonly [hz: number, pass: number], steepness: number, valveSnap: number, turbulence: number, jet: number, trumpet: readonly [number, number],
 * mouth: { reflect: number, radiate: number, body: number, bass: number },
 * airbox: readonly (readonly [hz: number, q: number, gain: number])[],
 * burn: { scatter: number, breath: number, jitter: number },
 * overrun: { stray: number, strength: number, late: number, pump: number, linger: number, popChance: number, pop: number, popSeconds: number, popHiss: number },
 * cabin: { own: number, other: number, floor: number, trim: readonly [number, number], modes: readonly (readonly [hz: number, q: number, gain: number])[] },
 * gears: { teeth: readonly number[], reverse: number, finalTeethPerMeter: number, level: number, chord?: GearChord },
 * blower?: Blower, turbine?: Turbine, turbo?: Turbo, knock?: Knock, pace?: number,
 * shift?: { gap: number, bark: number }, cam?: { rpm: number, fire: number, intake: number },
 * mix: { exhaust: number, intake: number, mechanical: number, level: number, closed: number } }} PipeEngine */

// The owner is choosing between the bavarian sounds. The DEV menu and the test pilot panel switch them; delete the losers afterwards.

/** The first pipe version, tuned from theory alone: brighter and cleaner, with no recording behind it.
 * @type {PipeEngine} */
export const bavarianFirst = {
  cylinders: [
    [0, 0, 0.72], [90, 1, 0.76], [180, 0, 0.745], [270, 1, 0.715],
    [360, 0, 0.765], [450, 1, 0.735], [540, 0, 0.7], [630, 1, 0.75],
  ],
  area: 2.1, secondary: [1.42, 1.55], tail: [0.62, 0.71], crossover: 0.36,
  silencer: [1800, 0.8], steepness: 0.5, valveSnap: 9, turbulence: 0.35, jet: 0.08,
  mouth: { reflect: 2300, radiate: 1500, body: 170, bass: 0.35 },
  trumpet: [0.2, 0.21], airbox: [[180, 0.8, 0.4], [560, 1.1, 0.7], [1050, 1.3, 0.8], [2300, 1, 0.5]],
  burn: { scatter: 0.035, breath: 0.05, jitter: 1 },
  overrun: {
    stray: 0, strength: 0, late: 0, pump: 0.07,
    linger: 0, popChance: 0.16, pop: 0.24, popSeconds: 0.0063, popHiss: 0.35,
  },
  cabin: { own: 0.74, other: 0.42, floor: 34, trim: [6500, Infinity], modes: [] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 20, level: 0.005 },
  mix: { exhaust: 1, intake: 0.09, mechanical: 1, level: 1, closed: 1 },
};

/** Matched to an onboard recording of an E46 GTR with the S62 road engine: dark, uneven, burbling.
 * @type {PipeEngine} */
export const bavarianBurble = {
  // Cross-plane crank, firing order 1-5-4-8-6-3-7-2: each bank fires unevenly, and that is the burble.
  cylinders: [
    [0, 0, 0.763], [90, 1, 0.883], [180, 0, 0.854], [270, 1, 0.755],
    [360, 1, 0.72], [450, 0, 0.671], [540, 1, 0.572], [630, 0, 0.836],
  ],
  area: 1.2, secondary: [1.29, 1.89], tail: [0.602, 0.681], crossover: 0.27,
  silencer: [951, 0.75], steepness: 0.51, valveSnap: 13, turbulence: 0.68, jet: 0.13,
  mouth: { reflect: 1030, radiate: 1440, body: 148, bass: 0.44 },
  trumpet: [0.2, 0.21], airbox: [[180, 0.8, 0.4], [560, 1.1, 0.7], [1050, 1.3, 0.8], [2300, 1, 0.5]],
  burn: { scatter: 0.047, breath: 0.14, jitter: 1.2 },
  overrun: {
    stray: 0.33, strength: 0.2, late: 15, pump: 0.1,
    linger: 0.12, popChance: 0.08, pop: 2.8, popSeconds: 0.013, popHiss: 0.75,
  },
  cabin: { own: 0.3, other: 0.8, floor: 50, trim: [6500, 1890], modes: [[566, 0.72, 0.9], [601, 1.9, 1]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 20, level: 0.005 },
  mix: { exhaust: 1.4, intake: 0.052, mechanical: 1, level: 0.43, closed: 1.3 },
};

/** Matched to an onboard lap of the 2004 M3 GTR race car at the Nürburgring: smooth, bright, with the gears singing over the engine.
 * @type {PipeEngine} */
export const bavarianGears = {
  // BMW P60B40: flat-plane crank, firing order 1-8-3-6-4-5-2-7. Each bank fires evenly, so no burble.
  cylinders: [
    [0, 0, 0.71], [90, 1, 0.812], [180, 0, 0.877], [270, 1, 0.926],
    [360, 0, 0.765], [450, 1, 0.748], [540, 0, 0.891], [630, 1, 0.689],
  ],
  area: 2.7, secondary: [1.5, 2.06], tail: [0.505, 0.869], crossover: 0.046,
  silencer: [1990, 1], steepness: 0.56, valveSnap: 8, turbulence: 2.1, jet: 1.1,
  mouth: { reflect: 1240, radiate: 1180, body: 336, bass: 0.49 },
  trumpet: [0.2, 0.21], airbox: [[180, 0.8, 0.4], [560, 1.1, 0.7], [1050, 1.3, 0.8], [2300, 1, 0.5]],
  burn: { scatter: 0.084, breath: 0.13, jitter: 1.4 },
  overrun: {
    stray: 0.096, strength: 0.76, late: 12, pump: 0.15,
    linger: 0.1, popChance: 0.05, pop: 2, popSeconds: 0.012, popHiss: 0.75,
  },
  cabin: { own: 0.94, other: 0.32, floor: 87, trim: [6450, 4850], modes: [[282, 0.78, 1.3], [1010, 0.74, 0.36], [3660, 0.78, 0.26]] },
  gears: {
    teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 18, level: 0.001,
    chord: {
      coast: 0.093, swell: 0.45, swellSeconds: 0.07, flutter: 0.0012,
      partials: [[1, 0.017], [1.571, 0.0066], [2, 0.019], [3, 0.011], [3.143, 0.0031], [4, 0.0049], [5, 0.0039]],
    },
  },
  mix: { exhaust: 1, intake: 0.043, mechanical: 1, level: 0.33, closed: 1.4 },
};

/** Deora II: supercharged cross-plane V8 behind the driver, breathing out through four short ducts in the tail.
 * Built from the bavarian burble, the closest engine with a recording behind it: same crank family, more air, shorter pipes.
 * @type {PipeEngine} */
export const deoraBlown = {
  // Cadillac Northstar firing order 1-2-7-3-4-5-6-8, odd cylinders on one bank.
  cylinders: [
    [0, 0, 0.595], [90, 1, 0.9], [180, 0, 0.885], [270, 0, 0.794],
    [360, 1, 0.58], [450, 0, 0.55], [540, 1, 0.685], [630, 1, 0.9],
  ],
  area: 1.1, secondary: [1.15, 1.25], tail: [0.574, 0.78], crossover: 0.322,
  silencer: [1530, 0.9], steepness: 0.562, valveSnap: 11, turbulence: 0.95, jet: 0.22,
  mouth: { reflect: 888, radiate: 1010, body: 190, bass: 0.534 },
  trumpet: [0.24, 0.26], airbox: [[150, 0.8, 0.5], [430, 1.1, 0.7], [980, 1.3, 0.6], [2100, 1, 0.4]],
  burn: { scatter: 0.055, breath: 0.14, jitter: 1.3 },
  overrun: {
    stray: 0.2, strength: 0.12, late: 15, pump: 0.1,
    linger: 0.08, popChance: 0.12, pop: 3, popSeconds: 0.014, popHiss: 0.75,
  },
  cabin: { own: 0.627, other: 0.74, floor: 55, trim: [6500, 2300], modes: [[302, 0.8, 0.838], [640, 1.7, 0.412]] },
  gears: { teeth: [13, 16, 19, 21, 23, 25, 27], reverse: 12, finalTeethPerMeter: 19, level: 0.004 },
  // Measured on a supercharged Northstar: 13.3 whines per crank turn, nearly pure, as loud as the exhaust inside the car.
  blower: {
    ratio: 2.22, lobes: 6, bypass: 0.12, hiss: 0.2, uneven: 0.1,
    partials: [0.625, 0.351, 0.319], scoop: [[640, 1.1, 0.8], [1250, 1.2, 1]],
  },
  mix: { exhaust: 1.4, intake: 0.06, mechanical: 1, level: 0.38, closed: 2.3 },
};

/** Mach 6: V8 and jet turbine. Pitch, colour and whistles follow a T-180 lap in Assetto Corsa, youtube.com/watch?v=ITcxyApIOyQ,
 * and the dense scream and the punch on the throttle follow the film, youtube.com/watch?v=5klrQYS-IOU.
 * @type {PipeEngine} */
export const mach6Turbine = {
  pace: 0.92,
  // Cross-plane crank like a stock car: every half turn sounds different, and that fills the scream with close lines.
  cylinders: [
    [0, 0, 0.506], [90, 1, 0.499], [180, 0, 0.572], [270, 1, 0.58],
    [360, 1, 0.672], [450, 0, 0.388], [540, 1, 0.448], [630, 0, 0.68],
  ],
  area: 1.49, secondary: [1.56, 1.58], tail: [0.74, 0.564], crossover: 0.168,
  silencer: [1830, 0.9], steepness: 0.45, valveSnap: 11, turbulence: 0.62, jet: 0.225,
  mouth: { reflect: 713, radiate: 881, body: 154, bass: 0.79 },
  trumpet: [0.24, 0.26], airbox: [[150, 0.8, 0.5], [430, 1.1, 0.7], [980, 1.3, 0.6], [2100, 1, 0.4]],
  burn: { scatter: 0.06, breath: 0.14, jitter: 1.3 },
  overrun: {
    stray: 0.15, strength: 0.147, late: 5, pump: 0.045,
    linger: 0.162, popChance: 0.06, pop: 2.6, popSeconds: 0.014, popHiss: 0.75,
  },
  cabin: { own: 0.306, other: 0.398, floor: 30, trim: [10000, 6020], modes: [[271, 0.8, 0.743], [652, 1.6, 0.817]] },
  gears: { teeth: [14, 17, 20, 23, 25, 27], reverse: 13, finalTeethPerMeter: 19, level: 0.004 },
  turbine: {
    hz: 2900, idle: 0.47, spoolUp: 0.7, spoolDown: 0.6, coast: 0.33,
    whistle: [[1, 0.2], [1.01, 0.12], [0.77, 0.14], [2.45, 0.12]],
    roar: [[95, 0.7, 4.51], [210, 0.8, 3.11], [1050, 1.2, 1.22], [3600, 0.6, 0.991]],
    boom: 1.7, crackle: 2, flutter: [1250, 5],
  },
  mix: { exhaust: 1.4, intake: 0.06, mechanical: 1, level: 0.62, closed: 3.2 },
};
