import { CONFIG } from '../../../models/constants';
import { EDGE_INSET, RAIL_OFFSET } from '../../places/real-road/real-road';
import type pack from '../../../../../public/assets/places/haruna/v1/survey.json';
import { camposSurvey, groundHeight, loadCampos, localAxis, roadMeters, terrainGrid, type SerraDirection } from './campos-data';
import { horizonHeight, loadHorizon } from './mountain-horizon';

export const tracks = {
  sp123: { label: 'SP-123', name: 'Campos do Jordão', button: 'Campos', detail: 'Serra completa', markerInterval: 10 },
  haruna: { label: 'Rota 33', name: 'Monte Haruna', button: 'Akina', detail: 'Gunma · Japão', markerInterval: 20 },
  rastro: { label: 'SC-390', name: 'Serra do Rio do Rastro', button: 'Rastro', detail: 'Santa Catarina', markerInterval: 20 },
  fafe: { label: 'Fafe', name: 'Fafe · Lameirinha', button: 'Fafe', detail: 'Rally de Portugal', markerInterval: 20 },
} as const;

export type ChallengeMode = 'drift' | 'rally';
export const rallyTracks: ReadonlySet<DriftTrack> = new Set(['fafe']);

/** Client and server replay must build the same run: gravel grip on rally stages. */
export function runSurface(track: DriftTrack): RunSurface {
  return rallyTracks.has(track) ? { offroad: CONFIG.OFFROAD_GRAVEL } : {};
}
export interface RunSurface { offroad?: number }

export type DriftTrack = keyof typeof tracks;
type PackTrack = Exclude<DriftTrack, 'sp123'>;
export interface RallyStage {
  vila: number[];
  pereira: number;
  confurco: number[];
  jump: number;
}
export type MountainPack = typeof pack & { stage?: RallyStage };

// Keep the downhill survey breaks at the tight hairpins when fitting the axis.
const packs: Record<PackTrack, { path: string; laneWidth: number; bendNodes: readonly number[] }> = {
  haruna: { path: '/assets/places/haruna/v1/survey.json', laneWidth: 4.68, bendNodes: [332] },
  rastro: { path: '/assets/places/rastro/v1/survey.json', laneWidth: 4.16, bendNodes: [169, 259] },
  fafe: { path: '/assets/places/fafe/v1/survey.json', laneWidth: 3, bendNodes: [] },
};

const installed: Partial<Record<PackTrack, Record<SerraDirection, ReturnType<typeof packSurvey>> & { terrain: MountainPack['terrain'] }>> = {};
const pending: Partial<Record<PackTrack, Promise<void>>> = {};

function packSurvey(track: PackTrack, data: MountainPack, direction: SerraDirection) {
  const { coordinates, length: axisMeters, axis, terrain } = data;
  const down = direction === 'down';
  const anchor = coordinates[0];
  // The rally axis is already faired offline. A second 1.5 m simplification clips the switchbacks.
  const bendNodes = data.stage ? axis.map((_, i) => i) : packs[track].bendNodes;
  const startKm = down ? 0 : axisMeters / 1000;
  const endKm = down ? axisMeters / 1000 : 0;
  return {
    anchor, stage: data.stage, laneWidth: packs[track].laneWidth, bendNodes: bendNodes.map(node => down ? node : axis.length - 1 - node),
    heightAt: (x: number, z: number) => groundHeight(x, z, anchor, terrain),
    geometry: { coordinates: down ? coordinates : [...coordinates].reverse() },
    properties: {
      startKm, endKm, axisMeters, stepMeters: axisMeters / (coordinates.length - 1), axisXY: down ? axis : [...axis].reverse(),
      kilometerMarks: [[0, startKm], [axisMeters, endKm]],
      sections: [{ fromIndex: 0, lanes: 2, travelLanes: 1, structure: 'road' }],
    },
  };
}

export function installTrack(track: PackTrack, data: MountainPack): void {
  if (track === 'fafe' && !data.stage) throw new Error('Missing Fafe stage landmarks');
  installed[track] = { down: packSurvey(track, data, 'down'), up: packSurvey(track, data, 'up'), terrain: data.terrain };
}

export function loadTrack(track: DriftTrack): Promise<void> {
  return Promise.all([loadSurvey(track), loadHorizon(track)]).then(() => undefined);
}

function loadSurvey(track: DriftTrack): Promise<void> {
  if (track === 'sp123') return loadCampos();
  if (installed[track]) return Promise.resolve();
  return pending[track] ??= fetch(packs[track].path).then(response => {
    if (!response.ok) throw new Error(track + ' HTTP ' + response.status);
    return response.json();
  }).then(data => installTrack(track, data)).finally(() => delete pending[track]);
}

export function mountainSurvey(track: DriftTrack, direction: SerraDirection, short = false) {
  const survey = track === 'sp123' ? {
    ...camposSurvey(direction, short), anchor: roadMeters[0], stage: undefined, heightAt: groundHeight, laneWidth: undefined, bendNodes: undefined,
  } : installed[track]![direction];
  const detail = track === 'sp123' ? terrainGrid : installed[track]!.terrain;
  // Leave 15 cm inside the rail so successive sections cannot turn back on themselves.
  const bendRadius = survey.laneWidth && !survey.stage ? survey.laneWidth + EDGE_INSET + RAIL_OFFSET + .15 : undefined;
  return { ...survey, bendRadius, bendAxis: localAxis(survey.properties.axisXY, survey.anchor), horizonAt: horizonHeight(track, survey.anchor, detail, survey.heightAt) };
}
