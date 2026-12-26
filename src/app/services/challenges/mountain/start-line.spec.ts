import { VEHICLE_SPECS } from '../../../models/constants';
import { segment } from '../course';
import { DriftRun } from '../drift-run';
import { mountainRoute } from './campos-route';
import { loadTrack, runSurface, tracks, type DriftTrack } from './mountain-tracks';
import { lineUp, startBox } from './start-line';

describe('Start line of a stage race', () => {
  for (const track of Object.keys(tracks) as DriftTrack[]) for (const direction of ['down', 'up'] as const) {
    if (track === 'fafe' && direction === 'up') continue;
    it(`gives everyone the same distance on ${track} ${direction}`, async () => {
      await loadTrack(track);
      const route = mountainRoute(track, direction), [x, z] = route.course.start, { sin, cos } = segment(route.course, 0);
      expect(startBox(route, 0, 1)).toEqual(jasmine.objectContaining({ x, z }));
      for (const cars of [2, 8]) {
        const boxes = Array.from({ length: cars }, (_, slot) => startBox(route, slot, cars));
        for (const box of boxes) {
          expect((box.x - x) * sin + (box.z - z) * cos).toBeCloseTo(0, 6);
          expect(Math.hypot(box.x - x, box.z - z)).toBeLessThan(route.layout[0].radius - 1.3);
        }
        expect(new Set(boxes.map(box => box.x.toFixed(2) + ',' + box.z.toFixed(2))).size).toBe(cars);
      }
      const run = new DriftRun(route, 'bavarian', VEHICLE_SPECS.bavarian, { linearity: 0, saturation: 100 }, undefined, runSurface(track));
      lineUp(route, run, 7, 8);
      for (let i = 0; i < 60; i++) run.tick('B');
      expect(run.attempt.result).toBeNull();
      expect(run.attempt.progress).toBeGreaterThan(0);
    });
  }
});
