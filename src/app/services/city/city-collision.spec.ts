import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { GraphicsService } from '../graphics.service';
import { CityCollision } from './city-collision';
import type { ChunkSolid } from './buckets';
import type { Signals } from './signals';
import type { Chunk, ChunkMesh, PreparoDeChunk } from './chunk-mesh';
import type { GameStateService } from '../game-state.service';
import { ChunkStreaming } from './streaming';

type Solid = { x: number; z: number; hw: number; hd: number; yaw?: number };

function collision(solid: Solid): CityCollision {
  const chunk = { cx: 0, cy: 0, group: new THREE.Group() };
  chunk.group.userData['solidos'] = [solid];
  const streaming = { chunks: new Map([['0,0', chunk]]) } as unknown as ChunkStreaming;
  return new CityCollision(streaming, {} as Signals, {} as GraphicsService);
}

function hit(solid: Solid, x: number, z: number, radius: number): { nx: number; nz: number; pen: number } | null {
  const pos = new THREE.Vector2(x, z);
  const normal = collision(solid).collideBuildings(pos, radius, new THREE.Vector2());
  if (!normal) return null;
  return { nx: normal.x, nz: normal.y, pen: Math.hypot(pos.x - x, pos.y - z) };
}

describe('City building collision with solids', () => {
  it('skips certified buildings for movement only and restores them if their barrier unloads', () => {
    const chunk = { cx: 0, cy: 0, group: new THREE.Group() };
    const lotProtection = { active: true };
    const solids: ChunkSolid[] = [
      { x: 0, z: 0, hw: 2, hd: 2, yaw: 0.3, lotProtection },
      { x: 12, z: 0, hw: 1, hd: 1 },
      { x: 20, z: 0, hw: 0.2, hd: 0.2, tag: 3, lotProtection },
    ];
    chunk.group.userData['solidos'] = solids;
    const streaming = { chunks: new Map([['0,0', chunk]]) } as unknown as ChunkStreaming;
    const city = new CityCollision(streaming, {} as Signals, {} as GraphicsService);
    const pos = new THREE.Vector2(), out = new THREE.Vector2();
    expect(city.collideBuildings(pos.set(0, 0), 0.5, out, true)).toBeNull();
    expect(city.collideBuildings(pos.set(0, 0), 0.5, out)).toBe(out);
    expect(city.collideBuildings(pos.set(12, 0), 0.5, out, true)).toBe(out);
    expect(city.collideBuildings(pos.set(20, 0), 0.5, out, true)).toBe(out);
    lotProtection.active = false;
    expect(city.collideBuildings(pos.set(0, 0), 0.5, out, true)).toBe(out);
  });

  it('keeps the axis-aligned push for yaw-less solids', () => {
    const result = hit({ x: 0, z: 0, hw: 2, hd: 1 }, 2.3, 0, 0.5)!;
    expect(result.nx).toBeCloseTo(1, 10);
    expect(result.nz).toBeCloseTo(0, 10);
    expect(result.pen).toBeCloseTo(0.2, 10);
  });

  it('ignores the corner that lies inside the bounding box of a rotated solid but outside the solid', () => {
    const solid = { x: 0, z: 0, hw: 2, hd: 2, yaw: Math.PI / 4 };
    expect(hit(solid, 2.5, 2.5, 0.8)).toBeNull();
    expect(hit({ ...solid, yaw: 0 }, 2.5, 2.5, 0.8)).not.toBeNull();
  });

  it('pushes along the rotated face normals using the native yaw convention', () => {
    const yaw = 0.3, solid = { x: 5, z: -3, hw: 2, hd: 1, yaw };
    const front = hit(solid, 5 + 1.3 * Math.sin(yaw), -3 + 1.3 * Math.cos(yaw), 0.5)!;
    expect(front.nx).toBeCloseTo(Math.sin(yaw), 10);
    expect(front.nz).toBeCloseTo(Math.cos(yaw), 10);
    expect(front.pen).toBeCloseTo(0.2, 10);
    const side = hit(solid, 5 + 2.3 * Math.cos(yaw), -3 - 2.3 * Math.sin(yaw), 0.5)!;
    expect(side.nx).toBeCloseTo(Math.cos(yaw), 10);
    expect(side.nz).toBeCloseTo(-Math.sin(yaw), 10);
    expect(side.pen).toBeCloseTo(0.2, 10);
  });
});

