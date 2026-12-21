import './haruna-fixture';
import { trajectory } from './trajectory';
import { parentPort, workerData } from 'node:worker_threads';
import '../../src/app/services/challenges/mountain/campos-fixture';
import { mountainRoute } from '../../src/app/services/challenges/mountain/campos-route';
import { RANK_LIMIT_MS } from '../../src/app/services/challenges/course';
import { DriftRun } from '../../src/app/services/challenges/drift-run';
import { driftBuild, driftCars } from '../../src/app/services/challenges/drift-build';
import { challengeVehicleSpec } from '../../src/app/services/challenges/challenge-vehicle';
import { factorySpec, vehicleSpec } from '../../src/app/services/api/vehicle-spec';
import type { ApiVehicleSpec } from '../../src/app/services/api/api.types';
import type { DriftBody, DriftResult } from '../../src/app/services/api/drift-api.service';
import { CONFIG } from '../../src/app/models/constants';

function replay({ body, vehicle }: { body: DriftBody; vehicle: ApiVehicleSpec }): (DriftResult & { trajectory: Uint8Array }) | null {
  const type = driftCars.find(c => c.id === body.carId)?.id;
  if (!type || vehicle.type !== type || body.track !== 'sp123' && body.track !== 'haruna') return null;
  const base = factorySpec(type, vehicleSpec(vehicle));
  Object.assign(CONFIG.VEHICLES, { [type]: base });
  const spec = challengeVehicleSpec(base, driftBuild(type, body.levels));
  const run = new DriftRun(mountainRoute(body.track, body.direction), type, spec, { linearity: 0, saturation: 100 });
  const track = trajectory(run, body.inputs);
  if (!track) return null;
  if (!run.attempt.result || run.attempt.result.reason || run.timeMs >= RANK_LIMIT_MS) return null;
  return { trajectory: track, score: run.attempt.points, timeMs: run.timeMs };
}

parentPort!.postMessage(replay(workerData));
