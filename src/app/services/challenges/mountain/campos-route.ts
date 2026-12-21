import { Vector2 } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { CONFIG } from '../../../models/constants';
import { sweepRoad } from '../../game/place-support';
import { resolveWallImpact } from '../../game/world-hit';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { realRoad } from '../../places/real-road/real-road';
import { Challenge, Course, Point } from '../course';
import { mountainOrigin, surveys, type SerraDirection } from './campos-data';
import { mountainSurvey, tracks, type DriftTrack } from './mountain-tracks';

export const driftRules: Pick<Challenge, 'goal' | 'targets'> = {
  goal: 'Drift 60% · Velocidade em drift 20% · Tempo 20%. Sem drift, zero pontos. O menor tempo desempata.',
  targets: [1000, 2500, 8000],
};

export const camposChallenge: Challenge = {
  ...driftRules, name: tracks.sp123.name,
  get length() { return surveys.down.properties.axisMeters; },
};

export function camposRoute(direction: SerraDirection = 'down', short = false) {
  return mountainRoute('sp123', direction, short);
}

export function mountainRoute(track: DriftTrack, direction: SerraDirection, short = false) {
  const survey = mountainSurvey(track, direction, short);
  const { anchor, properties: surveyInfo, heightAt, bendAxis, bendNodes, laneWidth } = survey;
  const coordinates = survey.geometry.coordinates;
  const points: Point[] = coordinates.map(([east, north]) => [mountainOrigin.x + (east - anchor[0]), mountainOrigin.z + (anchor[1] - north)]);
  const heights = coordinates.map(([, , y]) => mountainOrigin.y + (y - anchor[2]));
  const stations = points.map((_, i) => 'meters' in survey ? survey.meters[i]
    : i === points.length - 1 ? surveyInfo.axisMeters : i * survey.properties.stepMeters);
  const road = realRoad({
    firstPavedSpan: 0, gutters: true, points, heights, stations, sections: surveyInfo.sections, bendAxis, bendNodes, laneWidth, origin: mountainOrigin,
    heightAt, kilometerMarks: surveyInfo.kilometerMarks, altitude: y => anchor[2] + (y - mountainOrigin.y),
  });
  const spine = road.sections.slice(1, -1).map(({ p }) => p);
  const course: Course = {
    ...driftRules, name: tracks[track].name,
    length: spine.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - spine[i - 1].x, p.z - spine[i - 1].z) : 0, 0), start: points[0], gates: points.slice(1),
    gateWidths: road.layout.slice(1).map(lane => lane.radius),
  };
  const rails = TownBarriers.fromRoad(road);
  const normal = new Vector2();
  function collide(car: Vehicle, oldX: number, oldZ: number, oldAngle: number): number {
    if (!sweepRoad(car, rails, normal, oldX, oldZ, oldAngle)) return 0;
    return resolveWallImpact(car, normal, CONFIG.FIXED_DT);
  }
  return { ...road, course, collide };
}

export type MountainRoute = ReturnType<typeof camposRoute>;
