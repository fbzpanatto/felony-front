// @ts-check
// Motorcycles and diesels. Every voice is fitted to the levels measured in the recording it names; the firing order is the real one.

/** @typedef {import('./pipe-engine-voices.js').PipeEngine} PipeEngine */

/** Ducati Desmosedici Stradale of the Panigale V4: burns at 0, 90, 290 and 380 degrees.
 * Matched to youtube.com/watch?v=QxWcAJQZGig.
 * @type {PipeEngine} */
export const panigaleV4 = {
  cylinders: [
    [0, 0, 0.472], [90, 1, 0.735], [290, 1, 0.521], [380, 0, 0.549],
  ],
  area: 2.77, secondary: [0.427, 0.895], tail: [0.37, 0.38], crossover: 0.396,
  silencer: [983, 1], steepness: 0.241, valveSnap: 7.92, turbulence: 1.26, jet: 0.0585,
  mouth: { reflect: 1560, radiate: 830, body: 75.8, bass: 0.159 },
  trumpet: [0.12, 0.13], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0304, breath: 0.25, jitter: 0.658 },
  overrun: { stray: 0.24, strength: 0.0892, late: 12, pump: 0.0973, linger: 0.1, popChance: 0.06, pop: 2, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.543, other: 0.48, floor: 36.1, trim: [4160, 1270], modes: [[194, 1.48, 0.372], [1120, 0.912, 1.33]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.05, bark: 0.8 },
  mix: { exhaust: 1.1, intake: 0.207, mechanical: 1, level: 0.303, closed: 1.14 },
};

/** Honda Hornet: small inline four that lives above 8000 rpm.
 * Matched to youtube.com/watch?v=7ma5ViGLBTE.
 * @type {PipeEngine} */
export const hornetFour = {
  cylinders: [
    [0, 0, 0.485], [180, 1, 0.499], [360, 0, 0.485], [540, 1, 0.499],
  ],
  area: 2.07, secondary: [0.389, 0.35], tail: [0.464, 0.423], crossover: 0.44,
  silencer: [3200, 0.884], steepness: 0.51, valveSnap: 5.88, turbulence: 0.172, jet: 0.0352,
  mouth: { reflect: 742, radiate: 731, body: 60, bass: 0.111 },
  trumpet: [0.12, 0.13], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.03, breath: 0.04, jitter: 0.86 },
  overrun: { stray: 0.0216, strength: 0.0922, late: 12, pump: 0.2, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.569, other: 0.425, floor: 90, trim: [2870, 2700], modes: [[414, 1.13, 0.863], [927, 1.26, 0.528]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.07, bark: 0.5 },
  mix: { exhaust: 1.1, intake: 0.115, mechanical: 1, level: 0.211, closed: 0.952 },
};

/** Volkswagen Delivery cab-over: six cylinder turbo diesel.
 * Matched to youtube.com/watch?v=4KknE_LBdNw.
 * @type {PipeEngine} */
