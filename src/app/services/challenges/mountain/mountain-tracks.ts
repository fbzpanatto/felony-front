import type pack from '../../../../../public/assets/places/haruna/v1/survey.json';
import { camposSurvey, groundHeight, loadCampos, localAxis, roadMeters, type SerraDirection } from './campos-data';

export const tracks = {
  sp123: { label: 'SP-123', name: 'Campos do Jordão', button: 'Campos', detail: 'Serra completa', markerInterval: 10 },
  haruna: { label: 'Rota 33', name: 'Monte Haruna', button: 'Akina', detail: 'Gunma · Japão', markerInterval: 20 },
} as const;

export type DriftTrack = keyof typeof tracks;
let haruna: Record<SerraDirection, ReturnType<typeof harunaSurvey>> | undefined;
let pending: Promise<void> | undefined;

function harunaSurvey(data: typeof pack, direction: SerraDirection) {
  const { coordinates, length: axisMeters, axis, terrain } = data;
  const down = direction === 'down';
  const anchor = coordinates[0];
  const apex = 332; // Keep OSM node 915594871 so the inner guardrail cannot fold back.
  const startKm = down ? 0 : axisMeters / 1000;
  const endKm = down ? axisMeters / 1000 : 0;
  return {
    anchor, laneWidth: 3.6, bendNodes: [down ? apex : axis.length - 1 - apex],
    heightAt: (x: number, z: number) => groundHeight(x, z, anchor, terrain),
    geometry: { coordinates: down ? coordinates : [...coordinates].reverse() },
    properties: {
      startKm, endKm, axisMeters, stepMeters: axisMeters / (coordinates.length - 1), axisXY: down ? axis : [...axis].reverse(),
      kilometerMarks: [[0, startKm], [axisMeters, endKm]],
      sections: [{ fromIndex: 0, lanes: 2, travelLanes: 1, structure: 'road' }],
    },
  };
}

export function installHaruna(data: typeof pack): void {
  haruna = { down: harunaSurvey(data, 'down'), up: harunaSurvey(data, 'up') };
}

export function loadTrack(track: DriftTrack): Promise<void> {
  if (track === 'sp123') return loadCampos();
  if (haruna) return Promise.resolve();
  return pending ??= fetch('/assets/places/haruna/v1/survey.json').then(response => {
    if (!response.ok) throw new Error('Haruna HTTP ' + response.status);
    return response.json();
  }).then(installHaruna).finally(() => pending = undefined);
}

export function mountainSurvey(track: DriftTrack, direction: SerraDirection, short = false) {
  const survey = track === 'haruna' ? haruna![direction] : {
    ...camposSurvey(direction, short), anchor: roadMeters[0], heightAt: groundHeight, laneWidth: undefined, bendNodes: undefined,
  };
  return { ...survey, bendAxis: localAxis(survey.properties.axisXY, survey.anchor) };
}
