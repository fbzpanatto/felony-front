import { ROAD_MARKINGS } from './road-markings';
import { CONFIG, VEHICLE_SPECS } from './constants';
import {
  ROAD_PROFILE_IDS,
  ROAD_PROFILES,
  lateralRoadOffset,
  roadCrossSection,
  type RoadProfileId,
} from './road-profile';

describe('roadCrossSection', () => {
  it('preserves the road, lanes and paths of the 80 m legacy cells exactly', () => {
    const section = roadCrossSection('legacy-arterial-v1');
    expect(section.carriagewayWidth).toBe(27.6);
    expect(section.corridorWidth).toBe(80);
    expect(section.lanes).toEqual([
      { width: 6.9, direction: 1, index: 0, offset: -3.45 },
      { width: 6.9, direction: 1, index: 1, offset: -10.35 },
      { width: 6.9, direction: -1, index: 0, offset: 3.45 },
      { width: 6.9, direction: -1, index: 1, offset: 10.35 },
    ]);
    expect(section.sidewalk).toEqual({
      width: 40 - 13.8, pathFromCurb: 2.8, offset: 13.8 + 2.8, elevation: 0.2,
    });
    expect(ROAD_PROFILES['legacy-arterial-v1'].speedLimitMps).toBe(CONFIG.SPEED_LIMIT);
  });

  it('keeps every pilot lane and sidewalk in its declared corridor, clear of medians and shoulders', () => {
    const expectedWidths: Readonly<Record<RoadProfileId, [number, number]>> = {
      'legacy-arterial-v1': [27.6, 80],
      'local-one-way-v1': [4, 8.4],
      'local-two-way-v1': [7.6, 12],
      'local-one-way-v2': [4.4, 8.8],
      'local-one-way-v3': [5.94, 8.8],
      'local-two-way-v2': [8.2, 12.6],
      'local-two-way-v3': [9, 13.4],
      'boulevard-v1': [22, 28],
      'express-arterial-v1': [32, 32],
    };
    for (const profileId of ROAD_PROFILE_IDS) {
      const profile = ROAD_PROFILES[profileId];
      const section = roadCrossSection(profileId);
      const [carriagewayWidth, corridorWidth] = expectedWidths[profileId];
      expect(section.carriagewayWidth).toBe(carriagewayWidth);
      expect(section.corridorWidth).toBeCloseTo(corridorWidth, 10);
      const lanes = [...section.lanes].sort((a, b) => a.offset - b.offset);
      const medianHalf = (profile.median?.width ?? 0) / 2;
      const travelHalf = section.carriagewayWidth / 2 - profile.shoulderWidth;
      for (const [index, lane] of lanes.entries()) {
        const inner = Math.abs(lane.offset) - lane.width / 2;
        expect(Math.abs(lane.offset) + lane.width / 2).toBeLessThanOrEqual(travelHalf + 1e-9);
        expect(lane.width).toBeGreaterThan(VEHICLE_SPECS.bus.wid);
        if (medianHalf) expect(inner).toBeGreaterThanOrEqual(medianHalf);
        if (!index) continue;
        const neighbor = lanes[index - 1];
        expect(lane.offset - neighbor.offset + 1e-9).toBeGreaterThanOrEqual((lane.width + neighbor.width) / 2);
      }
      const walk = section.sidewalk;
      if (!walk) continue;
      expect(walk.offset).toBeGreaterThan(section.carriagewayWidth / 2);
      expect(walk.offset).toBeLessThan(section.corridorWidth / 2);
      expect(walk.elevation).toBe(0.2);
    }
  });

  it('gives curb access and refuge only to their matching traffic and pedestrian policies', () => {
    const local = ROAD_PROFILES['local-two-way-v1'];
    const boulevard = ROAD_PROFILES['boulevard-v1'];
    const express = ROAD_PROFILES['express-arterial-v1'];
    expect(ROAD_MARKINGS['local-one-way-v1'].directionArrows).toBeTrue();
    expect(ROAD_MARKINGS['local-two-way-v1'].center).toBe('solid');
    expect(local.pedestrianCrossing).toBe('marked-junction');
    expect(boulevard.median).toEqual({ kind: 'planted', width: 4, openings: 'designated-junctions' });
    expect(boulevard.access).toBe('junctions-only');
    expect(boulevard.pedestrianCrossing).toBe('marked-with-refuge');
    expect(boulevard.junctionControl).toBe('signal');
    expect(express.median).toEqual({ kind: 'barrier', width: 5, openings: 'none' });
    expect(express.access).toBe('ramps-only');
    expect(express.pedestrianCrossing).toBe('grade-separated');
    expect(express.junctionControl).toBe('grade-separated');
    expect(express.sidewalk).toBeNull();
  });

  it('keeps every travel lane on the driver\'s right with the fast lane inside', () => {
    const north = { x: 0, z: -1 };
    for (const id of ROAD_PROFILE_IDS) {
      for (const oneWayDirection of [1, -1] as const) {
        const lanes = roadCrossSection(id, oneWayDirection).lanes;
        for (const lane of lanes) {
          const east = lateralRoadOffset(north, lane.offset * lane.direction).x;
          const twoWay = lanes.some(other => other.direction !== lane.direction);
          if (twoWay) expect(east).withContext(`${id} ${lane.direction}:${lane.index}`).toBeGreaterThan(0);
          const outer = lanes.find(other => other.direction === lane.direction && other.index === lane.index + 1);
          if (outer) expect(lateralRoadOffset(north, outer.offset * outer.direction).x).toBeGreaterThan(east);
        }
      }
    }
  });

  it('uses a signed perpendicular in the existing world frame', () => {
    expect(lateralRoadOffset({ x: 1, z: 0 }, 3.45)).toEqual({ x: 0, z: -3.45 });
    expect(lateralRoadOffset({ x: 0, z: 1 }, -3.45).x).toBe(-3.45);
    expect(lateralRoadOffset({ x: 0.6, z: 0.8 }, 10)).toEqual({ x: 8, z: -6 });
  });
});