export const deliverySix = {
  cylinders: [
    [0, 0, 0.42], [120, 1, 0.22], [240, 0, 0.245], [360, 1, 0.39],
    [480, 0, 0.419], [600, 1, 0.398],
  ],
  area: 1.85, secondary: [1.34, 1.47], tail: [1.12, 1.18], crossover: 0.414,
  silencer: [557, 1], steepness: 0.244, valveSnap: 6.87, turbulence: 2.4, jet: 0.647,
  mouth: { reflect: 3390, radiate: 825, body: 256, bass: 0.538 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.0668, jitter: 3.92 },
  overrun: { stray: 0.4, strength: 0.4, late: 12, pump: 0.0298, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.635, other: 0.9, floor: 59, trim: [2570, 1100], modes: [[408, 0.687, 0.775], [567, 2.5, 0.0857]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.24, bark: 0 },
  turbo: { hz: 5200, lag: 0.7, whistle: 0.142, hiss: 3, vent: [1500, 0.7], chop: 0 },
  knock: { level: 0.205, seconds: 0.000629, tones: [[950, 3], [1750, 4], [2900, 4]] },
  mix: { exhaust: 1.3, intake: 0.0533, mechanical: 1, level: 0.407, closed: 0.976 },
};

/** Volvo FH: 13 litre inline six turbo diesel.
 * Matched to youtube.com/watch?v=sbgl6KdjAXI.
 * @type {PipeEngine} */
export const volvoD13 = {
  cylinders: [
    [0, 0, 0.582], [120, 1, 0.24], [240, 0, 0.229], [360, 1, 0.587],
    [480, 0, 0.356], [600, 1, 0.621],
  ],
  area: 1.49, secondary: [1.88, 1.31], tail: [1.24, 0.895], crossover: 0.5,
  silencer: [250, 0.477], steepness: 0.489, valveSnap: 14.4, turbulence: 2.4, jet: 0.161,
  mouth: { reflect: 2000, radiate: 872, body: 252, bass: 0.577 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.04, jitter: 4 },
  overrun: { stray: 0.344, strength: 0.48, late: 12, pump: 0.118, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.493, other: 0.469, floor: 54.3, trim: [5500, 1610], modes: [[313, 0.5, 1.55], [462, 1.66, 0.129]] },
  gears: { teeth: [12, 14, 16, 18, 20, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.25, bark: 0 },
  turbo: { hz: 4600, lag: 0.8, whistle: 0.0827, hiss: 2.48, vent: [1300, 1], chop: 0 },
  knock: { level: 0.196, seconds: 0.00117, tones: [[760, 3], [1450, 4], [2500, 4]] },
  mix: { exhaust: 1.3, intake: 0.0306, mechanical: 1, level: 0.531, closed: 1.24 },
};

/** Mercedes-Benz city bus: inline six turbo diesel.
 * Matched to youtube.com/watch?v=jfrpAbrrawY.
 * @type {PipeEngine} */
export const cityBusSix = {
  cylinders: [
    [0, 0, 0.521], [120, 1, 0.276], [240, 0, 0.226], [360, 1, 0.507],
    [480, 0, 0.263], [600, 1, 0.383],
  ],
  area: 1.81, secondary: [1.01, 1.53], tail: [0.729, 0.904], crossover: 0.284,
  silencer: [493, 0.255], steepness: 0.58, valveSnap: 11.1, turbulence: 0.423, jet: 1.2,
  mouth: { reflect: 1940, radiate: 4000, body: 233, bass: 0.577 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.138, jitter: 4 },
  overrun: { stray: 0.15, strength: 0.195, late: 12, pump: 0.121, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.476, other: 0.481, floor: 46.1, trim: [14000, 1160], modes: [[213, 0.52, 0.61], [491, 1.91, 0.165]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.22, bark: 0 },
  turbo: { hz: 5000, lag: 0.8, whistle: 0.0275, hiss: 1.12, vent: [1400, 1], chop: 0 },
  knock: { level: 0.26, seconds: 0.000887, tones: [[850, 3], [1600, 4], [2700, 4]] },
  mix: { exhaust: 1.3, intake: 0.042, mechanical: 1, level: 0.735, closed: 1.71 },
};

/** Ford Power Stroke 6.7 of the armoured truck: V8 turbo diesel.
 * Matched to youtube.com/watch?v=YUT_lpeyPpE.
 * @type {PipeEngine} */
export const powerstrokeV8 = {
  cylinders: [
    [0, 0, 0.337], [90, 0, 0.427], [180, 1, 0.222], [270, 0, 0.222],
    [360, 1, 0.449], [450, 1, 0.338], [540, 0, 0.473], [630, 1, 0.433],
  ],
  area: 1, secondary: [1.71, 0.931], tail: [0.565, 0.595], crossover: 0.5,
  silencer: [250, 0.515], steepness: 0.267, valveSnap: 12.3, turbulence: 0.45, jet: 0.02,
  mouth: { reflect: 1480, radiate: 1710, body: 215, bass: 0.644 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.25, jitter: 4 },
  overrun: { stray: 0.143, strength: 0.0602, late: 12, pump: 0.113, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.696, other: 0.374, floor: 34.1, trim: [6080, 1100], modes: [[295, 0.5, 0.788], [538, 1.72, 0.569]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.19, bark: 0 },
  turbo: { hz: 5600, lag: 0.6, whistle: 0.0695, hiss: 0.37, vent: [1600, 0.9], chop: 0 },
  knock: { level: 0.0518, seconds: 0.00074, tones: [[950, 3], [1800, 4], [3000, 4]] },
  mix: { exhaust: 1.3, intake: 0.02, mechanical: 1, level: 0.451, closed: 1.63 },
};
