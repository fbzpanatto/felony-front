// @ts-check
import { civicB16, integraB18, chevetteFour, golAp, corollaFour, corollaCross, golfTurbo, ae86Twenty, silviaSr20, powerRageFour, evo4g63, deltaIntegrale, escortYb, rx7Rotary } from './pipe-engine-fours.js';
import { z350V6, prvV6, supra2jz, skylineRb26, ttrsFive, ttrsRace } from './pipe-engine-sixes.js';
import { coyoteV8, corvetteLs1, magnum440, smallBlockVan, lightningV8, f40V8, bullV12 } from './pipe-engine-eights.js';
import { panigaleV4, hornetFour, deliverySix, volvoD13, cityBusSix, powerstrokeV8 } from './pipe-engine-work.js';
import { bavarianBurble, bavarianFirst, bavarianGears, deoraBlown, mach6Turbine } from './pipe-engine-voices.js';

/** @typedef {import('./pipe-engine-voices.js').PipeEngine} PipeEngine */
/** @typedef {import('../../src/app/services/audio/virtual-transmission').VirtualTransmissionProfile} Transmission */
/** `turbo` is the boost the engine carries, which softens its engine braking.
 * @typedef {{ voice: string, transmission: Transmission, pipes: PipeEngine, trials?: readonly PipeEngine[], turbo?: number }} VehicleAudio */

