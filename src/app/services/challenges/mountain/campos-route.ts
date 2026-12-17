import { Vector2 } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { CONFIG } from '../../../models/constants';
import { sweepRoad } from '../../game/place-support';
import { resolveWallImpact } from '../../game/world-hit';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { realRoad } from '../../places/real-road/real-road';
import { Challenge, Course, Point } from '../course';
import { groundHeight, roadMeters, mountainOrigin, surveys, camposSurvey, localAxis, type SerraDirection } from './campos-data';

export const camposChallenge: Challenge = {
  name: 'Campos do Jordão',
  goal: 'Drift 60% · Velocidade em drift 20% · Tempo 20%. Sem drift, zero pontos. O menor tempo desempata.',
  targets: [1000, 2500, 8000],
  get length() { return surveys.down.properties.axisMeters; },
};

export function camposRoute(direction: SerraDirection = 'down', short = false) {
  const survey = camposSurvey(direction, short), surveyInfo = survey.properties;
  const coordinates = survey.geometry.coordinates;
  const points: Point[] = coordinates.map(([east, north]) => [mountainOrigin.x + (east - roadMeters[0][0]), mountainOrigin.z + (roadMeters[0][1] - north)]);
  const heights = coordinates.map(([, , y]) => mountainOrigin.y + (y - roadMeters[0][2]));
  const stations = points.map((_, i) => 'meters' in survey ? survey.meters[i]
    : i === points.length - 1 ? surveyInfo.axisMeters : i * surveyInfo.stepMeters);
  const road = realRoad({
    firstPavedSpan: 0, gutters: true, points, heights, stations, sections: surveyInfo.sections, bendAxis: localAxis(surveyInfo.axisXY), origin: mountainOrigin,
    heightAt: groundHeight, kilometerMarks: surveyInfo.kilometerMarks, altitude: y => roadMeters[0][2] + (y - mountainOrigin.y),
  });
  const spine = road.sections.slice(1, -1).map(({ p }) => p);
  const course: Course = {
    ...camposChallenge, length: spine.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - spine[i - 1].x, p.z - spine[i - 1].z) : 0, 0), start: points[0], gates: points.slice(1),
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
