import { buildStreetStreamTile, type StreetTile } from '../../models/organic-street-region';
import { buildStreetTileCity, loadStreetMemo, newStreetTileCityMemo, warmStreetTileMemo, type StreetTileCity } from '../../models/organic-street-tile-city';
import type { GraphicsService } from '../graphics.service';
import { StreetCityChunkSource } from './organic-street-chunks';
import { measure } from './street-measure';
import type { StreetStreamJob, StreetStreamReply } from './street-stream-jobs';
import { StreetTileStream, type WorkerLike } from './street-tile-stream';

const SEED = 'deadbeefdeadbeefdeadbeefdeadbeef';
const TIMEOUT = 300000;

class InProcessWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<StreetStreamReply>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  private readonly memo = newStreetTileCityMemo();

  postMessage(job: StreetStreamJob): void {
    setTimeout(() => this.onmessage?.({ data: this.run(job) } as MessageEvent<StreetStreamReply>), 0);
  }

  terminate(): void {}

  private run(job: StreetStreamJob): StreetStreamReply {
    if (job.kind === 'net') return { kind: 'net', id: job.id, net: buildStreetStreamTile(job.seed, job.i, job.j) };
    const nets = new Map(job.nets.map((tile: StreetTile) => [`${tile.i},${tile.j}`, tile] as const));
    const netAt = (i: number, j: number): StreetTile => nets.get(`${i},${j}`)!;
    if (job.kind === 'patch') return { kind: 'patch', id: job.id, memo: warmStreetTileMemo(job.seed, job.i, job.j, netAt) };
    loadStreetMemo(this.memo, job.memo);
    return { kind: 'city', id: job.id, city: buildStreetTileCity(job.seed, job.i, job.j, netAt, measure, this.memo), lanes: null };
  }
}

class RefusingWorker extends InProcessWorker {
  override postMessage(job: StreetStreamJob): void {
    if (job.kind !== 'city') return super.postMessage(job);
    setTimeout(() => this.onmessage?.({ data: { kind: 'city', id: job.id, city: { status: 'no-fit', i: job.i, j: job.j, reason: 'refused' } } } as MessageEvent<StreetStreamReply>), 0);
  }
}

class CrashingWorker extends InProcessWorker {
  static crashes = 0;
  override postMessage(job: StreetStreamJob): void {
    if (job.kind !== 'city' || CrashingWorker.crashes >= 1) return super.postMessage(job);
    CrashingWorker.crashes++;
    setTimeout(() => this.onerror?.({ message: 'boom' } as ErrorEvent), 0);
  }
}

const late = globalThis as { __streamForceLate?: string };
const CORNER: readonly [number, number] = [4, 4];
const FAR: readonly [number, number] = [-4, -4];

interface Harness { readonly stream: StreetTileStream; readonly delivered: StreetTileCity[]; readonly evictions: string[] }

function harness(): Harness {
  const delivered: StreetTileCity[] = [];
  const evictions: string[] = [];
  const stream = new StreetTileStream(SEED, { onTile: city => delivered.push(city), onEvict: key => evictions.push(key) }, () => new InProcessWorker(), 1);
  return { stream, delivered, evictions };
}

async function visit(stream: StreetTileStream, at: readonly [number, number], done: () => boolean = () => false, rounds = 6000): Promise<void> {
  for (let tries = 0; tries < rounds && !done(); tries++) {
    stream.update(at[0], at[1], 0, 0, 0);
    await new Promise(resolve => setTimeout(resolve, 5));
  }
}

let corner: Promise<StreetTileCity> | null = null;

function cornerCity(): Promise<StreetTileCity> {
  corner ??= (async () => {
    const { stream, delivered } = harness();
    await visit(stream, CORNER, () => stream.has(4, 4));
    stream.dispose();
    return delivered[0]!;
  })();
  return corner;
}