describe('City building collision gap bridges', () => {
  const baseGap = CONFIG.WALL_BRIDGE_GAP;

  afterEach(() => { CONFIG.WALL_BRIDGE_GAP = baseGap; });

  function row(solids: Solid[]): CityCollision {
    const chunk = { cx: 0, cy: 0, group: new THREE.Group() };
    chunk.group.userData['solidos'] = solids;
    const streaming = { chunks: new Map([['0,0', chunk]]) } as unknown as ChunkStreaming;
    return new CityCollision(streaming, {} as Signals, {} as GraphicsService);
  }

  function probe(city: CityCollision, x: number, z: number, radius: number): THREE.Vector2 | null {
    return city.collideBuildings(new THREE.Vector2(x, z), radius, new THREE.Vector2());
  }

  const pair = (gap: number, yawB?: number, yawA?: number): Solid[] => [
    { x: 0, z: 0, hw: 5, hd: 5, yaw: yawA },
    { x: 10 + gap, z: 0, hw: 5, hd: 5, yaw: yawB },
  ];

  it('closes the notch between same-yaw neighbours within the gap limit', () => {
    const normal = probe(row(pair(1)), 5.5, 5.4, 0.6)!;
    expect(normal.x).toBeCloseTo(0, 10);
    expect(normal.y).toBeCloseTo(1, 10);
  });

  it('bridges rotated neighbours in their shared frame', () => {
    const yaw = 0.3, c = Math.cos(yaw), s = Math.sin(yaw);
    const solids: Solid[] = [
      { x: 0, z: 0, hw: 5, hd: 5, yaw },
      { x: 11 * c, z: -11 * s, hw: 5, hd: 5, yaw },
    ];
    const normal = probe(row(solids), 5.5 * c + 5.4 * s, -5.5 * s + 5.4 * c, 0.6)!;
    expect(normal.x).toBeCloseTo(s, 10);
    expect(normal.y).toBeCloseTo(c, 10);
  });

  it('leaves the notch when the yaw differs, the gap is too wide or bridges are off', () => {
    const mismatched = probe(row(pair(1, 0.5, 0.3)), 5.5, 5.4, 0.6);
    expect(mismatched === null || Math.abs(mismatched.x) > 1e-3).toBeTrue();
    expect(probe(row(pair(3)), 6.5, 5.4, 0.6)).toBeNull();
    CONFIG.WALL_BRIDGE_GAP = 0;
    expect(probe(row(pair(1)), 5.5, 5.4, 0.6)).toBeNull();
  });

  it('lets bodies narrower than the gap through', () => {
    expect(probe(row(pair(1)), 5.5, 5.3, 0.4)).toBeNull();
    expect(probe(row(pair(1)), 5.5, 0, 0.4)).toBeNull();
  });
});

describe('City collision spatial lookup', () => {
  function fixture(): { streaming: ChunkStreaming; city: CityCollision } {
    const streaming = new ChunkStreaming({} as GameStateService, {} as ChunkMesh, [], [], [],
      function* (): Generator<void, PreparoDeChunk, void> { throw new Error('Unexpected chunk preparation'); });
    const city = new CityCollision(streaming, { streetPolesAt: () => undefined } as unknown as Signals, {} as GraphicsService);
    return { streaming, city };
  }

  function chunk(cx: number, cy: number, ...solids: (Solid & { tag?: number })[]): Chunk {
    const group = new THREE.Group();
    group.userData['solidos'] = solids;
    return { cx, cy, group } as Chunk;
  }

  it('uses the full bounds of rotated solids and keeps insertion order on equal penetration', () => {
    const { city, streaming } = fixture();
    streaming.chunks.set('3,-2', chunk(3, -2, { x: -238, z: 160, hw: 1, hd: 1, yaw: 0 }));
    streaming.chunks.set('-3,2', chunk(-3, 2, { x: 238, z: -160, hw: 1, hd: 1 }));
    const out = new THREE.Vector2();
    const pos = new THREE.Vector2(0, 0);
    expect(city.collideBuildings(pos, 1.5, out)).toBe(out);
    expect(out.x).toBeCloseTo(-1, 10);
    expect(pos.x).toBeCloseTo(-0.5, 10);

    streaming.chunks.delete('3,-2');
    pos.set(0, 0);
    expect(city.collideBuildings(pos, 1.5, out)).toBe(out);
    expect(out.x).toBeCloseTo(1, 10);
    expect(pos.x).toBeCloseTo(0.5, 10);

    streaming.chunks.set('-3,2', chunk(-3, 2, { x: 0, z: 0, hw: 1, hd: 1 }));
    expect(city.collideBuildings(new THREE.Vector2(), 1.5, out)).toBeNull();
    streaming.chunks.clear();
    expect(city.collideBuildings(new THREE.Vector2(-240, 160), 1.5, out)).toBeNull();
  });

  it('keeps the exact breakable search boundary and invalidates cached solids when one is removed', () => {
    const { city, streaming } = fixture();
    const distant = chunk(1, 0, { x: -CONFIG.CHUNK, z: 0, hw: 1, hd: 1, tag: 1 });
    distant.group.userData['breakables'] = new Map();
    streaming.chunks.set('1,0', distant);
    const out = new THREE.Vector2();
    const vel = new THREE.Vector2(CONFIG.PROP_BREAK_SPEED + 1, 0);
    expect(city.collideBuildings(new THREE.Vector2(), 0.5, out)).not.toBeNull();
    city.smashProps(new THREE.Vector2(-0.1, 0), 0.5, vel);
    expect(city.collideBuildings(new THREE.Vector2(), 0.5, out)).not.toBeNull();
    city.smashProps(new THREE.Vector2(), 0.5, vel);
    expect(city.collideBuildings(new THREE.Vector2(), 0.5, out)).toBeNull();
  });
});
