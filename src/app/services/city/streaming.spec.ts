import * as THREE from 'three';
import type { GameStateService } from '../game-state.service';
import { CONFIG } from '../../models/constants';
import { ChunkStreaming } from './streaming';
import type { Chunk, ChunkMesh, PreparoDeChunk } from './chunk-mesh';

function makeChunk(prep: PreparoDeChunk): Chunk {
  return {
    cx: prep.cx, cy: prep.cy, group: new THREE.Group(),
    stationCanopies: [],
    nightMeshes: [new THREE.Mesh()],
    ownedGeos: [], ownedBatches: [], services: [], landmarks: [],
    detailBatches: [], detailVisible: true,
  };
}

function makeStreaming(): ChunkStreaming {
  const mesh = { montarPassos: function* (prep: PreparoDeChunk) { return makeChunk(prep); }, setDetail: () => {} } as unknown as ChunkMesh;
  const prepararChunk = function* (cx: number, cy: number, key: string): Generator<void, PreparoDeChunk, void> { return { cx, cy, key } as PreparoDeChunk; };
  const streaming = new ChunkStreaming(null as unknown as GameStateService, mesh, [], [], prepararChunk);
  streaming.setScene(new THREE.Scene());
  return streaming;
}

function runUntilMounted(streaming: ChunkStreaming, x: number, z: number, key: string): Chunk {
  for (let i = 0; i < 200 && !streaming.chunks.has(key); i++) streaming.update(x, z);
  return streaming.chunks.get(key)!;
}

describe('ChunkStreaming night state', () => {
  it('shows night meshes on a chunk mounted at night', () => {
    const streaming = makeStreaming();
    streaming.setNight(true);
    const chunk = runUntilMounted(streaming, 0, 0, '0,0');
    expect(chunk.nightMeshes[0].visible).toBe(true);
  });

  it('hides night meshes on a chunk pooled at night and restored by day', () => {
    const streaming = makeStreaming();
    streaming.setNight(true);
    const chunk = runUntilMounted(streaming, 0, 0, '0,0');
    streaming.update(CONFIG.CHUNK * 10, 0);
    expect(streaming.chunks.has('0,0')).toBe(false);

    streaming.setNight(false);
    const restored = runUntilMounted(streaming, 0, 0, '0,0');
    expect(restored).toBe(chunk);
    expect(restored.nightMeshes[0].visible).toBe(false);
  });
});

describe('ChunkStreaming sliced construction', () => {
  const spin = (ms: number): void => { const end = performance.now() + ms; while (performance.now() < end) { /* busy */ } };

  function slowStreaming(steps: number, prepared: string[]): ChunkStreaming {
    const mesh = { montarPassos: function* (prep: PreparoDeChunk) { spin(6); yield; return makeChunk(prep); }, setDetail: () => {} } as unknown as ChunkMesh;
    const prepararChunk = function* (cx: number, cy: number, key: string): Generator<void, PreparoDeChunk, void> {
      for (let i = 0; i < steps; i++) { spin(6); yield; }
      prepared.push(key);
      return { cx, cy, key } as PreparoDeChunk;
    };
    const streaming = new ChunkStreaming(null as unknown as GameStateService, mesh, [], [], prepararChunk);
    streaming.setScene(new THREE.Scene());
    return streaming;
  }

  it('spreads an expensive chunk over several frames and mounts it whole', () => {
    const streaming = slowStreaming(3, []);
    let frames = 0;
    while (!streaming.chunks.has('0,0') && frames < 50) { streaming.update(0, 0); frames++; }
    expect(streaming.chunks.has('0,0')).toBeTrue();
    expect(frames).toBeGreaterThanOrEqual(5);
  });

  it('drops the chunk in flight when the player leaves its area', () => {
    const prepared: string[] = [];
    const streaming = slowStreaming(3, prepared);
    streaming.update(0, 0);
    for (let i = 0; i < 30; i++) streaming.update(CONFIG.CHUNK * 20, 0);
    expect(prepared).not.toContain('0,0');
    expect(streaming.chunks.has('0,0')).toBeFalse();
  });
});

describe('ChunkStreaming organic visibility', () => {
  it('shows direct owners and keeps their full support chain resident', () => {
    const streaming = makeStreaming();
    const cells = new Map([2, 3, 4, 5].map(i => [`${i},0`, { i, j: 0 }]));
    const direct = new Map([['2,0', ['3,0']], ['3,0', ['4,0']], ['4,0', ['5,0']]]);
    streaming.setOrganicPreview({
      cells,
      ownerKeys: () => ['3,0', '4,0', '5,0'],
      directOwnerKeys: key => direct.get(key) ?? [],
      prepare: function* (cx, cy, key) { return { cx, cy, key } as PreparoDeChunk; },
    });
    for (let i = 0; i < 20; i++) streaming.update(0, 0);
    expect(streaming.chunks.get('2,0')?.group.visible).toBeTrue();
    expect(streaming.chunks.get('3,0')?.group.visible).toBeTrue();
    expect(streaming.chunks.get('4,0')?.group.visible).toBeFalse();
    expect(streaming.chunks.get('5,0')?.group.visible).toBeFalse();
  });

  it('keeps a shown cell visible when a new owner is listed and still unbuilt', () => {
    const streaming = makeStreaming();
    const owners = new Map<string, string[]>();
    const cells = new Map([['0,0', { i: 0, j: 0 }], ['1,0', { i: 1, j: 0 }]]);
    streaming.setOrganicPreview({
      cells, ownerKeys: (key: string) => owners.get(key) ?? [],
      prepare: function* (cx: number, cy: number, key: string) { return { cx, cy, key } as PreparoDeChunk; },
    } as never);
    runUntilMounted(streaming, 0, 0, '0,0');
    expect(streaming.chunks.get('0,0')!.group.visible).toBe(true);

    cells.set('9,9', { i: 9, j: 9 });
    owners.set('0,0', ['9,9']);
    streaming.invalidate();
    streaming.update(0, 0);
    expect(streaming.chunks.get('0,0')!.group.visible).toBe(true);
  });
});

describe('ChunkStreaming build order', () => {
  interface QueueAccess { buildQueue: { cx: number; cy: number; key: string }[]; obra: unknown }

  function mountOrder(streaming: ChunkStreaming): string[] {
    const order: string[] = [];
    for (let i = 0; i < 300; i++) {
      streaming.update(0, 0);
      for (const key of streaming.chunks.keys()) if (!order.includes(key)) order.push(key);
    }
    return order;
  }

  it('starts a build on the same frame even when the queue head is stale', () => {
    const streaming = makeStreaming();
    runUntilMounted(streaming, 0, 0, '0,0');
    const access = streaming as unknown as QueueAccess;
    access.buildQueue.unshift({ cx: 99, cy: 99, key: '99,99' });
    streaming.update(0, 0);
    expect(access.obra).not.toBeNull();
  });

  it('keeps the plain Manhattan order', () => {
    const order = mountOrder(makeStreaming());
    expect(order.slice(0, 5)).toEqual(['0,0', '-1,0', '0,-1', '0,1', '1,0']);
  });
});
