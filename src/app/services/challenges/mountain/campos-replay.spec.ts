import recordings from '../../../../../tools/drift/sp123-recordings.json';
import { VEHICLE_SPECS } from '../../../models/constants';
import { factorySpec } from '../../api/vehicle-spec';
import { challengeVehicleSpec } from '../challenge-vehicle';
import { driftBuild } from '../drift-build';
import { DriftRun } from '../drift-run';
import { loadCampos } from './campos-data';
import { camposRoute } from './campos-route';

describe('SP-123 recorded runs', () => {
  beforeAll(() => loadCampos());

  for (const { body, expected } of recordings) {
    it('finishes ' + body.direction + ' with ' + expected.score + ' points', () => {
      const { direction, carId, levels, throttle, inputs } = body;
      if ((carId !== 'interceptor-c5' && carId !== 'bavarian') || (direction !== 'up' && direction !== 'down')) throw Error('Invalid recording');
      const spec = challengeVehicleSpec(factorySpec(carId, VEHICLE_SPECS[carId]), driftBuild(carId, levels));
      const run = new DriftRun(camposRoute(direction), carId, spec, throttle);
      for (const input of inputs) {
        if (run.attempt.result) throw Error('Extra input after finish');
        run.tick(input);
      }
      expect(run.attempt.result?.reason).toBe('');
      expect(run.attempt.result?.stars).toBe(expected.score ? 3 : 0);
      expect({ score: run.attempt.points, timeMs: run.timeMs }).toEqual(expected);
    });
  }
});
