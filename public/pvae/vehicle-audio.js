// @ts-check
/** @typedef {import('../../src/app/models/engine-audio').EngineVoiceId} EngineVoiceId */
/** @typedef {import('../../src/app/services/audio/virtual-transmission').VirtualTransmissionProfile} Transmission */
/** @typedef {readonly [number, number]} Pair */
/** @typedef {{ softWidth: number, hardWidth: number, events: readonly (readonly [number, 0 | 1, number])[],
 * response: readonly [intakeRpm: number, intakeGain: number, decayMs: number],
 * delays: Pair, pipes: readonly [number, number, number], intake: Pair, pulseBalance: number, exhaustBalance: number,
 * turbo: number, boostRpm?: Pair, turbine?: readonly [peakHz: number, ventGain: number, flutterHz: number], bass?: number, supercharger: number, blowerCycles: number, gearMeshCycles?: number, overrunPop?: { gain: number, tail: readonly Pair[] }, maxRpm?: number }} Timbre */
/** @typedef {{ voice: EngineVoiceId } & ({ transmission: Transmission, timbre: Timbre } | { transmission?: never, timbre?: never })} VehicleAudio */

const crossplaneEvents = /** @type {const} */ ([
  [0, 0, 1], [90, 1, 0.91], [180, 1, 1.04], [270, 0, 0.95],
  [360, 1, 0.98], [450, 0, 1.05], [540, 0, 0.90], [630, 1, 1],
]);

const evenSixEvents = /** @type {const} */ ([
  [0, 0, 1], [120, 1, 1], [240, 0, 1], [360, 1, 1], [480, 0, 1], [600, 1, 1],
]);

const inlineFourEvents = /** @type {const} */ ([
  [0, 0, 1], [180, 1, 0.98], [360, 0, 1], [540, 1, 0.98],
]);

