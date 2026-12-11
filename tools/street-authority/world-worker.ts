import { parentPort } from 'node:worker_threads';
import { DEFAULT_STREET_SEED, makeWorld, stickerId } from './world';
import { makeArtwork } from './world-art';

if (!parentPort) throw new Error('Organic City requires a worker thread');
const port = parentPort;
const world = makeWorld(DEFAULT_STREET_SEED);
const art = makeArtwork(DEFAULT_STREET_SEED);
const methods = {
  spawn: () => world.spawn,
  homes: world.garageHomes,
  homeForChunk: world.homeForChunk,
  vehiclesNear: world.vehiclesNear,
  vehicle: world.vehicle,
  movementClear: (segments: readonly (readonly [{ x: number; z: number }, { x: number; z: number }])[]) =>
    segments.every(([from, to]) => (1 - world.movementFraction(from, to)) * Math.hypot(to.x - from.x, to.z - from.z) <= 0.008),
  artwork: art,
  stickerId,
};
type Request = { [Key in keyof typeof methods]: {
  id: number; method: Key; args: Parameters<(typeof methods)[Key]>;
} }[keyof typeof methods];

function dispatch(request: Request): unknown {
  switch (request.method) {
    case 'spawn': return methods.spawn();
    case 'homes': return methods.homes();
    case 'homeForChunk': return methods.homeForChunk(...request.args);
    case 'vehiclesNear': return methods.vehiclesNear(...request.args);
    case 'vehicle': return methods.vehicle(...request.args);
    case 'movementClear': return methods.movementClear(...request.args);
    case 'artwork': return methods.artwork(...request.args);
    case 'stickerId': return methods.stickerId(...request.args);
  }
}

port.on('message', (request: Request) => {
  try {
    port.postMessage({ id: request.id, result: dispatch(request) });
  } catch (error) {
    port.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) });
  }
});
