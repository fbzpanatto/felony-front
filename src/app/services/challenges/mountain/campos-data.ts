import type survey from './sp123.geojson.json';
import type ascent from './sp123-up.geojson.json';
import type pilot from './campos-pilot.json';
import type terrain from './sp123-terrain.json';

export let surveys: { down: typeof survey; up: typeof ascent };
export let roadMeters: number[][];
export type SerraDirection = keyof typeof surveys;
export let terrainGrid: typeof terrain;
let pilotData: typeof pilot;
let pending: Promise<void> | undefined;

export function installCampos(down: typeof survey, up: typeof ascent, dem: typeof terrain, short: typeof pilot) {
  surveys = { down, up };
  roadMeters = down.geometry.coordinates;
  terrainGrid = dem;
  pilotData = short;
  pilotSurveys = { down: pilotSurvey('down'), up: pilotSurvey('up') };
}

async function read<T>(name: string): Promise<T> {
  const response = await fetch('/assets/places/sp123/v1/' + name);
  if (!response.ok) throw new Error('SP-123: ' + name + ' HTTP ' + response.status);
  return response.json();
}

export function loadCampos(): Promise<void> {
  if (surveys) return Promise.resolve();
  return pending ??= Promise.all([
    read<typeof survey>('sp123.geojson.json'), read<typeof ascent>('sp123-up.geojson.json'),
    read<typeof terrain>('sp123-terrain.json'), read<typeof pilot>('campos-pilot.json'),
  ]).then(data => installCampos(...data)).catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
}

export const mountainOrigin = { x: 1800, y: 1200, z: 1800 };

function pilotSurvey(direction: SerraDirection) {
  const pilot = pilotData;
  const down = direction === 'down';
  const coordinates = down ? pilot.coordinates : [...pilot.coordinates].reverse();
  const meters = [0];
  for (let i = 1; i < coordinates.length; i++) {
    const [x, y] = coordinates[i], prev = coordinates[i - 1];
    meters.push(meters[i - 1] + Math.hypot(x - prev[0], y - prev[1]));
  }
  const axisMeters = meters[meters.length - 1];
  const startKm = down ? pilot.startKm : pilot.endKm, endKm = down ? pilot.endKm : pilot.startKm;
  return { geometry: { coordinates }, meters, properties: {
    axisMeters, startKm, endKm, kilometerMarks: [[0, startKm], [axisMeters, endKm]],
    axisXY: coordinates, stepMeters: 0, sections: [{ fromIndex: 0, lanes: 2, travelLanes: 1, structure: 'road' }],
  } };
}

let pilotSurveys: Record<SerraDirection, ReturnType<typeof pilotSurvey>>;
export function camposSurvey(direction: SerraDirection, short: boolean) {
  return short ? pilotSurveys[direction] : surveys[direction];
}

export function localAxis(axis: readonly (readonly number[])[], anchor = roadMeters[0]): number[][] {
  return axis.map(([east, north]) => [east - anchor[0], anchor[1] - north]);
}

export function groundHeight(x: number, z: number, anchor = roadMeters[0], grid = terrainGrid): number {
  const [east, north, altitude] = anchor;
  const { cols, rows, step, heights } = grid;
  const u = Math.max(0, Math.min(cols - 1, (east + (x - mountainOrigin.x) - grid.x) / step));
  const v = Math.max(0, Math.min(rows - 1, (north - (z - mountainOrigin.z) - grid.y) / step));
  const i = Math.min(cols - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v));
  const k = j * cols + i, fx = u - i, fz = v - j;
  const a = heights[k] + fx * (heights[k + 1] - heights[k]);
  const b = heights[k + cols] + fx * (heights[k + cols + 1] - heights[k + cols]);
  return mountainOrigin.y + (a + fz * (b - a) - altitude);
}
