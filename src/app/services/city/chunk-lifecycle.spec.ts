import * as THREE from 'three';
import type { GameStateService } from '../game-state.service';
import type { GraphicsService } from '../graphics.service';
import type { ServiceZone, BusStop, Landmark } from '../city.service';
import { CONFIG } from '../../models/constants';
import { Buckets } from './buckets';
import { ChunkMesh, type Chunk, type PreparoDeChunk } from './chunk-mesh';
import { ChunkStreaming } from './streaming';
import { apartmentRailings } from './apartment-railings';

describe('chunk resource lifecycle', () => {
  const scene = new THREE.Scene();
  let source: THREE.BoxGeometry;
  let ground: THREE.PlaneGeometry;
  let material: THREE.MeshBasicMaterial;
  let mesh: ChunkMesh;
  let streaming: ChunkStreaming;
  let services: ServiceZone[];
  let stops: BusStop[];
  let landmarks: Landmark[];
  let mounted: Chunk[];
  let rebuild: number;
  let prepare: (cx: number, cy: number, key: string) => PreparoDeChunk;
  const steps = (cx: number, cy: number, key: string): Generator<void, PreparoDeChunk, void> => (function* () { return prepare(cx, cy, key); })();

  beforeEach(() => {
    source = new THREE.BoxGeometry();
    ground = new THREE.PlaneGeometry(CONFIG.CHUNK, CONFIG.CHUNK);
    material = new THREE.MeshBasicMaterial({ vertexColors: true });
    services = [];
    stops = [];
    landmarks = [];
    mounted = [];
    rebuild = 0;
    const graphics = {
      geo: { box: source, plane: ground, roadPlane: ground },
      mat: { roadPlain: material, solid: material },
      cityBatch: (key: string) => ({ key, shadow: false }),
      pilotAsphalt: () => 'roadPlain',
      batchCull: { attach: () => {} },
    } as unknown as GraphicsService;
    mesh = new ChunkMesh(graphics, services, stops);
    mesh.setScene(scene);
    const mount = mesh.montarPassos.bind(mesh);
    spyOn(mesh, 'montarPassos').and.callFake(function* (prep: PreparoDeChunk) {
      const chunk = yield* mount(prep);
      chunk.landmarks.push({ name: prep.key, x: prep.cx * CONFIG.CHUNK, z: prep.cy * CONFIG.CHUNK, h: 1 });
      landmarks.push(...chunk.landmarks);
      mounted.push(chunk);
      return chunk;
    });
    prepare = (cx, cy, key) => {
      const bk = new Buckets(graphics);
      bk.geo('solid', source, 0, 0, 0, 1, 1, 1);
      return { cx, cy, key, arms: 0, bk, kinds: [], lots: [],
        chunkServices: [{ type: 'repair', x: cx * CONFIG.CHUNK, z: cy * CONFIG.CHUNK, r: 1 }],
        chunkStops: [{ id: key, x: 0, z: 0, r: 1, wx: cx * CONFIG.CHUNK, wz: cy * CONFIG.CHUNK, dir: [1, 0] }] };
    };
    const state = { forceRebuild: () => rebuild, quality: () => 'HIGH' } as unknown as GameStateService;
    streaming = new ChunkStreaming(state, mesh, services, stops, landmarks, steps);
    streaming.setScene(scene);
  });

  afterEach(() => {
    streaming.reset();
    source.dispose();
    ground.dispose();
    material.dispose();
  });

  function mountAt(x: number, key: string): void {
    for (let i = 0; i < 20 && !streaming.chunks.has(key); i++) streaming.update(x, 0);
  }

  function fillOrigin(): void {
    const expected = (CONFIG.VIEW_RADIUS * 2 + 1) ** 2;
    for (let i = 0; i < expected * 4 && streaming.chunks.size < expected; i++) streaming.update(0, 0);
    expect(streaming.chunks.size).toBe(expected);
  }

  function watchDisposal(chunk: Chunk): jasmine.Spy[] {
    const batch = chunk.ownedBatches[0];
    return [spyOn(batch, 'dispose').and.callThrough(), spyOn(batch.geometry, 'dispose').and.callThrough()];
  }

  it('disposes batch buffers once while preserving shared sources and materials', () => {
    const shared = [spyOn(source, 'dispose'), spyOn(ground, 'dispose'), spyOn(material, 'dispose')];
    const chunk = mesh.montarChunk(prepare(0, 0, '0,0'));
    const standalone = new THREE.BufferGeometry();
    chunk.ownedGeos.push(standalone);
    streaming.chunks.set('0,0', chunk);
    const disposal = [...watchDisposal(chunk), spyOn(standalone, 'dispose').and.callThrough()];
    streaming.reset();
    streaming.reset();
    for (const spy of disposal) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of shared) expect(spy).not.toHaveBeenCalled();
    expect(scene.children).toEqual([]);
    expect(services).toEqual([]);
  });

  it('takes ownership of placed matrices and keeps their render parameters', () => {
    const { bk } = prepare(0, 0, '0,0');
    const matrix = new THREE.Matrix4().makeTranslation(1, 2, 3);
    const uvScale: [number, number] = [2, 3];
    bk.in(1, () => bk.add('solid', source, matrix, undefined, undefined, uvScale, undefined, 0x334455));
    bk.addOwnedPart({ key: 'solid', geo: source, matrix, uvScale, color: 0x334455, layer: 1 });
    const [, copied, owned] = bk.b.get('solid')!;
    expect(owned).toEqual(copied);
    expect(copied.matrix).not.toBe(matrix);
    expect(owned.matrix).toBe(matrix);
  });

  it('preserves cached railings through chunk disposal and rebuilding', () => {
    const geometry = apartmentRailings(5, 4, true);
    const dispose = spyOn(geometry, 'dispose');
    const mount = (): Chunk => {
      const prep = prepare(0, 0, '0,0');
      prep.bk.geo('solid', geometry, 0, 7, 0, 18, 1, 1);
      const chunk = mesh.montarChunk(prep);
      streaming.chunks.set('0,0', chunk);
      return chunk;
    };
    const first = mount().ownedBatches[0].geometry.getAttribute('position').array.slice();
    streaming.reset();
    expect(apartmentRailings(5, 4, true)).toBe(geometry);
    expect(mount().ownedBatches[0].geometry.getAttribute('position').array).toEqual(first);
    streaming.reset();
    expect(dispose).not.toHaveBeenCalled();
  });

  it('drains evicted, pooled and active resources on reset', () => {
    fillOrigin();
    const original = [...mounted];
    const disposal = original.map(watchDisposal);
    streaming.update(CONFIG.CHUNK * 20, 0);
    const evicted = original.length - CONFIG.CHUNK_POOL;
    expect(evicted).toBeGreaterThan(1);
    expect(disposal.filter(spies => spies[0].calls.any()).length).toBe(1);
    streaming.update(CONFIG.CHUNK * 20, 0);
    expect(streaming.chunks.size).toBeGreaterThan(0);
    const active = mounted.slice(original.length).map(watchDisposal);
    streaming.reset();
    streaming.reset();
    for (const spies of [...disposal, ...active]) {
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    }
    expect(scene.children).toEqual([]);
    expect(services).toEqual([]);
    expect(stops).toEqual([]);
    expect(landmarks).toEqual([]);
  });

  it('drains evicted resources during a forced rebuild and can resume streaming', () => {
    fillOrigin();
    const disposal = mounted.map(watchDisposal);
    streaming.update(CONFIG.CHUNK * 20, 0);
    rebuild++;
    streaming.update(0, 0);
    for (const spies of disposal) {
      for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
    }
    for (let i = 0; i < 4 && streaming.chunks.size === 0; i++) streaming.update(0, 0);
    expect(streaming.chunks.size).toBeGreaterThan(0);
    expect(services.length).toBe(streaming.chunks.size);
  });

  it('reuses a pooled chunk without releasing its buffers', () => {
    mountAt(0, '0,0');
    const chunk = streaming.chunks.get('0,0')!;
    const disposal = watchDisposal(chunk);
    streaming.update(CONFIG.CHUNK * 20, 0);
    for (let i = 0; i < 4 && !streaming.chunks.has('0,0'); i++) streaming.update(0, 0);
    expect(streaming.chunks.get('0,0')).toBe(chunk);
    for (const spy of disposal) expect(spy).not.toHaveBeenCalled();
  });

  it('drops pending preparation on reset before assembling a new visit', () => {
    streaming.update(0, 0);
    expect(mesh.montarPassos).not.toHaveBeenCalled();
    streaming.reset();
    streaming.update(CONFIG.CHUNK * 20, 0);
    expect(mesh.montarPassos).not.toHaveBeenCalled();
    mountAt(CONFIG.CHUNK * 20, '20,0');
    expect(mounted.length).toBe(1);
    expect(mounted[0].cx).toBe(20);
  });

  it('rebuilds the same geometry attributes without cloning shared sources again', () => {
    const clone = spyOn(source, 'clone').and.callThrough();
    mountAt(0, '0,0');
    const before = streaming.chunks.get('0,0')!.ownedBatches[0].geometry;
    const attributes = Object.fromEntries(Object.entries(before.attributes).map(([key, value]) => [key, Array.from(value.array)]));
    const indices = Array.from(before.index!.array);
    const clones = clone.calls.count();
    streaming.reset();
    mountAt(0, '0,0');
    const after = streaming.chunks.get('0,0')!.ownedBatches[0].geometry;
    for (const [key, values] of Object.entries(attributes)) expect(Array.from(after.attributes[key].array)).toEqual(values);
    expect(Array.from(after.index!.array)).toEqual(indices);
    expect(clone.calls.count()).toBe(clones);
    expect(streaming.chunks.get('0,0')!.group.position.toArray()).toEqual([0, 0, 0]);
  });

  it('releases resources across repeated loading, eviction and reset cycles', () => {
    for (let cycle = 0; cycle < 3; cycle++) {
      fillOrigin();
      const disposal = mounted.map(watchDisposal);
      streaming.update(CONFIG.CHUNK * 20, 0);
      streaming.reset();
      for (const spies of disposal) {
        for (const spy of spies) expect(spy).toHaveBeenCalledTimes(1);
      }
      expect(scene.children).toEqual([]);
      mounted = [];
    }
  });
});
