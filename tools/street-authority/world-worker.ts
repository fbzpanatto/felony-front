import { BUS_STOPS, BUS_DWELL_MS, BUS_RADIUS } from '../../src/app/services/places/campos-town/bus-line';
import { parentPort } from 'node:worker_threads';
import { hasSpecialPaint } from '../../src/app/models/traffic-brands';
import { trafficAppearance } from '../../src/app/services/traffic/street/traffic-identity';
import { DEFAULT_STREET_SEED, loadPlaces, makeWorld, stickerId } from './world';
import { streetServiceAt } from '../../src/app/services/city/street-service-zone';
import { CAMPOS_SERVICES } from '../../src/app/services/places/campos-town/town-services';

if (!parentPort) throw new Error('Street world requires a worker thread');
const port = parentPort;
declare const PLACE_PACKS: Record<string, unknown>;

globalThis.fetch = (async (url: string) => {
  const data = PLACE_PACKS[url];
  return { ok: data !== undefined, status: data === undefined ? 404 : 200, json: async () => data };
}) as unknown as typeof fetch;

const world = makeWorld(DEFAULT_STREET_SEED);
const places = loadPlaces(DEFAULT_STREET_SEED).catch((error: unknown) => console.warn('Street lane loading failed', error));
const methods = {
  busLine: () => ({ stops: BUS_STOPS.map(({ x, y, z, metres, first, size }) => ({ x, y, z, metres, first, size })), dwellMs: BUS_DWELL_MS, radius: BUS_RADIUS }),
  spawn: () => world.spawn,
  homes: world.garageHomes,
  canDeposit: ({ x, y, z }: { x: number; y: number; z: number }) => {
    const zone = streetServiceAt(CAMPOS_SERVICES, x, z, y);
    return zone?.type === 'home' || zone?.type === 'safe';
  },
  canRespawn: ({ x, y, z }: { x: number; y: number; z: number }, chunk: { cx: number; cy: number } | null) => {
    const zone = streetServiceAt(CAMPOS_SERVICES, x, z, y);
    return chunk ? zone?.chunk?.cx === chunk.cx && zone.chunk.cy === chunk.cy : zone?.type === 'home';
  },
  homeForChunk: world.homeForChunk,
  validateTraffic: (...args: Parameters<typeof world.inspectTraffic>) => world.inspectTraffic(...args).accepted,
  inspectTraffic: world.inspectTraffic,
  movementClear: (segments: readonly (readonly [{ x: number; z: number }, { x: number; z: number }])[]) =>
    segments.every(([from, to]) => (1 - world.movementFraction(from, to)) * Math.hypot(to.x - from.x, to.z - from.z) <= 0.008),
  specialLivery: (type: string, source: string) => {
    const appearance = trafficAppearance(DEFAULT_STREET_SEED, source);
    return appearance.type === type && hasSpecialPaint(type) ? appearance.livery : null;
  },
  superbikeLivery: (source: string) => {
    const appearance = trafficAppearance(DEFAULT_STREET_SEED, source);
    return appearance.type === 'superbike' ? appearance.livery : null;
  },
  stickerId,
};
type Request = { [Key in keyof typeof methods]: {
  id: number; method: Key; args: Parameters<(typeof methods)[Key]>;
} }[keyof typeof methods];

function dispatch(request: Request): unknown {
  switch (request.method) {
    case 'busLine': return methods.busLine();
    case 'spawn': return methods.spawn();
    case 'canRespawn': return methods.canRespawn(...request.args);
    case 'canDeposit': return methods.canDeposit(...request.args);
    case 'homes': return methods.homes();
    case 'homeForChunk': return methods.homeForChunk(...request.args);
    case 'inspectTraffic': return methods.inspectTraffic(...request.args);
    case 'validateTraffic': return methods.validateTraffic(...request.args);
    case 'movementClear': return methods.movementClear(...request.args);
    case 'specialLivery': return methods.specialLivery(...request.args);
    case 'superbikeLivery': return methods.superbikeLivery(...request.args);
    case 'stickerId': return methods.stickerId(...request.args);
  }
}

port.on('message', async (request: Request) => {
  try {
    if (request.method === 'validateTraffic' || request.method === 'inspectTraffic') await places;
    port.postMessage({ id: request.id, result: dispatch(request) });
  } catch (error) {
    port.postMessage({ id: request.id, error: error instanceof Error ? error.message : String(error) });
  }
});
