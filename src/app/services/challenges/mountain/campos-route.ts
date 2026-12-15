import { realRoad } from '../../places/real-road/real-road';
import { Challenge, Course, Point } from '../course';
import { groundHeight, roadMeters, mountainOrigin, surveys, camposSurvey, localAxis, type SerraDirection } from './campos-data';

export const camposChallenge: Challenge = {
  name: 'Campos do Jordão',
  goal: 'Ligue duas derrapagens de lados opostos. Vale a melhor sequência.',
  targets: [15, 35, 65], turns: [], drift: 'switch',
  get length() { return surveys.down.properties.axisMeters; }, timeLimit: Infinity,
  build: { type: 'bavarian', upgrades: { maxSpeed: 2, accel: 6 }, parts: ['engine-cam', 'turbo-junk', 'drift'] },
};

export function camposRoute(direction: SerraDirection = 'down', short = false) {
  const survey = camposSurvey(direction, short), surveyInfo = survey.properties;
  const coordinates = survey.geometry.coordinates;
  const points: Point[] = coordinates.map(([east, north]) => [mountainOrigin.x + (east - roadMeters[0][0]), mountainOrigin.z + (roadMeters[0][1] - north)]);
  const heights = coordinates.map(([, , y]) => mountainOrigin.y + (y - roadMeters[0][2]));
  const stations = points.map((_, i) => 'meters' in survey ? survey.meters[i]
    : i === points.length - 1 ? surveyInfo.axisMeters : i * surveyInfo.stepMeters);
  const road = realRoad({
    gutters: true, points, heights, stations, sections: surveyInfo.sections, bendAxis: localAxis(surveyInfo.axisXY), origin: mountainOrigin,
    heightAt: groundHeight, kilometerMarks: surveyInfo.kilometerMarks, altitude: y => roadMeters[0][2] + (y - mountainOrigin.y),
  });
  const spine = road.sections.slice(1, -1).map(({ p }) => p);
  const course: Course = {
    ...camposChallenge, length: spine.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - spine[i - 1].x, p.z - spine[i - 1].z) : 0, 0), start: points[0], gates: points.slice(1),
    cones: new Map(), gateWidths: road.layout.slice(1).map(lane => lane.radius),
  };
  return { ...road, course };
}

export type MountainRoute = ReturnType<typeof camposRoute>;