describe('street tile stream', () => {
  afterEach(() => { delete late.__streamForceLate; });

  it('builds only street-city tiles and counts them', async () => {
    const { stream, delivered } = harness();
    await visit(stream, CORNER, () => stream.has(4, 4));
    const counters = stream.counters();
    stream.dispose();
    expect(delivered.length).toBe(1);
    expect(counters.active).toEqual(['4,4']);
    expect(counters.requested).toBe(1);
    expect(counters.built).toBe(1);
    expect(counters.regenerated).toBe(0);
    expect(counters.streamingFailures).toBe(0);
  }, TIMEOUT);

  it('evicts a tile left far behind and rebuilds the same city when it is wanted again', async () => {
    const { stream, delivered, evictions } = harness();
    await visit(stream, CORNER, () => stream.has(4, 4));
    const first = JSON.stringify(delivered[0]);
    await visit(stream, FAR, () => stream.has(-4, -4));
    expect(evictions).toEqual(['4,4']);
    expect(stream.has(4, 4)).toBeFalse();
    await visit(stream, CORNER, () => stream.has(4, 4));
    const counters = stream.counters();
    stream.dispose();
    expect(counters.evicted).toBe(2);
    expect(counters.regenerated).toBe(1);
    expect(JSON.stringify(delivered[delivered.length - 1])).toBe(first);
  }, TIMEOUT);

  it('keeps the tiles around home resident so a respawn never waits for them', async () => {
    const { stream, evictions } = harness();
    await visit(stream, [1, 1], () => stream.has(1, 1));
    await visit(stream, FAR, () => stream.has(-4, -4));
    const kept = stream.has(1, 1);
    stream.dispose();
    expect(evictions).not.toContain('1,1');
    expect(kept).toBeTrue();
  }, TIMEOUT);

  it('keeps the tiles around the chosen respawn resident and releases them when it moves', async () => {
    const { stream, evictions } = harness();
    stream.respawnPin = { i: 4, j: 4 };
    await visit(stream, CORNER, () => stream.has(4, 4));
    await visit(stream, FAR, () => stream.has(-4, -4));
    const kept = stream.has(4, 4);
    stream.respawnPin = null;
    await visit(stream, [-3, -4], () => !stream.has(4, 4), 50);
    const released = !stream.has(4, 4);
    stream.dispose();
    expect(kept).toBeTrue();
    expect(released).toBeTrue();
    expect(evictions).toEqual(['4,4']);
  }, TIMEOUT);

  it('holds a late tile until the hook is released', async () => {
    const { stream } = harness();
    late.__streamForceLate = '4,4';
    await visit(stream, CORNER, () => stream.counters().held.includes('4,4'));
    expect(stream.has(4, 4)).toBeFalse();
    expect(stream.counters().built).toBe(0);
    await visit(stream, CORNER, () => false, 100);
    expect(stream.has(4, 4)).toBeFalse();
    delete late.__streamForceLate;
    await visit(stream, CORNER, () => stream.has(4, 4));
    stream.dispose();
    expect(stream.has(4, 4)).toBeTrue();
  }, TIMEOUT);

  it('serves open ground for a tile whose city does not fit instead of leaving a hole', async () => {
    const delivered: StreetTileCity[] = [];
    const stream = new StreetTileStream(SEED, { onTile: city => delivered.push(city), onEvict: () => {} }, () => new RefusingWorker(), 1);
    await visit(stream, CORNER, () => stream.has(4, 4));
    const counters = stream.counters();
    stream.dispose();
    expect(stream.has(4, 4)).toBeTrue();
    expect(delivered[0]!.fallback).toBeTrue();
    expect(delivered[0]!.parcels.openSpaces.length).toBe(1);
    expect(counters.fallbacks).toEqual(['4,4']);
    expect(counters.streamingFailures).toBe(0);
  }, TIMEOUT);

  it('retries a city job whose worker crashed', async () => {
    CrashingWorker.crashes = 0;
    const stream = new StreetTileStream(SEED, { onTile: () => {}, onEvict: () => {} }, () => new CrashingWorker(), 1);
    await visit(stream, CORNER, () => stream.has(4, 4));
    const counters = stream.counters();
    stream.dispose();
    expect(stream.has(4, 4)).toBeTrue();
    expect(counters.fallbacks).toEqual([]);
    expect(counters.streamingFailures).toBe(1);
  }, TIMEOUT);

  it('drops a result that arrives after the wanted window moved away', async () => {
    const { stream, delivered } = harness();
    await visit(stream, CORNER, () => stream.counters().requested >= 1);
    await visit(stream, FAR, () => stream.has(-4, -4));
    const counters = stream.counters();
    stream.dispose();
    expect(counters.staleDropped).toBe(1);
    expect(delivered.map(city => `${city.i},${city.j}`)).toEqual(['-4,-4']);
    expect(counters.active).toEqual(['-4,-4']);
  }, TIMEOUT);

  it('lists a render cell only when every tile near it is active and drops it with its tile', async () => {
    const city = await cornerCity();
    const source = new StreetCityChunkSource({} as GraphicsService, null, [], null, [], SEED);
    let changes = 0;
    source.onChange = () => { changes++; };
    const steps = source.addTile(city);
    let spans = 0;
    for (let next = steps.next(); !next.done; next = steps.next()) spans++;
    expect(spans).toBeGreaterThan(1);
    expect(source.cells.size).toBeGreaterThan(0);
    for (const cell of source.cells.values()) expect(source.inspect(cell.i, cell.j)).withContext(`${cell.i},${cell.j}`).toBeDefined();
    expect(changes).toBe(1);
    source.removeTile('4,4');
    expect(source.cells.size).toBe(0);
    expect(source.inspect(0, 0)).toBeUndefined();
    expect(changes).toBe(2);
  }, TIMEOUT);
});
