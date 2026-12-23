import './mountain-fixtures';
import { encodeGhost, replayPoses, trajectory } from './trajectory';
import { parentPort, workerData } from 'node:worker_threads';
import '../../src/app/services/challenges/mountain/campos-fixture';
import { mountainRoute } from '../../src/app/services/challenges/mountain/campos-route';
import { rallyTracks, runSurface, tracks } from '../../src/app/services/challenges/mountain/mountain-tracks';
import { RANK_LIMIT_MS } from '../../src/app/services/challenges/course';
import { DriftRun } from '../../src/app/services/challenges/drift-run';
import { driftBuild, driftCars, rallyCars } from '../../src/app/services/challenges/drift-build';
import { challengeVehicleSpec } from '../../src/app/services/challenges/challenge-vehicle';
import { factorySpec, vehicleSpec } from '../../src/app/services/api/vehicle-spec';
import type { ApiVehicleSpec } from '../../src/app/services/api/api.types';
import type { DriftBody, DriftResult } from '../../src/app/services/api/drift-api.service';
import type { VehicleSpec, VehicleType } from '../../src/app/models/types';
import { CONFIG } from '../../src/app/models/constants';
import { circuitRoute } from '../../src/app/services/challenges/circuit/circuit-track';
import { circuitVehicles } from '../../src/app/services/challenges/circuit/circuit-vehicles';
import { LapTimer, circuitTick } from '../../src/app/services/challenges/circuit/lap-timer';
import { interlagos } from './circuit-fixture';

const pedals = (body: DriftBody) => ({ linearity: 0, saturation: 100, manual: body.throttle.manual });

function replay({ body, vehicle }: { body: DriftBody; vehicle: ApiVehicleSpec }): (DriftResult & { trajectory: Uint8Array }) | null {
  const circuit = body.track === 'interlagos';
  const rally = body.track === 'fafe';
  if ((circuit || rally) && body.direction !== 'down') return null;
  const type = (circuit ? circuitVehicles : rally ? rallyCars : driftCars).find(c => c.id === body.carId)?.id;
  if (!type || vehicle.type !== type || (!circuit && !Object.hasOwn(tracks, body.track))) return null;
  const base = factorySpec(type, vehicleSpec(vehicle));
  Object.assign(CONFIG.VEHICLES, { [type]: base });
  const spec = challengeVehicleSpec(base, driftBuild(type, body.levels));
  if (circuit) return circuitReplay(body, type, spec);
  const run = new DriftRun(mountainRoute(body.track, body.direction), type, spec, pedals(body), undefined, runSurface(body.track));
  const track = trajectory(run, body.inputs);
  if (!track) return null;
  if (!run.attempt.result || run.attempt.result.reason || run.timeMs >= RANK_LIMIT_MS) return null;
  // Rally boards rank by time alone: score 0 lets the drift ORDER BY score DESC, time_ms do it.
  return { trajectory: track, score: rallyTracks.has(body.track) ? 0 : run.attempt.points, timeMs: run.timeMs };
}

// Circuit boards rank the best valid lap of a finished race by time alone (score 0); the ghost is that lap.
function circuitReplay(body: DriftBody, type: VehicleType, spec: VehicleSpec): (DriftResult & { trajectory: Uint8Array }) | null {
  const route = circuitRoute(interlagos);
  const run = new DriftRun(route, type, spec, pedals(body));
  const timer = new LapTimer(interlagos.track.length, interlagos.track.start);
  const ends = [0];
  const poses = replayPoses(run, body.inputs, input => {
    if (timer.done) return false;
    circuitTick(route, run, timer, input);
    if (timer.laps.length === ends.length) ends.push(run.ticks);
    return true;
  });
  if (!poses || !timer.done || timer.best === null || run.timeMs >= RANK_LIMIT_MS) return null;
  const lap = timer.laps.findIndex(({ ms, valid }) => valid && ms === timer.best);
  return { trajectory: encodeGhost(poses, ends[lap], ends[lap + 1]), score: 0, timeMs: timer.best };
}

parentPort!.postMessage(replay(workerData));
