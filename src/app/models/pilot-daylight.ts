import { clamp } from './utils';

/**
 * Porto Norte daylight (pilot `lightPreset` / `lightSchedule`): four presets blended with a
 * smoothstep over the game hour. The pilot clock starts at 09:00 and runs a 24 h day in 360 s,
 * so its schedule seconds map to 09:00, 11:40, 16:32, 20:28, 03:00 and 05:16.
 */

interface Preset {
  readonly background: number;
  readonly sky: number;
  readonly ground: number;
  readonly sun: number;
  readonly ambient: number;
  readonly sunPower: number;
  readonly street: number;
}

const DAY: Preset = { background: 0xc2ccdb, sky: 0xc4d8f5, ground: 0x827969, sun: 0xffe7c9, ambient: 1.27, sunPower: 3.58, street: 0 };
const AFTERNOON: Preset = { background: 0xd8ac89, sky: 0xc7d1e3, ground: 0x998271, sun: 0xffbf84, ambient: 1.10, sunPower: 2.47, street: 0.08 };
const NIGHT: Preset = { background: 0x465777, sky: 0xb7c1d8, ground: 0x847a76, sun: 0xd1dcf5, ambient: 1.17, sunPower: 0.64, street: 1 };
const DAWN: Preset = { background: 0xb0a8ae, sky: 0xd4cadf, ground: 0x8f7674, sun: 0xffc5ac, ambient: 1.31, sunPower: 1.35, street: 0.31 };

const pilotHour = (second: number): number => (9 + second * 24 / 360) % 24;

const SCHEDULE: readonly (readonly [number, Preset])[] = ([
  [pilotHour(0), DAY], [pilotHour(40), DAY], [pilotHour(113), AFTERNOON],
  [pilotHour(172), NIGHT], [pilotHour(270), NIGHT], [pilotHour(304), DAWN],
] as [number, Preset][]).sort((a, b) => a[0] - b[0]);

/** Fixed pilot sun direction (light comes from -x, +z, above), normalised. */
export const PILOT_SUN_DIR = (() => {
  const x = -57, y = 57, z = 33, l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
})();

/** Pilot FogExp2 density, scaled from pilot metres to the game's 1.3x street. */
// FogExp2 squares density, so this halves the previous full fog's optical depth.
export const PILOT_FOG_DENSITY = (0.0032 / 1.3) * Math.SQRT1_2;

/** Pilot renderer exposure under ACES. */
export const PILOT_EXPOSURE = 1.02;

export interface PilotDaylight {
  background: number; sky: number; ground: number; sun: number;
  ambient: number; sunPower: number; street: number;
}

export function makePilotDaylight(): PilotDaylight {
  return { background: 0, sky: 0, ground: 0, sun: 0, ambient: 1, sunPower: 1, street: 0 };
}

function mixHex(a: number, b: number, t: number): number {
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const ca = (a >> shift) & 0xff, cb = (b >> shift) & 0xff;
    out |= Math.round(ca + (cb - ca) * t) << shift;
  }
  return out;
}

/** Blends the pilot presets at `hour` into `out` without allocating. */
export function samplePilotDaylight(hour: number, out: PilotDaylight): PilotDaylight {
  const h = ((hour % 24) + 24) % 24;
  let k = SCHEDULE.length - 1;
  for (let i = 0; i < SCHEDULE.length; i++) if (SCHEDULE[i][0] > h) { k = i - 1; break; }
  if (k < 0) k = SCHEDULE.length - 1;
  const [ha, a] = SCHEDULE[k];
  const [hb, b] = SCHEDULE[(k + 1) % SCHEDULE.length];
  let span = hb - ha; if (span <= 0) span += 24;
  let d = h - ha; if (d < 0) d += 24;
  const f = clamp(d / span, 0, 1);
  const t = f * f * (3 - 2 * f);
  out.background = mixHex(a.background, b.background, t);
  out.sky = mixHex(a.sky, b.sky, t);
  out.ground = mixHex(a.ground, b.ground, t);
  out.sun = mixHex(a.sun, b.sun, t);
  out.ambient = a.ambient + (b.ambient - a.ambient) * t;
  out.sunPower = a.sunPower + (b.sunPower - a.sunPower) * t;
  out.street = a.street + (b.street - a.street) * t;
  return out;
}

/** Pilot `roomSchedule`: share of rooms with the light on, by hour. */
const ROOMS: readonly (readonly [number, number])[] = [
  [0, 0.29], [3, 0.1], [5, 0.075], [6, 0.13], [7, 0], [17, 0], [18.5, 0.26], [21, 0.68], [22.5, 0.57], [24, 0.29],
];

export function pilotRooms(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  let k = 0;
  while (k < ROOMS.length - 2 && ROOMS[k + 1][0] <= h) k++;
  const [from, low] = ROOMS[k], [to, high] = ROOMS[k + 1];
  const f = clamp((h - from) / (to - from), 0, 1);
  return low + (high - low) * f * f * (3 - 2 * f);
}

/** Night meshes (window glow, light pools) show once either rooms or street lights are on. */
export function pilotNightVisible(hour: number, street: number): boolean {
  return street > 0.02 || pilotRooms(hour) > 0.005;
}
