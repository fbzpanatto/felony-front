import { CONFIG } from './constants';

export const ROAD_PROFILE_IDS = [
  'legacy-arterial-v1', 'local-one-way-v1', 'local-two-way-v1', 'boulevard-v1', 'express-arterial-v1',
  'local-one-way-v2', 'local-two-way-v2', 'local-two-way-v3', 'local-one-way-v3',
] as const;

export type RoadProfileId = typeof ROAD_PROFILE_IDS[number];
export type LaneDirection = -1 | 1;

interface SidewalkProfile {
  readonly width: number;
  readonly pathFromCurb: number;
  readonly elevation: number;
}

export interface RoadProfile {
  readonly directions: 'one-way' | 'two-way';
  readonly lanesPerDirection: number;
  readonly laneWidth: number;
  readonly shoulderWidth: number;
  readonly median: {
    readonly kind: 'planted' | 'barrier';
    readonly width: number;
    readonly openings: 'designated-junctions' | 'none';
  } | null;
  readonly sidewalk: SidewalkProfile | null;
  readonly markings: {
    readonly center: 'legacy' | 'solid' | 'none';
    readonly laneDividers: 'legacy' | 'dashed' | 'none';
    readonly edge: 'legacy' | 'solid' | 'none';
    readonly directionArrows: boolean;
  };
  readonly access: 'frontage' | 'junctions-only' | 'ramps-only';
  readonly pedestrianCrossing: 'legacy' | 'marked-junction' | 'marked-with-refuge' | 'grade-separated';
  readonly junctionControl: 'legacy' | 'priority' | 'signal' | 'grade-separated';
  readonly speedLimitMps: number;
  readonly laneCenters?: readonly number[];
}

const LOCAL_ONE_WAY: RoadProfile = {
  directions: 'one-way', lanesPerDirection: 1, laneWidth: 4, shoulderWidth: 0, median: null,
  sidewalk: { width: 2.2, pathFromCurb: 1.1, elevation: CONFIG.SIDEWALK_H },
  markings: { center: 'none', laneDividers: 'none', edge: 'none', directionArrows: true },
  access: 'frontage', pedestrianCrossing: 'marked-junction', junctionControl: 'priority', speedLimitMps: 8,
};

const LOCAL_TWO_WAY: RoadProfile = {
  directions: 'two-way', lanesPerDirection: 1, laneWidth: 3.8, shoulderWidth: 0, median: null,
  sidewalk: { width: 2.2, pathFromCurb: 1.1, elevation: CONFIG.SIDEWALK_H },
  markings: { center: 'solid', laneDividers: 'none', edge: 'none', directionArrows: false },
  access: 'frontage', pedestrianCrossing: 'marked-junction', junctionControl: 'priority', speedLimitMps: 11,
};

export const ROAD_PROFILES: Readonly<Record<RoadProfileId, RoadProfile>> = {
  'legacy-arterial-v1': {
    directions: 'two-way', lanesPerDirection: 2, laneWidth: CONFIG.LANE, shoulderWidth: 0, median: null,
    sidewalk: {
      width: CONFIG.CHUNK / 2 - CONFIG.ROAD_W / 2,
      pathFromCurb: CONFIG.SIDEWALK_WIDTH,
      elevation: CONFIG.SIDEWALK_H,
    },
    markings: { center: 'legacy', laneDividers: 'legacy', edge: 'legacy', directionArrows: false },
    access: 'frontage', pedestrianCrossing: 'legacy', junctionControl: 'legacy', speedLimitMps: CONFIG.SPEED_LIMIT,
    laneCenters: [CONFIG.LANE_INNER, CONFIG.LANE_OUTER],
  },
  'local-one-way-v1': LOCAL_ONE_WAY,
  'local-two-way-v1': LOCAL_TWO_WAY,
  'local-one-way-v2': { ...LOCAL_ONE_WAY, laneWidth: 4.4 },
  'local-one-way-v3': {
    ...LOCAL_ONE_WAY, laneWidth: 5.94,
    sidewalk: { width: 1.43, pathFromCurb: 0.715, elevation: CONFIG.SIDEWALK_H },
  },
  'local-two-way-v2': { ...LOCAL_TWO_WAY, laneWidth: 4.1 },
  'local-two-way-v3': { ...LOCAL_TWO_WAY, laneWidth: 4.5 },
  'boulevard-v1': {
    directions: 'two-way', lanesPerDirection: 2, laneWidth: 4.5, shoulderWidth: 0,
    median: { kind: 'planted', width: 4, openings: 'designated-junctions' },
    sidewalk: { width: 3, pathFromCurb: 1.5, elevation: CONFIG.SIDEWALK_H },
    markings: { center: 'none', laneDividers: 'dashed', edge: 'solid', directionArrows: false },
    access: 'junctions-only', pedestrianCrossing: 'marked-with-refuge', junctionControl: 'signal', speedLimitMps: 17,
  },
  'express-arterial-v1': {
    directions: 'two-way', lanesPerDirection: 3, laneWidth: 4, shoulderWidth: 1.5,
    median: { kind: 'barrier', width: 5, openings: 'none' }, sidewalk: null,
    markings: { center: 'none', laneDividers: 'dashed', edge: 'solid', directionArrows: false },
    access: 'ramps-only', pedestrianCrossing: 'grade-separated', junctionControl: 'grade-separated', speedLimitMps: 22,
  },
};

export interface ProfileLane {
  readonly direction: LaneDirection;
  readonly index: number;
  readonly width: number;
  readonly offset: number;
}

export interface RoadCrossSection {
  readonly lanes: readonly ProfileLane[];
  readonly carriagewayWidth: number;
  readonly corridorWidth: number;
  readonly sidewalk: (SidewalkProfile & { readonly offset: number }) | null;
}

export interface RoadTangent {
  readonly x: number;
  readonly z: number;
}

// lateralRoadOffset sign of the driver's own lanes: -1 = keep right (Brazil).
export const DRIVE_SIDE = -1;

export function roadCrossSection(profileId: RoadProfileId, oneWayDirection: LaneDirection = 1): RoadCrossSection {
  const profile = ROAD_PROFILES[profileId];
  const medianWidth = profile.median?.width ?? 0;
  const oneWay = profile.directions === 'one-way';
  const laneGroupWidth = profile.lanesPerDirection * profile.laneWidth;
  const carriagewayWidth = medianWidth + laneGroupWidth * (oneWay ? 1 : 2) + profile.shoulderWidth * 2;
  const directions: readonly LaneDirection[] = oneWay ? [oneWayDirection] : [1, -1];
  const lanes = directions.flatMap(direction => Array.from({ length: profile.lanesPerDirection }, (_, index) => {
    const laneCenter = profile.laneCenters?.[index] ?? profile.laneWidth * (index + 0.5);
    const offset = DRIVE_SIDE * direction * (oneWay ? laneCenter - laneGroupWidth / 2 : medianWidth / 2 + laneCenter);
    return { direction, index, width: profile.laneWidth, offset: offset || 0 };
  }));
  const sidewalk = profile.sidewalk && {
    ...profile.sidewalk,
    offset: carriagewayWidth / 2 + profile.sidewalk.pathFromCurb,
  };
  return { lanes, carriagewayWidth, corridorWidth: carriagewayWidth + (sidewalk?.width ?? 0) * 2, sidewalk };
}

export function roadLaneId(roadId: string, { direction, index }: ProfileLane): string {
  return `${roadId}:${direction}:${index}`;
}

export function lateralRoadOffset(unitTangent: RoadTangent, offset: number): RoadTangent {
  return { x: unitTangent.z * offset, z: -unitTangent.x * offset };
}
