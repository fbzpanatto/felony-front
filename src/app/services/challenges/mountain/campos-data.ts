import survey from './sp123.geojson.json';
import ascent from './sp123-up.geojson.json';
import pilot from './campos-pilot.json';
import terrain from './sp123-terrain.json';

export const roadMeters = survey.geometry.coordinates;
export const surveys = { down: survey, up: ascent };
export type SerraDirection = keyof typeof surveys;
export const terrainGrid = terrain;
export const mountainOrigin = { x: 1800, y: 1200, z: 1800 };

function pilotSurvey(direction: SerraDirection) {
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

const pilotSurveys = { down: pilotSurvey('down'), up: pilotSurvey('up') };
export function camposSurvey(direction: SerraDirection, short: boolean) {
  return short ? pilotSurveys[direction] : surveys[direction];
}

export function localAxis(axis: readonly (readonly number[])[]): number[][] {
  return axis.map(([east, north]) => [east - roadMeters[0][0], roadMeters[0][1] - north]);
}

export function groundHeight(x: number, z: number): number {
  const [east, north, altitude] = roadMeters[0];
  const { cols, rows, step, heights } = terrainGrid;
  const u = Math.max(0, Math.min(cols - 1, (east + (x - mountainOrigin.x) - terrainGrid.x) / step));
  const v = Math.max(0, Math.min(rows - 1, (north - (z - mountainOrigin.z) - terrainGrid.y) / step));
  const i = Math.min(cols - 2, Math.floor(u)), j = Math.min(rows - 2, Math.floor(v));
  const k = j * cols + i, fx = u - i, fz = v - j;
  const a = heights[k] + fx * (heights[k + 1] - heights[k]);
  const b = heights[k + cols] + fx * (heights[k + cols + 1] - heights[k + cols]);
  return mountainOrigin.y + (a + fz * (b - a) - altitude);
}
