// @ts-check
// Four cylinder cars and the rotary. Every voice is fitted to the levels measured in the recording it names; the firing order is the real one.

/** @typedef {import('./pipe-engine-voices.js').PipeEngine} PipeEngine */

/** Honda B16A of the Civic EG: small four that changes voice when the VTEC cam takes over at 4700 rpm.
 * Matched to youtube.com/watch?v=mx6PPi0iXL8.
 * @type {PipeEngine} */
export const civicB16 = {
  cylinders: [
    [0, 0, 0.727], [180, 1, 0.558], [360, 0, 0.656], [540, 1, 0.69],
  ],
  area: 1.26, secondary: [1.77, 1.97], tail: [0.514, 0.854], crossover: 0.5,
  silencer: [1340, 0.474], steepness: 0.15, valveSnap: 12, turbulence: 0.63, jet: 0.0604,
  mouth: { reflect: 1060, radiate: 1720, body: 147, bass: 0.5 },
  trumpet: [0.22, 0.24], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.149, jitter: 0.5 },
  overrun: { stray: 0.196, strength: 0.257, late: 12, pump: 0.174, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.564, other: 0.49, floor: 49.4, trim: [6520, 1340], modes: [[225, 1.92, 0.875], [644, 1.51, 0.558]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.12, bark: 0.3 },
  cam: { rpm: 4700, fire: 0.12, intake: 0.9 },
  mix: { exhaust: 1.3, intake: 0.0826, mechanical: 1, level: 0.603, closed: 1.62 },
};

/** Honda B18C of the Integra Type R: VTEC at 5700 rpm, on a loud sports exhaust.
 * Matched to youtube.com/watch?v=bstavrwmi-k.
 * @type {PipeEngine} */
export const integraB18 = {
  cylinders: [
    [0, 0, 0.647], [180, 1, 0.707], [360, 0, 0.569], [540, 1, 0.65],
  ],
  area: 2.71, secondary: [1.35, 1.45], tail: [0.574, 0.825], crossover: 0.5,
  silencer: [438, 0.604], steepness: 0.358, valveSnap: 4, turbulence: 0.373, jet: 0.114,
  mouth: { reflect: 622, radiate: 1200, body: 169, bass: 0.544 },
  trumpet: [0.2, 0.22], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0734, breath: 0.168, jitter: 1.71 },
  overrun: { stray: 0.0532, strength: 0.225, late: 12, pump: 0.181, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.475, other: 0.423, floor: 49.8, trim: [9540, 2680], modes: [[182, 0.674, 0.522], [778, 0.586, 0.396]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.1, bark: 0.5 },
  cam: { rpm: 5700, fire: 0.14, intake: 1.1 },
  mix: { exhaust: 1.3, intake: 0.0839, mechanical: 1, level: 1.06, closed: 4.44 },
};

/** Chevrolet Chevette: old carburettor four, soft and hollow.
 * Matched to youtube.com/watch?v=j-6oJf3fe1U.
 * @type {PipeEngine} */
