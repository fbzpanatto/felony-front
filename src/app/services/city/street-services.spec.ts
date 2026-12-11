import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { StreetNetwork } from '../../models/organic-street-network';
import type { GraphicsService } from '../graphics.service';
import { GameStateService } from '../game-state.service';
import { StreetGps, streetServiceGpsTarget } from '../game/street-gps';
import { nearestOnPaths, type PathHit } from '../traffic/street/lane-graph';
import type { PreparoDeChunk } from './chunk-mesh';
import { SERVICE_ZONE_R } from './service-markers';
import { STREET_SERVICE_SPACING_M, streetServices } from './street-services';
import { buildStreetWorld, DEFAULT_STREET_SEED, type StreetWorld } from './street-world';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', DEFAULT_STREET_SEED];
const MIN_SPACING_M = 100;
const material = new THREE.MeshBasicMaterial();
const shared = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const graphics = {
  geo: { box: new THREE.BoxGeometry(), plane: shared, roadPlane: shared, cyl: new THREE.CylinderGeometry() },
  mat: { solid: material },
  cityBatch: (key: string) => ({ key, shadow: false }),
  batchCull: { attach: () => {} },
} as unknown as GraphicsService;

const worlds = new Map<string, StreetWorld>();
function worldOf(seed: string): StreetWorld {
  const cached = worlds.get(seed);
  if (cached) return cached;
  const world = buildStreetWorld(graphics, seed);
  worlds.set(seed, world);
  return world;
}

function drain(work: Generator<void, PreparoDeChunk, void>): PreparoDeChunk {
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

describe('street services', () => {
  for (const seed of MAIN_SEEDS) {
    it(`places one home, workshop and vault on drivable lanes for ${seed}`, () => {
      const { services, lanes } = worldOf(seed);
      expect(services.map(s => s.type)).toEqual(['home', 'repair', 'safe']);
      const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
      for (const s of services) {
        expect(nearestOnPaths(lanes, s.x, s.z, true, 1, Math.sin(s.yaw), Math.cos(s.yaw), hit)).withContext(s.type).toBeTrue();
      }
      const [home, repair, safe] = services;
      expect(Math.hypot(repair!.x - home!.x, repair!.z - home!.z)).toBeGreaterThan(MIN_SPACING_M);
      expect(Math.hypot(safe!.x - home!.x, safe!.z - home!.z)).toBeGreaterThan(MIN_SPACING_M);
      expect(Math.hypot(safe!.x - repair!.x, safe!.z - repair!.z)).toBeGreaterThan(MIN_SPACING_M);
    });

    it(`is deterministic for ${seed}`, () => {
      const world = worldOf(seed);
      expect(buildStreetWorld(graphics, seed).services).toEqual(world.services);
    });

    it(`hands each service zone to its chunk for ${seed}`, () => {
      const { services, source } = worldOf(seed);
      for (const s of services) {
        const i = Math.round(s.x / CONFIG.CHUNK) || 0, j = Math.round(s.z / CONFIG.CHUNK) || 0;
        const prep = drain(source.prepare(i, j, `${i},${j}`));
        expect(prep.chunkServices).toContain(jasmine.objectContaining({ type: s.type, x: s.x, z: s.z, r: SERVICE_ZONE_R }));
      }
    });
  }

  for (const seed of [...MAIN_SEEDS, '070e151c232a31383f464d545b626907', '2e5c8ab8e71543719fcdfc2a5886b22e']) {
    it(`routes from spawn and between services through their directed accesses for ${seed}`, () => {
      const { seed: loadedSeed, services, lanes, spawn } = worldOf(seed);
      expect(loadedSeed).toBe(seed);
      const gps = new StreetGps(lanes);
      const state = new GameStateService();
      expect(services.map(s => streetServiceGpsTarget(s).kind)).toEqual(['casa', 'oficina', 'cofre']);
      for (const spot of services) {
        state.setStreetGpsTarget(streetServiceGpsTarget(spot));
        const target = state.gpsTarget();
        for (const start of [spawn, ...services.filter(s => s !== spot).map(s => ({ ...s, angle: s.yaw }))]) {
          gps.update(0.5, target, start.x, start.z, start.angle);
          const points: [number, number][] = [];
          gps.trace({ moveTo: (x, z) => points.push([x, z]), lineTo: (x, z) => points.push([x, z]) });
          const end = points.pop();
          const before = points.reverse().find(([x, z]) => Math.hypot(x - spot.x, z - spot.z) > 0.001);
          const context = `${spot.type} from (${start.x}, ${start.z})`;
          expect(end && Math.hypot(end[0] - spot.x, end[1] - spot.z)).withContext(context).toBeLessThan(0.001);
          expect(before && (spot.x - before[0]) * Math.sin(spot.yaw) + (spot.z - before[1]) * Math.cos(spot.yaw))
            .withContext(context).toBeGreaterThan(0);
        }
      }
    });
  }

  it('falls back to the spawn when no lane qualifies', () => {
    const world = worldOf(DEFAULT_STREET_SEED);
    const spots = streetServices({ edges: [], nodes: [] } as unknown as StreetNetwork, { paths: [], buckets: new Map(), junctions: [] }, world.spawn);
    expect(spots).toEqual([{ type: 'home', x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.angle }]);
  });
});

describe('street services in a region', () => {
  it('spreads workshops and vaults at least the spacing apart across the 3x3 region', () => {
    const { services, lanes, ground, spawn, extent } = buildStreetWorld(graphics, DEFAULT_STREET_SEED, true);
    expect(extent.maxX - extent.minX).toBeGreaterThan(1000);
    expect(ground.sample(spawn.x, spawn.z) && ground.isRoad).toBeTrue();
    expect(services.filter(s => s.type === 'repair').length).toBeGreaterThanOrEqual(2);
    expect(services.filter(s => s.type === 'safe').length).toBeGreaterThanOrEqual(2);
    const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
    for (let a = 0; a < services.length; a++) {
      const s = services[a]!;
      expect(nearestOnPaths(lanes, s.x, s.z, true, 1, Math.sin(s.yaw), Math.cos(s.yaw), hit)).withContext(s.type).toBeTrue();
      for (let b = a + 1; b < services.length; b++) {
        if (a === 0) continue;
        expect(Math.hypot(s.x - services[b]!.x, s.z - services[b]!.z)).toBeGreaterThanOrEqual(STREET_SERVICE_SPACING_M);
      }
    }
  });
});