/** @satisfies {Record<import('../../src/app/models/types').VehicleType, VehicleAudio>} */
export const vehicleAudio = /** @type {const} */ ({
  sedan: {
    voice: 'i4',
    transmission: {
      idleRpm: 800, redlineRpm: 6100, gearRedlineSpeedsMps: [10, 16, 23, 30, 39],
      reverseRedlineSpeedMps: 11.4, upshiftRpm: [3480, 5750],
      downshiftRpm: 1960, shiftSeconds: 0.13, shiftLoadCut: 0.45,
    },
    timbre: {
      softWidth: 0.022, hardWidth: 0.009, events: inlineFourEvents,
      response: [3400, 0.65, 120], delays: [0.00165, 0.0023], pipes: [125, 178, 348], intake: [545, 1550],
      pulseBalance: 0.99, exhaustBalance: 0.94, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  chevette: {
    voice: 'i4',
    transmission: {
      idleRpm: 820, redlineRpm: 5800, gearRedlineSpeedsMps: [11, 19, 28, 39],
      reverseRedlineSpeedMps: 10.5, upshiftRpm: [3200, 5450],
      downshiftRpm: 1750, shiftSeconds: 0.18, shiftLoadCut: 0.5,
    },
    timbre: {
      softWidth: 0.024, hardWidth: 0.01, events: inlineFourEvents,
      response: [3100, 0.78, 130], delays: [0.0018, 0.0027], pipes: [120, 195, 380], intake: [575, 1630],
      pulseBalance: 0.97, exhaustBalance: 0.9, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  gol: {
    voice: 'i4',
    transmission: {
      idleRpm: 850, redlineRpm: 6300, gearRedlineSpeedsMps: [10, 16.5, 23.5, 31, 40],
      reverseRedlineSpeedMps: 11.4, upshiftRpm: [3500, 5950],
      downshiftRpm: 1960, shiftSeconds: 0.13, shiftLoadCut: 0.45,
    },
    timbre: {
      bass: 1.18, softWidth: 0.019, hardWidth: 0.0075, events: [[0, 0, 1], [180, 1, 0.95], [360, 0, 1.03], [540, 1, 0.97]],
      response: [3650, 1.04, 145], delays: [0.0013, 0.00255], pipes: [112, 196, 425], intake: [685, 1890],
      pulseBalance: 0.96, exhaustBalance: 0.87, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  taxi: {
    voice: 'i4',
    transmission: {
      idleRpm: 740, redlineRpm: 5700, gearRedlineSpeedsMps: [11, 18, 26, 38],
      reverseRedlineSpeedMps: 10.8, upshiftRpm: [3180, 5350],
      downshiftRpm: 1700, shiftSeconds: 0.19, shiftLoadCut: 0.47,
    },
    timbre: {
      softWidth: 0.026, hardWidth: 0.013, events: inlineFourEvents,
      response: [3150, 0.54, 155], delays: [0.0021, 0.0028], pipes: [103, 148, 274], intake: [455, 1350],
      pulseBalance: 0.95, exhaustBalance: 0.92, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  van: {
    voice: 'i4',
    transmission: {
      idleRpm: 750, redlineRpm: 5300, gearRedlineSpeedsMps: [8, 13, 19, 25, 32],
      reverseRedlineSpeedMps: 9, upshiftRpm: [3000, 4950],
      downshiftRpm: 1530, shiftSeconds: 0.2, shiftLoadCut: 0.54,
    },
    timbre: {
      softWidth: 0.027, hardWidth: 0.014, events: inlineFourEvents,
      response: [2700, 0.6, 185], delays: [0.0027, 0.0034], pipes: [86, 124, 248], intake: [405, 1180],
      pulseBalance: 0.95, exhaustBalance: 0.88, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  pickup: {
    voice: 'i4',
    transmission: {
      idleRpm: 725,
      redlineRpm: 6800,
      gearRedlineSpeedsMps: [12, 17, 22, 27, 33, 43],
      reverseRedlineSpeedMps: 10.2,
      upshiftRpm: [4600, 6000],
      downshiftRpm: 3100,
      shiftSeconds: 0.15,
      shiftLoadCut: 0.56,
    },
    timbre: {
      softWidth: 0.017, hardWidth: 0.009,
      events: [
        [0, 0, 1], [90, 1, 0.96], [180, 1, 1.04], [270, 0, 0.98],
        [360, 1, 1], [450, 0, 1.04], [540, 0, 0.96], [630, 1, 1.02],
      ],
      response: [3500, 0.93, 170], delays: [0.002, 0.0028], pipes: [84, 126, 213], intake: [495, 1540],
      pulseBalance: 0.98, exhaustBalance: 0.92, turbo: 0, supercharger: 0.095, blowerCycles: 36,
    },
  },
  hatch: {
    voice: 'i4-modern',
    transmission: {
      idleRpm: 775, redlineRpm: 6300, gearRedlineSpeedsMps: [10.5, 16, 22.5, 29, 37],
      reverseRedlineSpeedMps: 10.5, upshiftRpm: [3450, 5900],
      downshiftRpm: 1910, shiftSeconds: 0.15, shiftLoadCut: 0.51,
    },
    timbre: {
      softWidth: 0.021, hardWidth: 0.009, events: inlineFourEvents,
      response: [3900, 0.78, 105], delays: [0.0014, 0.0019], pipes: [145, 203, 360], intake: [610, 1650],
      pulseBalance: 0.98, exhaustBalance: 0.95, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  tofu86: {
    voice: 'i4-screamer',
    transmission: {
      idleRpm: 1250,
      redlineRpm: 11000,
      gearRedlineSpeedsMps: [12, 18, 25, 32, 38],
      reverseRedlineSpeedMps: 11.4,
      upshiftRpm: [5800, 10700],
      downshiftRpm: 3650,
      shiftSeconds: 0.13,
      shiftLoadCut: 0.56,
    },
    timbre: {
      softWidth: 0.016, hardWidth: 0.004,
      events: [[0, 0, 1], [180, 1, 0.99], [360, 0, 1], [540, 1, 0.99]],
      response: [7050, 1.35, 85], delays: [0.00095, 0.0012], pipes: [215, 365, 775], intake: [1360, 3050],
      pulseBalance: 1, exhaustBalance: 0.98, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  kanjo: {
    voice: 'v6-modern',
    transmission: {
      idleRpm: 700,
      redlineRpm: 6600,
      gearRedlineSpeedsMps: [15.5, 24, 32, 40, 49, 58],
      reverseRedlineSpeedMps: 14.7,
      upshiftRpm: [3900, 6300],
      downshiftRpm: 2300,
      shiftSeconds: 0.15,
      shiftLoadCut: 0.55,
    },
    timbre: {
      bass: 1.24, softWidth: 0.016, hardWidth: 0.006,
      events: evenSixEvents,
      response: [4300, 1.18, 115], delays: [0.0018, 0.0034], pipes: [128, 192, 470], intake: [480, 1450],
      pulseBalance: 0.94, exhaustBalance: 0.86, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  apex: {
    voice: 'rotary-turbo',
    transmission: {
      idleRpm: 950,
      redlineRpm: 8000,
      gearRedlineSpeedsMps: [15, 23, 32, 42, 53],
      reverseRedlineSpeedMps: 14.4,
      upshiftRpm: [4650, 7650],
      downshiftRpm: 2850,
      shiftSeconds: 0.12,
      shiftLoadCut: 0.55,
    },
    timbre: {
      overrunPop: { gain: 1.8, tail: [[0.038, 0.54], [0.104, 0.29]] },
      softWidth: 0.024, hardWidth: 0.005,
      // Each rotor fires once per eccentric-shaft revolution; the table spans two revolutions.
      events: [[0, 0, 1], [180, 1, 0.92], [360, 0, 1], [540, 1, 0.92]],
      response: [4950, 1.07, 90], delays: [0.00145, 0.00185], pipes: [155, 265, 675], intake: [740, 2450],
      pulseBalance: 0.96, exhaustBalance: 0.94, turbo: 0.88, turbine: [2780, 0.32, 21], supercharger: 0, blowerCycles: 0,
    },
  },
  bavarian: {
    voice: 'v8-race',
    transmission: {
      idleRpm: 1050,
      redlineRpm: 8200,
      gearRedlineSpeedsMps: [15, 22, 30, 38, 47, 55],
      reverseRedlineSpeedMps: 15.6,
      upshiftRpm: [4950, 7900],
      downshiftRpm: 3100,
      shiftSeconds: 0.085,
      shiftLoadCut: 0.68,
    },
    timbre: {
      overrunPop: { gain: 1.1, tail: [] },
      bass: 1.35, softWidth: 0.014, hardWidth: 0.005,
      events: [
        [0, 0, 1], [90, 1, 0.98], [180, 0, 1], [270, 1, 0.98],
        [360, 0, 1], [450, 1, 0.98], [540, 0, 1], [630, 1, 0.98],
      ],
      response: [5150, 1.32, 105], delays: [0.00125, 0.00165], pipes: [145, 224, 560], intake: [795, 2150],
      pulseBalance: 1, exhaustBalance: 0.97, turbo: 0, supercharger: 0, blowerCycles: 0, gearMeshCycles: 38,
    },
  },
  esprit: {
    voice: 'i6-turbo',
    transmission: {
      idleRpm: 900,
      redlineRpm: 8100,
      gearRedlineSpeedsMps: [15, 24, 34, 44, 57],
      reverseRedlineSpeedMps: 15.6,
      upshiftRpm: [4800, 7750],
      downshiftRpm: 3000,
      shiftSeconds: 0.12,
      shiftLoadCut: 0.6,
    },
    timbre: {
      overrunPop: { gain: 1.45, tail: [[0.072, 0.48]] },
      bass: 1.27, softWidth: 0.013, hardWidth: 0.006,
      events: evenSixEvents,
      response: [4650, 1.12, 125], delays: [0.0013, 0.0017], pipes: [158, 218, 410], intake: [660, 2950],
      pulseBalance: 1, exhaustBalance: 0.98, turbo: 0.96, turbine: [2670, 0.38, 23], supercharger: 0, blowerCycles: 0,
    },
  },
  superbike: {
    voice: 'i4-moto',
    transmission: {
      idleRpm: 1500, redlineRpm: 15200, gearRedlineSpeedsMps: [19, 28, 37, 45, 53, 61],
      reverseRedlineSpeedMps: 15, upshiftRpm: [8900, 14700],
      downshiftRpm: 5100, shiftSeconds: 0.06, shiftLoadCut: 0.6,
    },
    timbre: {
      bass: 0.74, softWidth: 0.011, hardWidth: 0.004, events: inlineFourEvents,
      response: [10200, 1.18, 70], delays: [0.0006, 0.00085], pipes: [285, 485, 980], intake: [1530, 3650],
      pulseBalance: 1, exhaustBalance: 0.99, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  moto: {
    voice: 'i4-moto',
    transmission: {
      idleRpm: 1450, redlineRpm: 14500, gearRedlineSpeedsMps: [15, 23, 31, 38, 45, 52],
      reverseRedlineSpeedMps: 15, upshiftRpm: [8400, 14000],
      downshiftRpm: 4750, shiftSeconds: 0.075, shiftLoadCut: 0.64,
    },
    timbre: {
      bass: 0.62, softWidth: 0.012, hardWidth: 0.004, events: inlineFourEvents,
      response: [9350, 1.18, 72], delays: [0.00065, 0.0009], pipes: [270, 455, 940], intake: [1470, 3500],
      pulseBalance: 1, exhaustBalance: 0.99, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  ronin: {
    voice: 'i6-turbo',
    transmission: {
      idleRpm: 750,
      redlineRpm: 7000,
      gearRedlineSpeedsMps: [15, 23, 31, 39, 47, 56],
      reverseRedlineSpeedMps: 14.4,
      upshiftRpm: [4200, 6650],
      downshiftRpm: 2400,
      shiftSeconds: 0.13,
      shiftLoadCut: 0.56,
    },
    timbre: {
      overrunPop: { gain: 1.65, tail: [[0.089, 0.27]] },
      bass: 1.22, softWidth: 0.019, hardWidth: 0.0085,
      events: [
        [0, 0, 1], [120, 1, 0.99], [240, 0, 1.01], [360, 1, 1], [480, 0, 0.99], [600, 1, 1.01],
      ],
      response: [3950, 1.05, 145], delays: [0.0022, 0.0025], pipes: [115, 147, 305], intake: [485, 2050],
      pulseBalance: 1, exhaustBalance: 0.98, turbo: 1, turbine: [2090, 0.39, 15], supercharger: 0, blowerCycles: 0,
    },
  },
  kaido: {
    voice: 'v6-modern',
    transmission: {
      idleRpm: 900,
      redlineRpm: 8200,
      gearRedlineSpeedsMps: [15, 22, 29, 36, 43, 53],
      reverseRedlineSpeedMps: 14,
      upshiftRpm: [4900, 7600],
      downshiftRpm: 3200,
      shiftSeconds: 0.12,
      shiftLoadCut: 0.64,
    },
    timbre: {
      overrunPop: { gain: 1.25, tail: [[0.047, 0.44], [0.113, 0.18]] },
      bass: 1.33, softWidth: 0.015, hardWidth: 0.008,
      events: evenSixEvents,
      response: [4750, 1.25, 118], delays: [0.0015, 0.0018], pipes: [170, 205, 395], intake: [615, 2650],
      pulseBalance: 1, exhaustBalance: 0.97, turbo: 0.85, turbine: [2380, 0.35, 18], supercharger: 0, blowerCycles: 0,
    },
  },
  ttrs: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 850, redlineRpm: 7000, gearRedlineSpeedsMps: [12, 18, 25, 32, 39, 46, 54],
      reverseRedlineSpeedMps: 12, upshiftRpm: [3500, 6600], downshiftRpm: 2200, shiftSeconds: 0.09, shiftLoadCut: 0.62,
    },
    timbre: {
      bass: 1.18, softWidth: 0.016, hardWidth: 0.008,
      events: [[0, 0, 1], [144, 1, 0.98], [288, 0, 1], [432, 1, 1], [576, 0, 0.98]],
      response: [4200, 1.2, 110], delays: [0.0015, 0.0018], pipes: [180, 225, 415], intake: [615, 2650],
      pulseBalance: 1, exhaustBalance: 0.97, turbo: 1, turbine: [2380, 0.35, 18], supercharger: 0, blowerCycles: 0,
    },
  },
  ttrscup: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 950, redlineRpm: 7600, gearRedlineSpeedsMps: [13, 20, 27, 35, 43, 51, 61],
      reverseRedlineSpeedMps: 12, upshiftRpm: [3900, 7200], downshiftRpm: 2400, shiftSeconds: 0.07, shiftLoadCut: 0.62,
    },
    timbre: {
      bass: 1.18, softWidth: 0.016, hardWidth: 0.008,
      events: [[0, 0, 1], [144, 1, 0.98], [288, 0, 1], [432, 1, 1], [576, 0, 0.98]],
      response: [4200, 1.2, 110], delays: [0.0015, 0.0018], pipes: [180, 225, 415], intake: [615, 2650],
      pulseBalance: 1, exhaustBalance: 0.97, turbo: 1.15, turbine: [2380, 0.35, 18], supercharger: 0, blowerCycles: 0,
    },
  },
  powerrage: {
    voice: 'v6-modern',
    transmission: {
      idleRpm: 900,
      redlineRpm: 8200,
      gearRedlineSpeedsMps: [13, 20, 27, 34, 41, 49],
      reverseRedlineSpeedMps: 14,
      upshiftRpm: [4900, 7600],
      downshiftRpm: 3200,
      shiftSeconds: 0.12,
      shiftLoadCut: 0.64,
    },
    timbre: {
      overrunPop: { gain: 1.25, tail: [[0.047, 0.44], [0.113, 0.18]] },
      bass: 1.18, softWidth: 0.015, hardWidth: 0.008,
      events: evenSixEvents,
      response: [4750, 1.25, 118], delays: [0.0015, 0.0018], pipes: [180, 225, 415], intake: [615, 2650],
      pulseBalance: 1, exhaustBalance: 0.97, turbo: 0.85, turbine: [2380, 0.35, 18], supercharger: 0, blowerCycles: 0,
    },
  },
  kansainx: {
    voice: 'v6-modern',
    transmission: {
      idleRpm: 800,
      redlineRpm: 8000,
      gearRedlineSpeedsMps: [16, 24, 32, 41, 50, 59],
      reverseRedlineSpeedMps: 15.3,
      upshiftRpm: [4800, 7650],
      downshiftRpm: 3000,
      shiftSeconds: 0.1,
      shiftLoadCut: 0.48,
    },
    timbre: {
      bass: 1.22, softWidth: 0.014, hardWidth: 0.005,
      events: evenSixEvents,
      response: [5650, 1.42, 95], delays: [0.0011, 0.0015], pipes: [188, 247, 545], intake: [830, 2300],
      pulseBalance: 0.99, exhaustBalance: 0.96, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  delta: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 900, redlineRpm: 6900, gearRedlineSpeedsMps: [12, 20, 28, 37, 49],
      reverseRedlineSpeedMps: 13.8, upshiftRpm: [4300, 6600],
      downshiftRpm: 2420, shiftSeconds: 0.14, shiftLoadCut: 0.59,
    },
    timbre: {
      overrunPop: { gain: 1.55, tail: [[0.056, 0.55], [0.143, 0.24]] },
      bass: 1.28, softWidth: 0.016, hardWidth: 0.006, events: inlineFourEvents,
      response: [3750, 1.03, 150], delays: [0.0015, 0.0026], pipes: [128, 188, 380], intake: [620, 2410],
      pulseBalance: 0.96, exhaustBalance: 0.91, turbo: 0.91, turbine: [1980, 0.28, 12], supercharger: 0, blowerCycles: 0,
    },
  },
  escort: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 900, redlineRpm: 6900, gearRedlineSpeedsMps: [13, 21, 29, 38, 50],
      reverseRedlineSpeedMps: 14.1, upshiftRpm: [4300, 6600],
      downshiftRpm: 2420, shiftSeconds: 0.14, shiftLoadCut: 0.59,
    },
    timbre: {
      overrunPop: { gain: 1.32, tail: [[0.082, 0.48]] },
      bass: 1.25, softWidth: 0.014, hardWidth: 0.005, events: inlineFourEvents,
      response: [4150, 1.14, 130], delays: [0.0011, 0.00185], pipes: [148, 228, 485], intake: [755, 2760],
      pulseBalance: 0.96, exhaustBalance: 0.96, turbo: 0.98, boostRpm: [2650, 4950], turbine: [2540, 0.34, 20], supercharger: 0, blowerCycles: 0,
    },
  },
  dmc: {
    voice: 'v6-prv',
    transmission: {
      idleRpm: 775, redlineRpm: 5900, gearRedlineSpeedsMps: [15, 28, 44],
      reverseRedlineSpeedMps: 12.3, upshiftRpm: [3500, 5400],
      downshiftRpm: 1690, shiftSeconds: 0.22, shiftLoadCut: 0.58,
    },
    timbre: {
      softWidth: 0.024, hardWidth: 0.012, events: [[0, 0, 1], [90, 1, 0.94], [240, 0, 1], [330, 1, 0.94], [480, 0, 1], [570, 1, 0.94]],
      response: [3250, 0.8, 180], delays: [0.002, 0.0033], pipes: [108, 158, 298], intake: [475, 1220],
      pulseBalance: 0.94, exhaustBalance: 0.88, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  charger69: {
    voice: 'v8-crossplane',
    transmission: {
      idleRpm: 750,
      redlineRpm: 5400,
      gearRedlineSpeedsMps: [16, 28, 45],
      reverseRedlineSpeedMps: 13.5,
      upshiftRpm: [3800, 5100],
      downshiftRpm: 1900,
      shiftSeconds: 0.14,
      shiftLoadCut: 0.58,
    },
    timbre: {
      maxRpm: 7500, softWidth: 0.016, hardWidth: 0.007,
      events: crossplaneEvents,
      response: [2800, 1.08, 195], delays: [0.0018, 0.0031], pipes: [101, 133, 238], intake: [438, 1140],
      pulseBalance: 0.91, exhaustBalance: 0.83, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  muscle: {
    voice: 'v8-modern',
    transmission: {
      idleRpm: 775,
      redlineRpm: 7400,
      gearRedlineSpeedsMps: [15.7, 19, 25, 31.5, 38.5, 46, 58],
      reverseRedlineSpeedMps: 15.6,
      upshiftRpm: [4600, 7000],
      downshiftRpm: 3300,
      shiftSeconds: 0.09,
      shiftLoadCut: 0.46,
    },
    timbre: {
      softWidth: 0.013, hardWidth: 0.0055,
      events: crossplaneEvents,
      response: [4050, 1.15, 155], delays: [0.0012, 0.0021], pipes: [128, 165, 320], intake: [580, 1600],
      pulseBalance: 0.96, exhaustBalance: 0.91, turbo: 0, supercharger: 0.11, blowerCycles: 42,
    },
  },
  interceptor: {
    voice: 'v8-modern',
    transmission: {
      idleRpm: 725, redlineRpm: 6400, gearRedlineSpeedsMps: [15, 23, 32, 42, 50, 58],
      reverseRedlineSpeedMps: 16.2, upshiftRpm: [3750, 6050],
      downshiftRpm: 2050, shiftSeconds: 0.115, shiftLoadCut: 0.5,
    },
    timbre: {
      softWidth: 0.019, hardWidth: 0.007, events: crossplaneEvents,
      response: [3500, 0.78, 160], delays: [0.0018, 0.0029], pipes: [98, 143, 270], intake: [500, 1430],
      pulseBalance: 0.93, exhaustBalance: 0.9, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  'interceptor-c5': {
    voice: 'v8-modern',
    transmission: {
      idleRpm: 800, redlineRpm: 6400, gearRedlineSpeedsMps: [16, 24, 33, 41, 49, 59],
      reverseRedlineSpeedMps: 16.2, upshiftRpm: [4000, 6150],
      downshiftRpm: 2050, shiftSeconds: 0.105, shiftLoadCut: 0.5,
    },
    timbre: {
      softWidth: 0.015, hardWidth: 0.0055, events: crossplaneEvents,
      response: [3850, 1.09, 135], delays: [0.00125, 0.00215], pipes: [108, 172, 365], intake: [645, 1970],
      pulseBalance: 0.97, exhaustBalance: 0.95, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  fuoco: {
    voice: 'v8-flatplane-tt',
    transmission: {
      idleRpm: 1000, redlineRpm: 8000, gearRedlineSpeedsMps: [18, 29, 40, 50, 61],
      reverseRedlineSpeedMps: 17.4, upshiftRpm: [4700, 7750],
      downshiftRpm: 2600, shiftSeconds: 0.13, shiftLoadCut: 0.59,
    },
    timbre: {
      softWidth: 0.014, hardWidth: 0.0055, events: [[0, 0, 1], [90, 1, 1], [180, 0, 1], [270, 1, 1],
        [360, 0, 1], [450, 1, 1], [540, 0, 1], [630, 1, 1]],
      response: [4950, 1.2, 98], delays: [0.00135, 0.0018], pipes: [155, 245, 490], intake: [670, 2560],
      pulseBalance: 1, exhaustBalance: 0.96, turbo: 0.92, turbine: [2850, 0.18, 9], supercharger: 0, blowerCycles: 0,
    },
  },
  countach: {
    voice: 'v12',
    transmission: {
      idleRpm: 950, redlineRpm: 7800, gearRedlineSpeedsMps: [16, 26, 36, 46, 55],
      reverseRedlineSpeedMps: 15.6, upshiftRpm: [4500, 7550],
      downshiftRpm: 2500, shiftSeconds: 0.14, shiftLoadCut: 0.53,
    },
    timbre: {
      softWidth: 0.012, hardWidth: 0.005, events: [[0, 0, 1], [60, 1, 1], [120, 0, 1], [180, 1, 1], [240, 0, 1], [300, 1, 1],
        [360, 0, 1], [420, 1, 1], [480, 0, 1], [540, 1, 1], [600, 0, 1], [660, 1, 1]],
      response: [4700, 1.37, 112], delays: [0.00095, 0.0012], pipes: [210, 330, 690], intake: [980, 2550],
      pulseBalance: 0.99, exhaustBalance: 0.97, turbo: 0, supercharger: 0, blowerCycles: 0,
    },
  },
  shogun: {
    voice: 'flat4-turbo',
    transmission: {
      idleRpm: 850, redlineRpm: 7000, gearRedlineSpeedsMps: [13, 21, 29, 38, 48],
      reverseRedlineSpeedMps: 13.5, upshiftRpm: [4200, 6700],
      downshiftRpm: 2350, shiftSeconds: 0.14, shiftLoadCut: 0.57,
    },
    timbre: {
      softWidth: 0.023, hardWidth: 0.009, events: [[0, 0, 1], [180, 0, 0.93], [360, 1, 1], [540, 1, 0.94]],
      response: [3850, 1.02, 165], delays: [0.0014, 0.0048], pipes: [88, 132, 277], intake: [410, 1850],
      pulseBalance: 0.92, exhaustBalance: 0.8, turbo: 0.84, turbine: [2200, 0.27, 14], supercharger: 0, blowerCycles: 0,
    },
  },
  truck: {
    voice: 'diesel',
    transmission: {
      idleRpm: 650, redlineRpm: 2650, gearRedlineSpeedsMps: [5, 8.5, 12, 16.5, 21, 27],
      reverseRedlineSpeedMps: 7.5, upshiftRpm: [1570, 2430],
      downshiftRpm: 830, shiftSeconds: 0.24, shiftLoadCut: 0.58,
    },
    timbre: {
      softWidth: 0.017, hardWidth: 0.008, events: evenSixEvents,
      response: [1420, 0.72, 190], delays: [0.0034, 0.0042], pipes: [64, 98, 192], intake: [310, 1050],
      pulseBalance: 0.94, exhaustBalance: 0.89, turbo: 0.3, boostRpm: [950, 1950], turbine: [1710, 0, 0], supercharger: 0, blowerCycles: 0,
    },
  },
  semi: {
    voice: 'diesel',
    transmission: {
      idleRpm: 580, redlineRpm: 2200, gearRedlineSpeedsMps: [3.5, 5.5, 8, 11, 14, 17.5, 21, 26],
      reverseRedlineSpeedMps: 7.2, upshiftRpm: [1370, 2040],
      downshiftRpm: 725, shiftSeconds: 0.25, shiftLoadCut: 0.62,
    },
    timbre: {
      softWidth: 0.02, hardWidth: 0.009, events: evenSixEvents,
      response: [1140, 0.78, 205], delays: [0.0045, 0.0056], pipes: [52, 79, 154], intake: [265, 900],
      pulseBalance: 0.91, exhaustBalance: 0.84, turbo: 0.4, boostRpm: [800, 1550], turbine: [1400, 0, 0], supercharger: 0, blowerCycles: 0,
    },
  },
  bus: {
    voice: 'diesel',
    transmission: {
      idleRpm: 640, redlineRpm: 2400, gearRedlineSpeedsMps: [6, 10, 15, 19, 24],
      reverseRedlineSpeedMps: 6.6, upshiftRpm: [1480, 2210],
      downshiftRpm: 785, shiftSeconds: 0.2, shiftLoadCut: 0.47,
    },
    timbre: {
      softWidth: 0.025, hardWidth: 0.013, events: evenSixEvents,
      response: [1190, 0.55, 195], delays: [0.0036, 0.0047], pipes: [72, 105, 174], intake: [300, 955],
      pulseBalance: 0.97, exhaustBalance: 0.92, turbo: 0.2, boostRpm: [900, 1750], turbine: [1640, 0, 0], supercharger: 0, blowerCycles: 0,
    },
  },
  swat: {
    voice: 'diesel',
    transmission: {
      idleRpm: 675, redlineRpm: 3450, gearRedlineSpeedsMps: [9, 15, 22, 29, 38],
      reverseRedlineSpeedMps: 10.8, upshiftRpm: [2100, 3150],
      downshiftRpm: 1100, shiftSeconds: 0.19, shiftLoadCut: 0.52,
    },
    timbre: {
      softWidth: 0.022, hardWidth: 0.009, events: crossplaneEvents,
      response: [1840, 0.74, 180], delays: [0.0031, 0.0044], pipes: [78, 115, 223], intake: [365, 1250],
      pulseBalance: 0.92, exhaustBalance: 0.85, turbo: 0.42, boostRpm: [1100, 2400], turbine: [1860, 0, 0], supercharger: 0, blowerCycles: 0,
    },
  },
});

/** @typedef {{ [K in keyof typeof vehicleAudio]: typeof vehicleAudio[K] extends { transmission: Transmission } ? K : never }[keyof typeof vehicleAudio]} ProceduralVehicle */

/** @param {string} id @returns {id is ProceduralVehicle} */
export function hasProceduralAudio(id) {
  return Object.hasOwn(vehicleAudio, id) && 'transmission' in vehicleAudio[/** @type {keyof typeof vehicleAudio} */ (id)];
}

export const maxEngineRpm = Math.max(...Object.values(vehicleAudio).map(entry =>
  'transmission' in entry ? entry.transmission.redlineRpm : 0));
