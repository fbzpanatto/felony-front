import type { ApiVehicleSpec } from '../../src/app/services/api/api.types';
import type { LapBody } from '../../src/app/services/api/drift-api.service';
import { circuitRoute } from '../../src/app/services/challenges/circuit/circuit-track';
import { circuitVehicles } from '../../src/app/services/challenges/circuit/circuit-vehicles';
import { circuitTick, gridStart, launch, type LapRecord, type LapTimer } from '../../src/app/services/challenges/circuit/lap-timer';
import type { DriftRun } from '../../src/app/services/challenges/drift-run';
import { interlagos } from './circuit-fixture';
import { replayRun } from './replay-run';
import { encodeGhost, replayPoses } from './trajectory';

/** `grid` is the race the server put this player in. */
export interface LapRequest { user: string; body: LapBody; vehicle: ApiVehicleSpec; grid?: { slot: number; total: number } }
/** `trajectory` is null outside the track limits; `clock` counts from the start of the session. A `lost` session is unknown here; `invalid` inputs end it. */
export type LapReply = { lap: LapRecord & { clock: number; trajectory: Uint8Array | null } } | { error: 'lost' | 'invalid' };
interface Session { id: string; setup: string; run: DriftRun; timer: LapTimer; usedAt: number; reply: LapReply }

const IDLE_MS = 30 * 60_000;
const sessions = new Map<string, Session>();
let route: ReturnType<typeof circuitRoute> | undefined;

const setupOf = ({ carId, levels, throttle, race }: LapBody) => JSON.stringify([carId, Object.entries(levels).sort(), !!throttle.manual, race]);

function openSession({ user, body, vehicle, grid }: LapRequest, now: number): Session | undefined {
  for (const [key, { usedAt }] of sessions) if (now - usedAt > IDLE_MS) sessions.delete(key);
  route ??= circuitRoute(interlagos);
  const run = replayRun(route, circuitVehicles, body, vehicle);
  if (!run) return undefined;
  const timer = grid ? gridStart(route, run, grid.slot, grid.total) : launch(route, run);
  const session = { id: body.session, setup: setupOf(body), run, timer, usedAt: now, reply: { error: 'invalid' } as LapReply };
  sessions.set(user, session);
  return session;
}

/** Drives the kept car through one more lap. The inputs must end on the tick that crosses the line. */
function drive({ run, timer }: Session, inputs: string): LapReply {
  const from = run.ticks, done = timer.laps.length;
  let start = from;
  const poses = replayPoses(run, inputs, input => {
    if (timer.laps.length > done) return false;
    const { approach } = timer;
    circuitTick(route!, run, timer, input);
    if (approach && !timer.approach) start = run.ticks;
    return true;
  });
  if (!poses || timer.laps.length === done || !run.car.alive) return { error: 'invalid' };
  const lap = timer.laps[done];
  return { lap: { ...lap, clock: Math.round(timer.elapsed), trajectory: lap.valid ? encodeGhost(poses, start - from, poses.length - 1) : null } };
}

export function checkLap(request: LapRequest, now = Date.now()): LapReply {
  const { user, body } = request;
  const known = sessions.get(user);
  // A retry of a lap already driven gets the same answer: driving it twice would move the car.
  if (known?.id === body.session && known.timer.laps.length === body.lap) return known.reply;
  const session = body.lap === 1 ? openSession(request, now) : known;
  if (session?.id !== body.session || session.timer.laps.length !== body.lap - 1) return { error: 'lost' };
  // The lap is ranked under the car and parts of its request: they must be the ones on track.
  if (session.setup !== setupOf(body)) return { error: 'invalid' };
  session.usedAt = now;
  session.reply = drive(session, body.inputs);
  if ('error' in session.reply) sessions.delete(user);
  return session.reply;
}