/** @satisfies {Record<import('../../src/app/models/types').VehicleType, VehicleAudio>} */
export const vehicleAudio = /** @type {const} */ ({
  sedan: {
    voice: 'i4',
    transmission: {
      idleRpm: 800, redlineRpm: 6100, gearRedlineSpeedsMps: [10, 16, 23, 30, 39],
      reverseRedlineSpeedMps: 11.4, upshiftRpm: [3480, 5750],
      downshiftRpm: 1960, shiftSeconds: 0.13, shiftLoadCut: 0.45,
    },
    pipes: civicB16,
  },
  chevette: {
    voice: 'i4',
    transmission: {
      idleRpm: 820, redlineRpm: 5800, gearRedlineSpeedsMps: [11, 19, 28, 39],
      reverseRedlineSpeedMps: 10.5, upshiftRpm: [3200, 5450],
      downshiftRpm: 1750, shiftSeconds: 0.18, shiftLoadCut: 0.5,
    },
    pipes: chevetteFour,
  },
  gol: {
    voice: 'i4',
    transmission: {
      idleRpm: 850, redlineRpm: 6300, gearRedlineSpeedsMps: [10, 16.5, 23.5, 31, 40],
      reverseRedlineSpeedMps: 11.4, upshiftRpm: [3500, 5950],
      downshiftRpm: 1960, shiftSeconds: 0.13, shiftLoadCut: 0.45,
    },
    pipes: golAp,
  },
  taxi: {
    voice: 'i4',
    transmission: {
      idleRpm: 740, redlineRpm: 5700, gearRedlineSpeedsMps: [11, 18, 26, 38],
      reverseRedlineSpeedMps: 10.8, upshiftRpm: [3180, 5350],
      downshiftRpm: 1700, shiftSeconds: 0.19, shiftLoadCut: 0.47,
    },
    pipes: corollaFour,
  },
  van: {
    voice: 'v8-old',
    transmission: {
      idleRpm: 750, redlineRpm: 5300, gearRedlineSpeedsMps: [8, 13, 19, 25, 32],
      reverseRedlineSpeedMps: 9, upshiftRpm: [3000, 4950],
      downshiftRpm: 1530, shiftSeconds: 0.2, shiftLoadCut: 0.54,
    },
    pipes: smallBlockVan,
  },
  pickup: {
    voice: 'v8-blown',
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
    pipes: lightningV8,
  },
  hatch: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 775, redlineRpm: 6300, gearRedlineSpeedsMps: [10.5, 16, 22.5, 29, 37],
      reverseRedlineSpeedMps: 10.5, upshiftRpm: [3450, 5900],
      downshiftRpm: 1910, shiftSeconds: 0.15, shiftLoadCut: 0.51,
    },
    pipes: golfTurbo,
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
    pipes: ae86Twenty,
  },
  kanjo: {
    voice: 'v6',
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
    pipes: z350V6,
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
    pipes: rx7Rotary, turbo: 0.88,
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
    pipes: bavarianBurble,
    trials: [bavarianGears, bavarianFirst],
  },
  deora: {
    voice: 'v8-blown',
    transmission: {
      idleRpm: 780,
      redlineRpm: 6800,
      gearRedlineSpeedsMps: [14, 21, 28.5, 36.5, 45, 54.5, 67],
      reverseRedlineSpeedMps: 13.5,
      upshiftRpm: [3700, 6500],
      downshiftRpm: 2300,
      shiftSeconds: 0.09,
      shiftLoadCut: 0.66,
    },
    pipes: deoraBlown,
  },
  mach6: {
    voice: 'v8-turbine',
    transmission: {
      idleRpm: 1500,
      redlineRpm: 9200,
      gearRedlineSpeedsMps: [20, 29, 38, 47, 56, 68],
      reverseRedlineSpeedMps: 15,
      upshiftRpm: [5200, 8900],
      downshiftRpm: 3600,
      shiftSeconds: 0.08,
      shiftLoadCut: 0.6,
    },
    pipes: mach6Turbine,
  },
  esprit: {
    voice: 'i4-turbo',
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
    pipes: silviaSr20, turbo: 0.96,
  },
  superbike: {
    voice: 'v4-moto',
    transmission: {
      idleRpm: 1500, redlineRpm: 15200, gearRedlineSpeedsMps: [19, 28, 37, 45, 53, 61],
      reverseRedlineSpeedMps: 15, upshiftRpm: [8900, 14700],
      downshiftRpm: 5100, shiftSeconds: 0.06, shiftLoadCut: 0.6,
    },
    pipes: panigaleV4,
  },
  moto: {
    voice: 'i4-moto',
    transmission: {
      idleRpm: 1450, redlineRpm: 14500, gearRedlineSpeedsMps: [15, 23, 31, 38, 45, 52],
      reverseRedlineSpeedMps: 15, upshiftRpm: [8400, 14000],
      downshiftRpm: 4750, shiftSeconds: 0.075, shiftLoadCut: 0.64,
    },
    pipes: hornetFour,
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
    pipes: supra2jz, turbo: 1,
  },
  kaido: {
    voice: 'i6-turbo',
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
    pipes: skylineRb26, turbo: 0.85,
  },
  ttrs: {
    voice: 'i5-turbo',
    transmission: {
      idleRpm: 850, redlineRpm: 7000, gearRedlineSpeedsMps: [12, 18, 25, 32, 39, 46, 54],
      reverseRedlineSpeedMps: 12, upshiftRpm: [3500, 6600], downshiftRpm: 2200, shiftSeconds: 0.09, shiftLoadCut: 0.62,
    },
    pipes: ttrsFive, turbo: 1,
  },
  ttrscup: {
    voice: 'i5-turbo',
    transmission: {
      idleRpm: 950, redlineRpm: 7600, gearRedlineSpeedsMps: [13, 20, 27, 35, 43, 51, 61],
      reverseRedlineSpeedMps: 12, upshiftRpm: [3900, 7200], downshiftRpm: 2400, shiftSeconds: 0.07, shiftLoadCut: 0.62,
    },
    pipes: ttrsRace, turbo: 1.15,
  },
  powerrage: {
    voice: 'i4-turbo',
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
    pipes: powerRageFour, turbo: 0.85,
  },
  kansainx: {
    voice: 'i4',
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
    pipes: integraB18,
  },
  delta: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 900, redlineRpm: 6900, gearRedlineSpeedsMps: [12, 20, 28, 37, 49],
      reverseRedlineSpeedMps: 13.8, upshiftRpm: [4300, 6600],
      downshiftRpm: 2420, shiftSeconds: 0.14, shiftLoadCut: 0.59,
    },
    pipes: deltaIntegrale, turbo: 0.91,
  },
  escort: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 900, redlineRpm: 6900, gearRedlineSpeedsMps: [13, 21, 29, 38, 50],
      reverseRedlineSpeedMps: 14.1, upshiftRpm: [4300, 6600],
      downshiftRpm: 2420, shiftSeconds: 0.14, shiftLoadCut: 0.59,
    },
    pipes: escortYb, turbo: 0.98,
  },
  dmc: {
    voice: 'v6-prv',
    transmission: {
      idleRpm: 775, redlineRpm: 5900, gearRedlineSpeedsMps: [15, 28, 44],
      reverseRedlineSpeedMps: 12.3, upshiftRpm: [3500, 5400],
      downshiftRpm: 1690, shiftSeconds: 0.22, shiftLoadCut: 0.58,
    },
    pipes: prvV6,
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
    pipes: magnum440,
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
    pipes: coyoteV8,
  },
  interceptor: {
    voice: 'i4',
    transmission: {
      idleRpm: 725, redlineRpm: 6400, gearRedlineSpeedsMps: [15, 23, 32, 42, 50, 58],
      reverseRedlineSpeedMps: 16.2, upshiftRpm: [3750, 6050],
      downshiftRpm: 2050, shiftSeconds: 0.115, shiftLoadCut: 0.5,
    },
    pipes: corollaCross,
  },
  'interceptor-c5': {
    voice: 'v8-modern',
    transmission: {
      idleRpm: 800, redlineRpm: 6400, gearRedlineSpeedsMps: [16, 24, 33, 41, 49, 59],
      reverseRedlineSpeedMps: 16.2, upshiftRpm: [4000, 6150],
      downshiftRpm: 2050, shiftSeconds: 0.105, shiftLoadCut: 0.5,
    },
    pipes: corvetteLs1,
  },
  fuoco: {
    voice: 'v8-flatplane-tt',
    transmission: {
      idleRpm: 1000, redlineRpm: 8000, gearRedlineSpeedsMps: [18, 29, 40, 50, 61],
      reverseRedlineSpeedMps: 17.4, upshiftRpm: [4700, 7750],
      downshiftRpm: 2600, shiftSeconds: 0.13, shiftLoadCut: 0.59,
    },
    pipes: f40V8, turbo: 0.92,
  },
  countach: {
    voice: 'v12',
    transmission: {
      idleRpm: 950, redlineRpm: 7800, gearRedlineSpeedsMps: [16, 26, 36, 46, 55],
      reverseRedlineSpeedMps: 15.6, upshiftRpm: [4500, 7550],
      downshiftRpm: 2500, shiftSeconds: 0.14, shiftLoadCut: 0.53,
    },
    pipes: bullV12,
  },
  shogun: {
    voice: 'i4-turbo',
    transmission: {
      idleRpm: 850, redlineRpm: 7000, gearRedlineSpeedsMps: [13, 21, 29, 38, 48],
      reverseRedlineSpeedMps: 13.5, upshiftRpm: [4200, 6700],
      downshiftRpm: 2350, shiftSeconds: 0.14, shiftLoadCut: 0.57,
    },
    pipes: evo4g63, turbo: 0.84,
  },
  truck: {
    voice: 'diesel',
    transmission: {
      idleRpm: 650, redlineRpm: 2650, gearRedlineSpeedsMps: [5, 8.5, 12, 16.5, 21, 27],
      reverseRedlineSpeedMps: 7.5, upshiftRpm: [1570, 2430],
      downshiftRpm: 830, shiftSeconds: 0.24, shiftLoadCut: 0.58,
    },
    pipes: deliverySix, turbo: 0.3,
  },
  semi: {
    voice: 'diesel',
    transmission: {
      idleRpm: 580, redlineRpm: 2200, gearRedlineSpeedsMps: [3.5, 5.5, 8, 11, 14, 17.5, 21, 26],
      reverseRedlineSpeedMps: 7.2, upshiftRpm: [1370, 2040],
      downshiftRpm: 725, shiftSeconds: 0.25, shiftLoadCut: 0.62,
    },
    pipes: volvoD13, turbo: 0.4,
  },
  bus: {
    voice: 'diesel',
    transmission: {
      idleRpm: 640, redlineRpm: 2400, gearRedlineSpeedsMps: [6, 10, 15, 19, 24],
      reverseRedlineSpeedMps: 6.6, upshiftRpm: [1480, 2210],
      downshiftRpm: 785, shiftSeconds: 0.2, shiftLoadCut: 0.47,
    },
    pipes: cityBusSix, turbo: 0.2,
  },
  swat: {
    voice: 'diesel',
    transmission: {
      idleRpm: 675, redlineRpm: 3450, gearRedlineSpeedsMps: [9, 15, 22, 29, 38],
      reverseRedlineSpeedMps: 10.8, upshiftRpm: [2100, 3150],
      downshiftRpm: 1100, shiftSeconds: 0.19, shiftLoadCut: 0.52,
    },
    pipes: powerstrokeV8, turbo: 0.42,
  },
});

/** @typedef {keyof typeof vehicleAudio} ProceduralVehicle */

/** @param {string} id @returns {id is ProceduralVehicle} */
export function hasProceduralAudio(id) {
  return Object.hasOwn(vehicleAudio, id);
}

/** True when the exhaust of this car pops after a lift. Fire comes out with every pop, so a new sound with pops needs nothing else.
 * @param {string} id */
export function popsExhaust(id) {
  return hasProceduralAudio(id) && vehicleAudio[id].pipes.overrun.popChance > 0;
}

/** @param {ProceduralVehicle} id @param {number} [trial] 0 is the sound of the car, 1 and up its `trials` @returns {PipeEngine} */
export function pipeSound(id, trial = 0) {
  /** @type {VehicleAudio} */
  const { pipes, trials } = vehicleAudio[id];
  return trials?.[trial - 1] ?? pipes;
}

export const maxEngineRpm = Math.max(...Object.values(vehicleAudio).map(({ transmission }) => transmission.redlineRpm));
