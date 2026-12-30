// @ts-check
// Cars with eight and twelve cylinders. Every voice is fitted to the levels measured in the recording it names; the firing order is the real one.

/** @typedef {import('./pipe-engine-voices.js').PipeEngine} PipeEngine */

/** Ford Coyote 5.0 of the Mustang GT: cross-plane V8.
 * Matched to youtube.com/watch?v=UcvnUEOBBug.
 * @type {PipeEngine} */
export const coyoteV8 = {
  cylinders: [
    [0, 0, 0.748], [90, 1, 0.576], [180, 0, 0.944], [270, 1, 0.804],
    [360, 1, 0.607], [450, 0, 0.799], [540, 1, 0.975], [630, 0, 0.435],
  ],
  area: 1.75, secondary: [1.26, 1.5], tail: [0.804, 0.821], crossover: 0.343,
  silencer: [2580, 0.576], steepness: 0.205, valveSnap: 10.9, turbulence: 0.523, jet: 0.0307,
  mouth: { reflect: 3410, radiate: 1200, body: 160, bass: 0.544 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0476, breath: 0.133, jitter: 0.664 },
  overrun: { stray: 0.0719, strength: 0.0639, late: 12, pump: 0.2, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.558, other: 0.654, floor: 46.7, trim: [4150, 2210], modes: [[157, 0.897, 0.403], [649, 1.72, 1.26]] },
  gears: { teeth: [13, 16, 19, 21, 23, 25, 27], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.1, bark: 0.6 },
  mix: { exhaust: 1.3, intake: 0.0261, mechanical: 1, level: 0.498, closed: 1.62 },
};

/** Chevrolet LS1 of the Corvette C5: cross-plane V8.
 * Matched to youtube.com/watch?v=90T43zGO3m4.
 * @type {PipeEngine} */
