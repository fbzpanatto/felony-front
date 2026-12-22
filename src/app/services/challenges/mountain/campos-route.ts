import { gutterHeight } from '../../graphics/gutter-height';
import type { SuspensionPhysics } from '../../suspension-physics';
import { TyreContact } from '../tyre-contact';
import { Ground } from '../tyre-grip';
import { roadImpact } from '../../game/world-hit';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { realRoad } from '../../places/real-road/real-road';
import { Challenge, Course, Point } from '../course';
import { mountainOrigin, surveys, type SerraDirection } from './campos-data';
import { mountainSurvey, rallyTracks, tracks, type DriftTrack } from './mountain-tracks';
import { FafeContact, FAFE_VERGE } from './fafe-contact';
import type { Vehicle } from '../../../models/vehicle';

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
    vergeWidth: survey.stage ? FAFE_VERGE : undefined,
    firstPavedSpan: 0, gutters: !rallyTracks.has(track), points, heights, stations, sections: surveyInfo.sections, bendAxis, bendNodes, laneWidth, origin: mountainOrigin,
    heightAt, kilometerMarks: surveyInfo.kilometerMarks, altitude: y => anchor[2] + (y - mountainOrigin.y),
  });
  const spine = road.sections.slice(1, -1).map(({ p }) => p);
  const course: Course = {
    ...driftRules, name: tracks[track].name,
    length: spine.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - spine[i - 1].x, p.z - spine[i - 1].z) : 0, 0), start: points[0], gates: points.slice(1),
    gateWidths: road.layout.slice(1).map(lane => lane.radius + (survey.stage ? road.vergeWidth : 0)),
  };
  const rails = TownBarriers.fromRoad(road);
  const collide = roadImpact(rails);
  const stage = survey.stage;
  const tarmac = stage && ((along: number) => {
    const m = direction === 'down' ? along : surveyInfo.axisMeters - along;
    return (m >= stage.vila[0] && m < stage.vila[1]) || (m >= stage.confurco[0] && m < stage.confurco[1]);
  });
  const pavedAt = tarmac && ((x: number, z: number) => tarmac(road.surfaceSample(x, z).along));
  const createRallyContact = tarmac && ((car: Vehicle, suspension?: SuspensionPhysics) => new FafeContact(car, road, tarmac, suspension));
  const driftSurface = (x: number, z: number) => {
    const { height, offset, radius } = road.surfaceSample(x, z);
    if (offset <= radius) return { height, relief: true, finish: Ground.Asphalt };
    const y = gutterHeight(height, x, z, road.gutterProbe);
    return { height: y, relief: true, support: y - height, finish: y < height ? Ground.Asphalt : Ground.Grass };
  };
  const createContact = stage ? undefined : (car: Vehicle, suspension?: SuspensionPhysics) => new TyreContact(car, driftSurface, { slope: false, suspension });
  return { ...road, course, collide, horizonAt: survey.horizonAt, stage, tarmac, pavedAt, createRallyContact, createContact, driftSurface };
}

export type MountainRoute = ReturnType<typeof camposRoute>;
