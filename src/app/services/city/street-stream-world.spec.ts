import type { GraphicsService } from '../graphics.service';
import type { StreetTileCity } from '../../models/organic-street-tile-city';
import { tileKeyOf } from './organic-street-chunks';
import { StreetStreamWorld } from './street-stream-world';
import type { WorkerLike } from './street-tile-stream';

interface QueueAccess {
  queue: { city: StreetTileCity; lanes: null }[];
  wanted: ReadonlySet<string> | null;
  nearestBuilt(x: number, z: number): { city: StreetTileCity } | undefined;
}

const silentWorker = (): WorkerLike => ({ onmessage: null, onerror: null, postMessage: () => undefined, terminate: () => undefined });

describe('StreetStreamWorld activation queue', () => {
  it('activates the delivered tile nearest the player first, not the oldest', () => {
    const world = new StreetStreamWorld({} as GraphicsService, 'deadbeefdeadbeefdeadbeefdeadbeef', silentWorker);
    const access = world as unknown as QueueAccess;
    const tile = (i: number, j: number) => ({ city: { i, j } as StreetTileCity, lanes: null });
    access.queue.push(tile(4, -1), tile(0, 0), tile(1, -4), tile(2, -3));
    const order = [0, 1, 2, 3].map(() => access.nearestBuilt(980, -1160)!.city).map(({ i, j }) => `${i},${j}`);
    world.dispose();
    expect(order).toEqual(['2,-3', '1,-4', '4,-1', '0,0']);
  });

  it('activates a wanted far tile before a nearer unwanted one', () => {
    const world = new StreetStreamWorld({} as GraphicsService, 'deadbeefdeadbeefdeadbeefdeadbeef', silentWorker);
    const access = world as unknown as QueueAccess;
    const tile = (i: number, j: number) => ({ city: { i, j } as StreetTileCity, lanes: null });
    access.queue.push(tile(0, 0), tile(3, 0), tile(1, 0));
    access.wanted = new Set([tileKeyOf(3, 0)]);
    const order = [0, 1, 2].map(() => access.nearestBuilt(0, 0)!.city).map(({ i, j }) => `${i},${j}`);
    world.dispose();
    expect(order).toEqual(['3,0', '0,0', '1,0']);
  });
});