export const corvetteLs1 = {
  cylinders: [
    [0, 0, 0.639], [90, 1, 0.763], [180, 0, 0.662], [270, 1, 0.756],
    [360, 1, 0.647], [450, 0, 0.76], [540, 1, 0.618], [630, 0, 0.771],
  ],
  area: 1.1, secondary: [1.43, 1.5], tail: [0.655, 0.766], crossover: 0.316,
  silencer: [3960, 0.486], steepness: 0.325, valveSnap: 13.3, turbulence: 0.53, jet: 0.0383,
  mouth: { reflect: 2210, radiate: 1370, body: 138, bass: 0.533 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.03, breath: 0.12, jitter: 1.2 },
  overrun: { stray: 0.0983, strength: 0.131, late: 12, pump: 0.2, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.299, other: 0.543, floor: 45.9, trim: [8550, 9160], modes: [[207, 0.618, 0.386], [1180, 0.662, 0.778]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.11, bark: 0.4 },
  mix: { exhaust: 1.3, intake: 0.08, mechanical: 1, level: 0.86, closed: 1.72 },
};

/** Chrysler 440 Magnum of the 1969 Charger: big slow cross-plane V8.
 * Matched to youtube.com/watch?v=JMQJrSSrUUE.
 * @type {PipeEngine} */
export const magnum440 = {
  cylinders: [
    [0, 0, 0.651], [90, 1, 0.597], [180, 1, 0.755], [270, 0, 1.03],
    [360, 1, 0.661], [450, 0, 0.671], [540, 0, 0.483], [630, 1, 0.667],
  ],
  area: 1.79, secondary: [1.81, 1.43], tail: [0.544, 0.515], crossover: 0.4,
  silencer: [700, 0.17], steepness: 0.408, valveSnap: 10.8, turbulence: 0.817, jet: 0.0253,
  mouth: { reflect: 2110, radiate: 645, body: 104, bass: 1.82 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0498, breath: 0.25, jitter: 1.28 },
  overrun: { stray: 0.158, strength: 0.121, late: 12, pump: 0.129, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.497, other: 0.598, floor: 40.9, trim: [3980, 1690], modes: [[250, 0.5, 0.773], [934, 0.4, 0.0312]] },
  gears: { teeth: [15, 21, 27], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.2, bark: 0.3 },
  mix: { exhaust: 1.3, intake: 0.0314, mechanical: 1, level: 0.296, closed: 1.96 },
};

/** Chevrolet small block of the old G-series van.
 * Matched to youtube.com/watch?v=Mg3xoj9O-8c.
 * @type {PipeEngine} */
export const smallBlockVan = {
  cylinders: [
    [0, 0, 0.339], [90, 1, 0.308], [180, 1, 0.566], [270, 0, 0.343],
    [360, 1, 0.336], [450, 0, 0.374], [540, 0, 0.309], [630, 1, 0.386],
  ],
  area: 1.81, secondary: [1.13, 2.15], tail: [0.455, 1.08], crossover: 0.5,
  silencer: [901, 0.178], steepness: 0.306, valveSnap: 6.12, turbulence: 0.682, jet: 0.33,
  mouth: { reflect: 1230, radiate: 1000, body: 216, bass: 0.5 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0587, breath: 0.04, jitter: 2.66 },
  overrun: { stray: 0.275, strength: 0.196, late: 12, pump: 0.2, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.532, other: 0.634, floor: 44.4, trim: [14000, 1100], modes: [[162, 0.5, 0.554], [814, 2.13, 0.182]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.2, bark: 0 },
  mix: { exhaust: 1.3, intake: 0.0954, mechanical: 1, level: 1.39, closed: 4.66 },
};

/** Ford 5.4 Triton of the SVT Lightning: cross-plane V8 with a supercharger on top.
 * Matched to youtube.com/watch?v=aHNeHrppZac.
 * @type {PipeEngine} */
export const lightningV8 = {
  cylinders: [
    [0, 0, 0.799], [90, 0, 0.548], [180, 1, 0.473], [270, 0, 0.475],
    [360, 1, 0.577], [450, 1, 0.759], [540, 0, 0.689], [630, 1, 0.519],
  ],
  area: 1.06, secondary: [1.44, 1.72], tail: [0.895, 1.05], crossover: 0.468,
  silencer: [250, 0.859], steepness: 0.4, valveSnap: 7.85, turbulence: 1.4, jet: 0.0712,
  mouth: { reflect: 1180, radiate: 1690, body: 212, bass: 0.644 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0615, breath: 0.114, jitter: 1.47 },
  overrun: { stray: 0.166, strength: 0.27, late: 12, pump: 0.1, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.584, other: 0.481, floor: 44.9, trim: [6010, 2940], modes: [[264, 0.509, 0.457], [715, 1.39, 1.18]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.14, bark: 0.5 },
  blower: { ratio: 2.1, lobes: 6, bypass: 0.12, hiss: 0.6, uneven: 0.1, partials: [0.4, 0.16, 0.134], scoop: [[640, 1.1, 0.8], [1250, 1.2, 1]] },
  mix: { exhaust: 1.3, intake: 0.0612, mechanical: 1, level: 1.06, closed: 4.4 },
};

/** Ferrari F120A of the F40: flat-plane V8 with two turbos.
 * Matched to youtube.com/watch?v=Dc4YK_PKGmQ.
 * @type {PipeEngine} */
export const f40V8 = {
  cylinders: [
    [0, 0, 0.512], [90, 1, 0.462], [180, 0, 0.462], [270, 1, 0.44],
    [360, 0, 0.569], [450, 1, 0.614], [540, 0, 0.513], [630, 1, 0.412],
  ],
  area: 3.5, secondary: [1.29, 1.47], tail: [0.537, 0.702], crossover: 0.16,
  silencer: [3170, 0.378], steepness: 0.523, valveSnap: 7.47, turbulence: 1.83, jet: 1.05,
  mouth: { reflect: 1250, radiate: 1580, body: 206, bass: 0.275 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.03, breath: 0.212, jitter: 1.67 },
  overrun: { stray: 0.188, strength: 0.05, late: 12, pump: 0.2, linger: 0.1, popChance: 0.1, pop: 2.6, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.423, other: 0.486, floor: 37.7, trim: [3530, 1410], modes: [[258, 0.5, 0.846], [648, 1.66, 0.945]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.13, bark: 1 },
  turbo: { hz: 6600, lag: 0.5, whistle: 0.0485, hiss: 0.384, vent: [1900, 1.6], chop: 0 },
  mix: { exhaust: 1.3, intake: 0.127, mechanical: 1, level: 0.718, closed: 1.68 },
};

/** Lamborghini V12 of the Diablo and the Countach: twelve even burns.
 * Matched to youtube.com/watch?v=hRNiswXqWHY.
 * @type {PipeEngine} */
export const bullV12 = {
  cylinders: [
    [0, 0, 0.81], [60, 1, 0.761], [120, 0, 0.576], [180, 1, 0.587],
    [240, 0, 0.646], [300, 1, 1.05], [360, 0, 0.835], [420, 1, 0.559],
    [480, 0, 0.287], [540, 1, 0.765], [600, 0, 0.5], [660, 1, 0.604],
  ],
  area: 2.6, secondary: [1.83, 1.98], tail: [0.777, 0.784], crossover: 0.309,
  silencer: [250, 0.605], steepness: 0.457, valveSnap: 18.9, turbulence: 0.29, jet: 0.0406,
  mouth: { reflect: 1080, radiate: 1150, body: 212, bass: 0.645 },
  trumpet: [0.22, 0.23], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0684, breath: 0.25, jitter: 3.99 },
  overrun: { stray: 0.105, strength: 0.107, late: 12, pump: 0.00913, linger: 0.1, popChance: 0.05, pop: 1.8, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.286, other: 0.613, floor: 29.6, trim: [3290, 1100], modes: [[329, 0.5, 1.23], [619, 1.65, 1.32]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.14, bark: 0.5 },
  mix: { exhaust: 1.3, intake: 0.083, mechanical: 1, level: 1.47, closed: 5.51 },
};
