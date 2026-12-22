import haruna from '../../../../../tools/drift/haruna-recordings.json';
import rastro from '../../../../../tools/drift/rastro-recordings.json';
import campos from '../../../../../tools/drift/sp123-recordings.json';
import { VEHICLE_SPECS } from '../../../models/constants';
import { factorySpec } from '../../api/vehicle-spec';
import { challengeVehicleSpec } from '../challenge-vehicle';
import { driftBuild } from '../drift-build';
import { DriftRun } from '../drift-run';
import { loadTrack } from './mountain-tracks';
import { mountainRoute } from './campos-route';

for (const [track, recordings] of [['sp123', campos], ['haruna', haruna], ['rastro', rastro]] as const) describe(track + ' recorded runs', () => {
  beforeAll(() => loadTrack(track));

  for (const { body, expected } of recordings) {
    it('finishes ' + body.direction + ' with ' + expected.score + ' points', () => {
      const { direction, carId, levels, throttle, inputs } = body;
      if ((carId !== 'interceptor-c5' && carId !== 'bavarian') || (direction !== 'up' && direction !== 'down')) throw Error('Invalid recording');
      const spec = challengeVehicleSpec(factorySpec(carId, VEHICLE_SPECS[carId]), driftBuild(carId, levels));
      const run = new DriftRun(mountainRoute(track, direction), carId, spec, throttle);
      for (const input of inputs) {
        if (run.attempt.result) throw Error('Extra input after finish');
        run.tick(input);
      }
      expect(run.attempt.result?.reason).toBe('');
      expect(body.track).toBe(track);
      if (track !== 'sp123') expect(run.attempt.score.driftMeters).toBeGreaterThan(100);
      else expect(run.attempt.result?.stars).toBe(expected.score ? 3 : 0);
      expect({ score: run.attempt.points, timeMs: run.timeMs }).toEqual(expected);
    });
  }
});
