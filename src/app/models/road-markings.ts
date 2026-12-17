import type { RoadProfileId } from './road-profile';

interface RoadMarkings {
  readonly center: 'legacy' | 'solid' | 'none';
  readonly laneDividers: 'legacy' | 'dashed' | 'none';
  readonly edge: 'legacy' | 'solid' | 'none';
  readonly directionArrows: boolean;
}

const oneWay: RoadMarkings = { center: 'none', laneDividers: 'none', edge: 'none', directionArrows: true };
const twoWay: RoadMarkings = { center: 'solid', laneDividers: 'none', edge: 'none', directionArrows: false };
const divided: RoadMarkings = { center: 'none', laneDividers: 'dashed', edge: 'solid', directionArrows: false };

export const ROAD_MARKINGS: Readonly<Record<RoadProfileId, RoadMarkings>> = {
  'legacy-arterial-v1': { center: 'legacy', laneDividers: 'legacy', edge: 'legacy', directionArrows: false },
  'local-one-way-v1': oneWay,
  'local-one-way-v2': oneWay,
  'local-one-way-v3': oneWay,
  'local-two-way-v1': twoWay,
  'local-two-way-v2': twoWay,
  'local-two-way-v3': twoWay,
  'boulevard-v1': divided,
  'express-arterial-v1': divided,
};
