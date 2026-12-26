import './mountain-fixtures';
import { trajectory } from './trajectory';
import { parentPort, workerData } from 'node:worker_threads';
import '../../src/app/services/challenges/mountain/campos-fixture';
import { mountainRoute } from '../../src/app/services/challenges/mountain/campos-route';
import { rallyTracks, runSurface, tracks } from '../../src/app/services/challenges/mountain/mountain-tracks';
import { RACE_LIMIT_MS, RANK_LIMIT_MS } from '../../src/app/services/challenges/course';
import { lineUp } from '../../src/app/services/challenges/mountain/start-line';
import { driftCars, rallyCars } from '../../src/app/services/challenges/drift-build';
import type { ApiVehicleSpec } from '../../src/app/services/api/api.types';
import type { DriftBody, DriftResult } from '../../src/app/services/api/drift-api.service';
import { checkLap, type LapRequest } from './lap-sessions';
import { replayRun } from './replay-run';

/** `grid` is the place the server gave this run on the start line of an online race. */
interface ReplayRequest { body: DriftBody; vehicle: ApiVehicleSpec; grid?: { slot: number; cars: number } }

function replay({ body, vehicle, grid }: ReplayRequest): (DriftResult & { trajectory: Uint8Array }) | null {
  const rally = body.track === 'fafe';
  if (!Object.hasOwn(tracks, body.track) || (rally && body.direction !== 'down')) return null;
  const route = mountainRoute(body.track, body.direction);
  const run = replayRun(route, rally ? rallyCars : driftCars, body, vehicle, runSurface(body.track));
  if (run && grid) lineUp(route, run, grid.slot, grid.cars);
  const track = run && trajectory(run, body.inputs);
  if (!track) return null;
  if (!run.attempt.result || run.attempt.result.reason || run.timeMs >= (grid ? RACE_LIMIT_MS : RANK_LIMIT_MS)) return null;
  // Rally boards rank by time alone: score 0 lets the drift ORDER BY score DESC, time_ms do it.
  return { trajectory: track, score: rallyTracks.has(body.track) ? 0 : run.attempt.points, timeMs: run.timeMs };
}

// One replay per worker, or a long-lived worker that keeps the circuit sessions.
if (workerData) parentPort!.postMessage(replay(workerData));
else parentPort!.on('message', ({ id, request }: { id: number; request: LapRequest }) => {
  parentPort!.postMessage({ id, reply: checkLap(request) });
});
