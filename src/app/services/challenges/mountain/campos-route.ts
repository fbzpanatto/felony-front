import { defaultTerrain } from '../../terrain-physics';
import { TyrePhysics } from '../tyre-physics';
import { Ground } from '../tyre-grip';
import { roadImpact } from '../../game/world-hit';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { realRoad } from '../../places/real-road/real-road';
import { Challenge, Course, Point } from '../course';
import { mountainOrigin, surveys, type SerraDirection } from './campos-data';
import { mountainSurvey, rallyTracks, tracks, type DriftTrack } from './mountain-tracks';
import { FafeContact, FAFE_VERGE } from './fafe-contact';
import { rallyRelief } from '../../places/real-road/rally-relief';
import { CONFIG } from '../../../models/constants';
import type { Vehicle } from '../../../models/vehicle';

export const driftRules: Pick<Challenge, 'goal' | 'targets'> = {
  goal: 'Drift 60% · Velocidade em drift 20% · Tempo 20%. Sem drift, zero pontos. O menor tempo desempata.',
  targets: [5000, 10000, 15000],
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
    firstPavedSpan: 0, gutters: !rallyTracks.has(track), points, heights, stations, sections: surveyInfo.sections,
    bendAxis, bendNodes, bendRadius: survey.bendRadius, laneWidth, origin: mountainOrigin,
    heightAt, kilometerMarks: surveyInfo.kilometerMarks, altitude: y => anchor[2] + (y - mountainOrigin.y),
  });
  const spine = road.sections.slice(1, -1).map(({ p }) => p);
  const course: Course = {
    ...driftRules, name: tracks[track].name,
    length: spine.reduce((sum, p, i) => i ? sum + Math.hypot(p.x - spine[i - 1].x, p.z - spine[i - 1].z) : 0, 0), start: points[0], gates: points.slice(1),
    gateWidths: road.layout.slice(1).map(lane => lane.radius + (survey.stage ? road.vergeWidth : 0)),
  };
  const rails = TownBarriers.fromRoad(road);
  const collide = roadImpact(rails, survey.stage ? CONFIG.WALL_SURFACES.bank : undefined);
  const stage = survey.stage;
  /** The rail gives way to a hard hit, harder still for a tail slap, and only where the valley is behind it. */
  const breaksRail = stage ? undefined : (car: Vehicle, impact: number): boolean => {
    if (impact < CONFIG.RAIL_BREAK) return false;
    const { x, y } = car.wallNormal;
    const tail = Math.sin(car.angle) * x + Math.cos(car.angle) * y > 0;
    if (tail && impact < CONFIG.RAIL_BREAK_TAIL) return false;
    if (road.sample(car.pos.x, car.pos.y).structure !== 'road') return false;
    const fall = (metres: number) => car.roadY - road.terrainHeight(car.pos.x - x * metres, car.pos.y - y * metres);
    return fall(4) > -.5 && Math.max(fall(8), fall(14), fall(20)) > CONFIG.RAIL_DROP;
  };
  const tarmac = stage && ((along: number) => {
    const m = direction === 'down' ? along : surveyInfo.axisMeters - along;
    return (m >= stage.vila[0] && m < stage.vila[1]) || (m >= stage.confurco[0] && m < stage.confurco[1]);
  });
  const pavedAt = tarmac && ((x: number, z: number) => tarmac(road.surfaceSample(x, z).along));
  const relief = stage && rallyRelief(road.sections, stage, road.vergeWidth);
  const createRallyContact = tarmac && ((car: Vehicle, tyres = new TyrePhysics()) => new FafeContact(car, road, { tarmac, relief }, tyres));
  const driftSurface = (x: number, z: number, terrain = defaultTerrain) => {
    const near = road.surfaceSample(x, z);
    const finish = terrain.ground(terrain.roadside(road,near,x,z));
    return terrain.pavement(near.height, finish, x, z, finish === Ground.Asphalt ? undefined : road.gutterProbe);
  };
  const createContact = stage ? undefined : (car: Vehicle, tyres = new TyrePhysics()) =>
    tyres.contact(car, (x,z) => driftSurface(x,z,tyres.terrain));
  return { ...road, course, collide, breaksRail, horizonAt: survey.horizonAt, stage, tarmac, relief, pavedAt, createRallyContact, createContact, driftSurface };
}

export type MountainRoute = ReturnType<typeof camposRoute>;
