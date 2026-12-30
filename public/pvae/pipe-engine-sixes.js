// @ts-check
// Five and six cylinder cars. Every voice is fitted to the levels measured in the recording it names; the firing order is the real one.

/** @typedef {import('./pipe-engine-voices.js').PipeEngine} PipeEngine */

/** Nissan VQ35DE of the 350Z: even-firing V6.
 * Matched to youtube.com/watch?v=DpCqKN6ZaFw.
 * @type {PipeEngine} */
export const z350V6 = {
  cylinders: [
    [0, 0, 0.376], [120, 1, 0.515], [240, 0, 0.492], [360, 1, 0.56],
    [480, 0, 0.48], [600, 1, 0.469],
  ],
  area: 1.88, secondary: [1.55, 1.48], tail: [0.858, 0.873], crossover: 0.5,
  silencer: [250, 0.996], steepness: 0.493, valveSnap: 9.52, turbulence: 0.443, jet: 0.0519,
  mouth: { reflect: 842, radiate: 1370, body: 164, bass: 0.566 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.03, breath: 0.0505, jitter: 0.914 },
  overrun: { stray: 0.0375, strength: 0.115, late: 12, pump: 0.2, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.636, other: 0.71, floor: 71.4, trim: [2750, 1490], modes: [[177, 1.57, 0.757], [781, 0.593, 0.977]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.14, bark: 0.4 },
  mix: { exhaust: 1.3, intake: 0.086, mechanical: 1, level: 0.548, closed: 2.21 },
};

/** PRV V6 of the DeLorean: 90 degree V6 on three crank pins, so it burns after 90 and then 150 degrees.
 * Matched to youtube.com/watch?v=n4KPhxq9fCc.
 * @type {PipeEngine} */
export const prvV6 = {
  cylinders: [
    [0, 0, 0.325], [90, 1, 0.301], [240, 0, 0.498], [330, 1, 0.754],
    [480, 0, 0.283], [570, 1, 0.348],
  ],
  area: 2.23, secondary: [1.13, 1.48], tail: [0.795, 0.886], crossover: 0.339,
  silencer: [913, 0.211], steepness: 0.497, valveSnap: 5.73, turbulence: 2.14, jet: 0.077,
  mouth: { reflect: 1030, radiate: 1310, body: 160, bass: 0.5 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.116, breath: 0.123, jitter: 1.15 },
  overrun: { stray: 0.0536, strength: 0.05, late: 12, pump: 0.12, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.473, other: 0.702, floor: 51.1, trim: [3580, 1920], modes: [[220, 1.24, 0.682], [729, 1.78, 0.173]] },
  gears: { teeth: [15, 21, 27], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.2, bark: 0 },
  mix: { exhaust: 1.3, intake: 0.106, mechanical: 1, level: 0.523, closed: 1.15 },
};

/** Toyota 2JZ-GTE of the Supra: inline six turbo.
 * Matched to youtube.com/watch?v=s-J7Ok8Cz34.
 * @type {PipeEngine} */
export const supra2jz = {
  cylinders: [
    [0, 0, 0.458], [120, 1, 0.426], [240, 0, 0.41], [360, 1, 0.52],
    [480, 0, 0.415], [600, 1, 0.416],
  ],
  area: 1.04, secondary: [1.59, 1.54], tail: [0.7, 0.708], crossover: 0.394,
  silencer: [1570, 0.438], steepness: 0.527, valveSnap: 11, turbulence: 0.149, jet: 0.285,
  mouth: { reflect: 1930, radiate: 593, body: 509, bass: 0.015 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.063, jitter: 0.633 },
  overrun: { stray: 0.244, strength: 0.219, late: 12, pump: 0.0953, linger: 0.1, popChance: 0.09, pop: 2.5, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.659, other: 0.5, floor: 46.6, trim: [11500, 5380], modes: [[178, 0.945, 0.506], [811, 0.868, 0.651]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.13, bark: 0.9 },
  turbo: { hz: 6200, lag: 0.5, whistle: 0.16, hiss: 0.1, vent: [1700, 1.8], chop: 15 },
  mix: { exhaust: 1.3, intake: 0.0382, mechanical: 1, level: 0.492, closed: 1.49 },
};

/** Nissan RB26DETT of the Skyline R34: inline six with two turbos.
 * Matched to youtube.com/watch?v=expBG7IF83E.
 * @type {PipeEngine} */
export const skylineRb26 = {
  cylinders: [
    [0, 0, 0.447], [120, 1, 0.253], [240, 0, 0.475], [360, 1, 0.393],
    [480, 0, 0.363], [600, 1, 0.394],
  ],
  area: 1.27, secondary: [1.36, 1.37], tail: [0.699, 0.706], crossover: 0.488,
  silencer: [944, 0.562], steepness: 0.621, valveSnap: 4, turbulence: 0.266, jet: 0.118,
  mouth: { reflect: 1020, radiate: 1120, body: 163, bass: 0.547 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.03, breath: 0.184, jitter: 1.2 },
  overrun: { stray: 0.235, strength: 0.289, late: 12, pump: 0.0265, linger: 0.1, popChance: 0.09, pop: 2.4, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.408, other: 0.642, floor: 55, trim: [6170, 1100], modes: [[240, 0.596, 0.61], [819, 1.32, 0.311]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.12, bark: 0.9 },
  turbo: { hz: 7200, lag: 0.35, whistle: 0.0127, hiss: 0.717, vent: [2100, 1.6], chop: 18 },
  mix: { exhaust: 1.3, intake: 0.0875, mechanical: 1, level: 0.585, closed: 2.13 },
};

/** Audi 2.5 TFSI of the TT RS: five cylinders, firing order 1-2-4-5-3.
 * Matched to youtube.com/watch?v=gIHiEh0JMSc.
 * @type {PipeEngine} */
export const ttrsFive = {
  cylinders: [
    [0, 0, 0.398], [144, 1, 0.425], [288, 0, 0.44], [432, 0, 0.478],
    [576, 1, 0.376],
  ],
  area: 1.65, secondary: [1.42, 1.44], tail: [0.437, 0.8], crossover: 0.228,
  silencer: [1860, 0.219], steepness: 0.51, valveSnap: 9.85, turbulence: 1.37, jet: 0.0685,
  mouth: { reflect: 1630, radiate: 593, body: 164, bass: 0.58 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.188, jitter: 1.2 },
  overrun: { stray: 0.167, strength: 0.108, late: 12, pump: 0.2, linger: 0.1, popChance: 0.07, pop: 1.8, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.352, other: 0.549, floor: 52.5, trim: [2500, 1100], modes: [[324, 0.5, 0.7], [700, 1.27, 0.741]] },
  gears: { teeth: [13, 16, 19, 21, 23, 25, 27], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.08, bark: 1 },
  turbo: { hz: 7600, lag: 0.22, whistle: 0.005, hiss: 0.1, vent: [2500, 0.8], chop: 0 },
  mix: { exhaust: 1.3, intake: 0.0816, mechanical: 1, level: 0.521, closed: 2.34 },
};

/** The same Audi five in the race car, on an open exhaust.
 * Matched to youtube.com/watch?v=PK5jVepERjc.
 * @type {PipeEngine} */
export const ttrsRace = {
  cylinders: [
    [0, 0, 0.353], [144, 1, 0.301], [288, 0, 0.42], [432, 0, 0.708],
    [576, 1, 0.446],
  ],
  area: 2.1, secondary: [1.47, 1.69], tail: [0.719, 0.736], crossover: 0.322,
  silencer: [5000, 0.383], steepness: 0.4, valveSnap: 5.65, turbulence: 2.4, jet: 0.02,
  mouth: { reflect: 2380, radiate: 1470, body: 145, bass: 0.491 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.25, jitter: 1.24 },
  overrun: { stray: 0.0894, strength: 0.05, late: 12, pump: 0.116, linger: 0.1, popChance: 0.1, pop: 2.6, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.648, other: 0.447, floor: 43.9, trim: [9180, 1160], modes: [[249, 0.905, 1.56], [784, 0.678, 0.621]] },
  gears: { teeth: [13, 16, 19, 21, 23, 25, 27], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.07, bark: 1.1 },
  turbo: { hz: 7000, lag: 0.22, whistle: 0.127, hiss: 1.3, vent: [2200, 1.4], chop: 0 },
  mix: { exhaust: 1.3, intake: 0.0755, mechanical: 1, level: 0.435, closed: 1.89 },
};