export const chevetteFour = {
  cylinders: [
    [0, 0, 0.482], [180, 1, 0.461], [360, 0, 0.471], [540, 1, 0.485],
  ],
  area: 1.58, secondary: [1.38, 1.67], tail: [0.508, 0.755], crossover: 0.5,
  silencer: [3980, 1], steepness: 0.188, valveSnap: 11, turbulence: 0.937, jet: 0.167,
  mouth: { reflect: 653, radiate: 1350, body: 149, bass: 0.499 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.133, jitter: 0.684 },
  overrun: { stray: 0.212, strength: 0.187, late: 12, pump: 0.1, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.532, other: 0.518, floor: 50.8, trim: [8160, 4510], modes: [[128, 0.697, 0.893], [584, 1.54, 0.502]] },
  gears: { teeth: [14, 19, 24, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.18, bark: 0.1 },
  mix: { exhaust: 1.3, intake: 0.116, mechanical: 1, level: 0.558, closed: 1.19 },
};

/** Volkswagen AP of the square Gol GTI.
 * Matched to youtube.com/watch?v=kvBYG0Yw8eI.
 * @type {PipeEngine} */
export const golAp = {
  cylinders: [
    [0, 0, 0.554], [180, 1, 0.563], [360, 0, 0.538], [540, 1, 0.581],
  ],
  area: 1.46, secondary: [1.38, 1.66], tail: [0.635, 0.58], crossover: 0.485,
  silencer: [345, 0.468], steepness: 0.348, valveSnap: 13.3, turbulence: 0.238, jet: 0.0444,
  mouth: { reflect: 661, radiate: 4000, body: 65.5, bass: 0.582 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0742, breath: 0.25, jitter: 0.679 },
  overrun: { stray: 0.119, strength: 0.218, late: 12, pump: 0.066, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.396, other: 0.641, floor: 30.9, trim: [2500, 1240], modes: [[160, 0.5, 1.2], [450, 1.31, 1.58]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.13, bark: 0.2 },
  mix: { exhaust: 1.3, intake: 0.079, mechanical: 1, level: 0.802, closed: 2.72 },
};

/** Toyota Corolla 2.0: quiet modern four.
 * Matched to youtube.com/watch?v=jUSWQyaY3ZM.
 * @type {PipeEngine} */
export const corollaFour = {
  cylinders: [
    [0, 0, 0.6], [180, 1, 0.935], [360, 0, 0.624], [540, 1, 0.305],
  ],
  area: 1.39, secondary: [1.69, 1.94], tail: [0.701, 0.778], crossover: 0.5,
  silencer: [324, 0.13], steepness: 0.15, valveSnap: 20.1, turbulence: 2.4, jet: 0.0694,
  mouth: { reflect: 552, radiate: 1680, body: 178, bass: 0.497 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.25, jitter: 1.2 },
  overrun: { stray: 0.295, strength: 0.505, late: 12, pump: 0.118, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.684, other: 0.56, floor: 31.2, trim: [2990, 1100], modes: [[145, 2.35, 0.37], [525, 1.11, 0.582]] },
  gears: { teeth: [14, 19, 24, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.19, bark: 0 },
  mix: { exhaust: 1.3, intake: 0.0816, mechanical: 1, level: 0.849, closed: 4.39 },
};

/** Toyota Corolla Cross 2.0, the same engine family as the taxi in a heavier car.
 * Matched to youtube.com/watch?v=jUSWQyaY3ZM.
 * @type {PipeEngine} */
export const corollaCross = {
  cylinders: [
    [0, 0, 0.47], [180, 1, 0.725], [360, 0, 0.437], [540, 1, 0.247],
  ],
  area: 1, secondary: [1.19, 1.48], tail: [0.638, 0.724], crossover: 0.5,
  silencer: [250, 0.138], steepness: 0.15, valveSnap: 12.1, turbulence: 2.4, jet: 0.044,
  mouth: { reflect: 852, radiate: 1500, body: 186, bass: 0.484 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.25, jitter: 1.16 },
  overrun: { stray: 0.226, strength: 0.564, late: 12, pump: 0.118, linger: 0, popChance: 0, pop: 0, popSeconds: 0.012, popHiss: 0.6 },
  cabin: { own: 0.471, other: 0.422, floor: 30.9, trim: [6970, 1100], modes: [[153, 1.93, 0.537], [564, 1.12, 0.655]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.12, bark: 0 },
  mix: { exhaust: 1.3, intake: 0.0491, mechanical: 1, level: 0.588, closed: 2.4 },
};

/** Volkswagen 2.0 turbo of the Golf GTI: soft bangs on the upshift and a clean sigh from the turbo.
 * Matched to youtube.com/watch?v=F5ugFh9ly7M.
 * @type {PipeEngine} */
export const golfTurbo = {
  cylinders: [
    [0, 0, 0.368], [180, 1, 0.355], [360, 0, 0.371], [540, 1, 0.353],
  ],
  area: 1.6, secondary: [1.38, 1.32], tail: [0.677, 0.59], crossover: 0.294,
  silencer: [852, 0.621], steepness: 0.201, valveSnap: 5.56, turbulence: 0.766, jet: 0.249,
  mouth: { reflect: 1600, radiate: 669, body: 60, bass: 0.0137 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.04, jitter: 1.12 },
  overrun: { stray: 0.0563, strength: 0.0801, late: 12, pump: 0.187, linger: 0.04, popChance: 0.03, pop: 0.9, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.562, other: 0.522, floor: 32.9, trim: [3380, 1950], modes: [[188, 1.65, 0.302], [781, 0.588, 0.381]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.08, bark: 0.8 },
  turbo: { hz: 7800, lag: 0.22, whistle: 0.005, hiss: 0.1, vent: [2600, 0.7], chop: 0 },
  mix: { exhaust: 1.3, intake: 0.136, mechanical: 1, level: 0.446, closed: 1.59 },
};

/** Toyota 4A-GE 20 valve of the AE86: open trumpets, no turbo, all scream.
 * Matched to youtube.com/watch?v=GwULHn-igQk.
 * @type {PipeEngine} */
export const ae86Twenty = {
  cylinders: [
    [0, 0, 0.58], [180, 1, 0.777], [360, 0, 0.658], [540, 1, 0.784],
  ],
  area: 2.02, secondary: [1.76, 1.5], tail: [0.958, 0.746], crossover: 0.5,
  silencer: [769, 0.997], steepness: 0.65, valveSnap: 13.3, turbulence: 0.172, jet: 0.163,
  mouth: { reflect: 709, radiate: 2940, body: 120, bass: 0.499 },
  trumpet: [0.16, 0.17], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.03, breath: 0.0692, jitter: 1.2 },
  overrun: { stray: 0.343, strength: 0.0566, late: 12, pump: 0.2, linger: 0.1, popChance: 0.05, pop: 1.6, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.763, other: 0.66, floor: 47.2, trim: [5650, 1910], modes: [[304, 0.834, 0.407], [696, 1.21, 0.74]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.12, bark: 0.7 },
  mix: { exhaust: 1.1, intake: 0.25, mechanical: 1, level: 0.551, closed: 1.46 },
};

/** Nissan SR20DET of the Silvia S15: turbo four that flutters when the foot lifts.
 * Matched to youtube.com/watch?v=38rBaJhnwLs.
 * @type {PipeEngine} */
export const silviaSr20 = {
  cylinders: [
    [0, 0, 0.444], [180, 1, 0.414], [360, 0, 0.415], [540, 1, 0.421],
  ],
  area: 1.78, secondary: [1.63, 1.62], tail: [0.691, 0.681], crossover: 0.398,
  silencer: [1090, 0.653], steepness: 0.502, valveSnap: 4, turbulence: 2.12, jet: 0.278,
  mouth: { reflect: 980, radiate: 1200, body: 223, bass: 0.282 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0683, breath: 0.224, jitter: 0.854 },
  overrun: { stray: 0.233, strength: 0.05, late: 12, pump: 0.2, linger: 0.1, popChance: 0.09, pop: 2.4, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.502, other: 0.425, floor: 59.2, trim: [7360, 2350], modes: [[329, 0.514, 0.683], [529, 1.04, 0.488]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.12, bark: 0.9 },
  turbo: { hz: 6800, lag: 0.45, whistle: 0.061, hiss: 0.106, vent: [1900, 1.6], chop: 17 },
  mix: { exhaust: 1.3, intake: 0.12, mechanical: 1, level: 0.523, closed: 1.94 },
};

/** Hot Wheels Power Rage: 2.8 litre turbo four on a race exhaust, taught by the SR20 recording.
 * Matched to youtube.com/watch?v=38rBaJhnwLs.
 * @type {PipeEngine} */
export const powerRageFour = {
  cylinders: [
    [0, 0, 0.389], [180, 1, 0.385], [360, 0, 0.413], [540, 1, 0.385],
  ],
  area: 1.93, secondary: [1.43, 1.45], tail: [0.72, 0.678], crossover: 0.388,
  silencer: [2740, 0.5], steepness: 0.383, valveSnap: 17.7, turbulence: 0.464, jet: 0.442,
  mouth: { reflect: 959, radiate: 606, body: 300, bass: 0.158 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.243, jitter: 0.847 },
  overrun: { stray: 0.121, strength: 0.0654, late: 12, pump: 0.2, linger: 0.1, popChance: 0.1, pop: 2.6, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.611, other: 0.472, floor: 54.3, trim: [13200, 1900], modes: [[160, 0.5, 0.29], [582, 0.4, 0.34]] },
  gears: { teeth: [14, 17, 19, 22, 24, 26], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.11, bark: 1 },
  turbo: { hz: 6500, lag: 0.3, whistle: 0.153, hiss: 0.225, vent: [2100, 1.8], chop: 0 },
  mix: { exhaust: 1.3, intake: 0.109, mechanical: 1, level: 0.457, closed: 2.09 },
};

/** Mitsubishi 4G63 of the Lancer Evolution IX.
 * Matched to youtube.com/watch?v=TnAj4l3YJ7E.
 * @type {PipeEngine} */
export const evo4g63 = {
  cylinders: [
    [0, 0, 0.321], [180, 1, 0.518], [360, 0, 0.359], [540, 1, 0.5],
  ],
  area: 1.59, secondary: [1.35, 1.13], tail: [0.642, 1.18], crossover: 0.418,
  silencer: [1030, 0.461], steepness: 0.65, valveSnap: 18.1, turbulence: 0.1, jet: 0.182,
  mouth: { reflect: 1030, radiate: 1040, body: 173, bass: 0.414 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.0801, breath: 0.04, jitter: 0.997 },
  overrun: { stray: 0.26, strength: 0.05, late: 12, pump: 0.2, linger: 0.1, popChance: 0.07, pop: 2, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.86, other: 0.872, floor: 90, trim: [10100, 1100], modes: [[158, 1.83, 0.354], [647, 0.461, 1.25]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.13, bark: 0.8 },
  turbo: { hz: 7000, lag: 0.35, whistle: 0.00741, hiss: 0.1, vent: [2300, 1.6], chop: 0 },
  mix: { exhaust: 1.3, intake: 0.0919, mechanical: 1, level: 0.431, closed: 1.26 },
};

/** Lancia Delta Integrale 2.0 turbo.
 * Matched to youtube.com/watch?v=oyC2SlaAXuc.
 * @type {PipeEngine} */
export const deltaIntegrale = {
  cylinders: [
    [0, 0, 0.35], [180, 1, 0.42], [360, 0, 0.457], [540, 1, 0.418],
  ],
  area: 1.72, secondary: [1.59, 1.69], tail: [0.713, 0.583], crossover: 0.381,
  silencer: [930, 0.801], steepness: 0.564, valveSnap: 4, turbulence: 1.93, jet: 0.38,
  mouth: { reflect: 2850, radiate: 725, body: 60, bass: 0.0812 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.194, jitter: 1.46 },
  overrun: { stray: 0.113, strength: 0.0816, late: 12, pump: 0.2, linger: 0.1, popChance: 0.08, pop: 2.2, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.51, other: 0.804, floor: 67.9, trim: [4470, 2900], modes: [[267, 1.14, 0.59], [500, 0.899, 0.479]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.14, bark: 0.7 },
  turbo: { hz: 6400, lag: 0.5, whistle: 0.0283, hiss: 0.349, vent: [1800, 1.6], chop: 14 },
  mix: { exhaust: 1.3, intake: 0.112, mechanical: 1, level: 0.595, closed: 4.5 },
};

/** Ford Cosworth YB of the Escort RS.
 * Matched to youtube.com/watch?v=3mBtJYvQLr4.
 * @type {PipeEngine} */
export const escortYb = {
  cylinders: [
    [0, 0, 0.412], [180, 1, 0.408], [360, 0, 0.378], [540, 1, 0.429],
  ],
  area: 1.61, secondary: [1.56, 1.39], tail: [0.682, 0.562], crossover: 0.5,
  silencer: [520, 0.497], steepness: 0.522, valveSnap: 4.14, turbulence: 2.4, jet: 0.177,
  mouth: { reflect: 605, radiate: 546, body: 60, bass: 0.155 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.14, breath: 0.118, jitter: 1.31 },
  overrun: { stray: 0.4, strength: 0.05, late: 12, pump: 0.2, linger: 0.1, popChance: 0.09, pop: 2.4, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.532, other: 0.595, floor: 46.3, trim: [2840, 1100], modes: [[268, 1.06, 1.11], [453, 0.822, 0.433]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.14, bark: 0.7 },
  turbo: { hz: 6000, lag: 0.5, whistle: 0.0955, hiss: 0.837, vent: [1700, 1.8], chop: 13 },
  mix: { exhaust: 1.3, intake: 0.103, mechanical: 1, level: 0.943, closed: 7.13 },
};

/** Mazda 13B-REW of the RX-7: two rotors, one burn every half turn of the shaft, ports that open without a snap.
 * Matched to youtube.com/watch?v=exag02qCZTk.
 * @type {PipeEngine} */
export const rx7Rotary = {
  cylinders: [
    [0, 0, 0.392], [180, 1, 0.521], [360, 0, 0.362], [540, 1, 0.528],
  ],
  area: 1.74, secondary: [0.968, 1.44], tail: [0.713, 0.71], crossover: 0.5,
  silencer: [2260, 1], steepness: 0.415, valveSnap: 8.39, turbulence: 0.164, jet: 0.0381,
  mouth: { reflect: 1770, radiate: 1820, body: 127, bass: 0.5 },
  trumpet: [0.26, 0.28], airbox: [[170, 0.8, 0.5], [520, 1.1, 0.7], [1050, 1.3, 0.6], [2200, 1, 0.4]],
  burn: { scatter: 0.113, breath: 0.0906, jitter: 2 },
  overrun: { stray: 0.167, strength: 0.338, late: 12, pump: 0.116, linger: 0.14, popChance: 0.12, pop: 2.8, popSeconds: 0.012, popHiss: 0.7 },
  cabin: { own: 0.6, other: 0.831, floor: 59.6, trim: [4480, 2950], modes: [[381, 0.5, 0.38], [781, 0.591, 0.703]] },
  gears: { teeth: [13, 17, 21, 25, 28], reverse: 13, finalTeethPerMeter: 19, level: 0.003 }, shift: { gap: 0.12, bark: 0.9 },
  turbo: { hz: 7400, lag: 0.35, whistle: 0.035, hiss: 0.556, vent: [2000, 1.7], chop: 18 },
  mix: { exhaust: 1.3, intake: 0.0761, mechanical: 1, level: 0.499, closed: 2.12 },
};
