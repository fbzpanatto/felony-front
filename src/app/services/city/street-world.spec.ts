import * as THREE from 'three';
import { SIDEWALK_H } from '../../models/city-levels';
import { CONFIG } from '../../models/constants';
import { DRIVE_SIDE } from '../../models/road-profile';
import { sampleOrganicDistrictSurface } from '../../models/organic-district-surfaces';
import { Vehicle } from '../../models/vehicle';
import { CityService } from '../city.service';
import type { GameStateService } from '../game-state.service';
import { WorldHit } from '../game/world-hit';
import type { GraphicsService } from '../graphics.service';
import { SIGNAL_ARM } from '../graphics/signal-lamp-geometry';
import { ChunkMesh, type Chunk } from './chunk-mesh';
import { pilotViaduct } from '../../models/viaduct';
import { selectBreakableRun, type Breakable } from './breakables';
import { streetSignalPole } from './street-signals';
import { buildStreetWorld, DEFAULT_STREET_SEED, type StreetWorld } from './street-world';

const MAIN_SEEDS = ['00000000000000000000000000000000', '12345678901234567890123456789012', DEFAULT_STREET_SEED];
const GRID_STEP_M = 3.1;
const VERTEX_STRIDE = 7;
const material = new THREE.MeshBasicMaterial();
const shared = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const falling = { spawn: (..._args: unknown[]): void => undefined };
const graphics = {
  geo: { box: new THREE.BoxGeometry(), plane: shared, roadPlane: shared, sinal: shared, lampPost: shared, lampHead: shared, lampLens: shared },
  mat: { solid: material },
  matSprite: { glow: new THREE.SpriteMaterial() },
  fallingProps: falling,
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

describe('street world seed fallback', () => {
  it('falls back to the default seed when the stored seed fails validation', () => {
    expect(buildStreetWorld(graphics, 'b02f5e7a8430b145a4f5f12c8b673712').seed).toBe(DEFAULT_STREET_SEED);
  });
});

describe('street ground query', () => {
  for (const seed of MAIN_SEEDS) {
    it(`matches sampleOrganicDistrictSurface for ${seed}`, () => {
      const { extent, ground, source } = worldOf(seed);
      const points: { x: number; z: number }[] = [];
      for (let x = extent.minX - 1; x <= extent.maxX + 1; x += GRID_STEP_M) {
        for (let z = extent.minZ - 1; z <= extent.maxZ + 1; z += GRID_STEP_M) points.push({ x, z });
      }
      source.physical.surfaces.forEach((surface, index) => {
        if (index % VERTEX_STRIDE === 0) points.push(...surface.points!);
      });
      for (const { x, z } of points) {
        const expected = sampleOrganicDistrictSurface(source.physical, x, z);
        const inside = ground.sample(x, z);
        expect(inside).toBe(expected !== null);
        if (!expected || !inside) continue;
        if (ground.y !== expected.y || ground.isRoad !== expected.isRoad) {
          fail(`${seed} @ ${x},${z}: got ${ground.y}/${ground.isRoad}, expected ${expected.y}/${expected.isRoad}`);
          return;
        }
      }
    });
  }
});

describe('CityService in the street world', () => {
  let city: CityService;
  let world: StreetWorld;
  let scene: THREE.Scene;

  beforeEach(() => {
    scene = new THREE.Scene();
    city = new CityService(graphics, {} as GameStateService);
    world = buildStreetWorld(graphics, DEFAULT_STREET_SEED, true);
    city.initStreetPreview(scene, world);
  });

  afterEach(() => selectBreakableRun(false));

  it('is on road at the spawn', () => {
    expect(city.isOnRoad(world.spawn.x, world.spawn.z)).toBeTrue();
  });

  it('keeps the viaduct away from the extent', () => {
    const { minX, maxX, minZ, maxZ } = world.extent;
    const scratch = {} as never;
    for (const [x, z] of [[minX, minZ], [maxX, minZ], [minX, maxZ], [maxX, maxZ], [0, 0]]) {
      expect(pilotViaduct().supportAt(x, z, scratch, -1)).toBeNull();
    }
  });

  it('collides with a world signal pole, topples it once above the speed threshold and restores it on reset', () => {
    const { approach, pole } = world.signals.approaches.map(approach => ({ approach, pole: streetSignalPole(world.ground, approach) }))
      .find(entry => entry.pole !== null)!;
    if (!pole) throw new Error('Missing street signal pole');
    const pos = new THREE.Vector2(pole.x, pole.z), normal = new THREE.Vector2();
    const spawn = spyOn(falling, 'spawn');
    const fast = new THREE.Vector2(CONFIG.PROP_BREAK_SPEED + 1, 0);
    city.updateLights(pole.x, pole.z);
    const head = scene.children.find(object => object instanceof THREE.Group
      && object.position.x === pole.x - DRIVE_SIDE * approach.fz * SIGNAL_ARM && object.position.z === pole.z + DRIVE_SIDE * approach.fx * SIGNAL_ARM)!;
    expect(head.visible).toBeTrue();
    expect(city.collideSignals(pos.clone(), 0.2, normal)).not.toBeNull();
    expect(city.smashProps(pos, 0.2, new THREE.Vector2(CONFIG.PROP_BREAK_SPEED / 2, 0))).toBe(0);
    expect(city.smashProps(pos, 0.2, fast)).toBe(1);
    expect(head.visible).toBeFalse();
    expect(spawn).toHaveBeenCalledOnceWith(jasmine.any(Array), pole.x, SIDEWALK_H, pole.z, fast.x, 0, fast.x, []);
    expect(city.collideSignals(pos.clone(), 0.2, normal)).toBeNull();
    expect(city.smashProps(pos, 0.2, fast)).toBe(0);
    city.reset();
    expect(city.collideSignals(pos.clone(), 0.2, normal)).not.toBeNull();
  });

  it('keeps a toppled lamp and its light out of rebuilt street chunks until reset', () => {
    const { source } = world;
    const spawn = spyOn(falling, 'spawn');
    for (const { i, j } of source.cells.values()) {
      const key = `${i},${j}`;
      const prepare = () => {
        const work = source.prepare(i, j, key);
        let step = work.next();
        while (!step.done) step = work.next();
        return step.value;
      };
      const prep = prepare();
      const { bk } = prep;
      if (!bk.breakMeta.size) {
        for (const geometry of prep.organic!.ownedGeos) geometry.dispose();
        continue;
      }
      const [tag] = bk.breakMeta.entries().next().value!;
      expect(bk.b.get('lightPool')?.filter(part => part.tag === tag).length).toBe(2);
      const mesh = new ChunkMesh(graphics, []);
      mesh.setScene(scene);
      const chunk = mesh.montarChunk(prep);
      const lamp = (chunk.group.userData['breakables'] as Map<number, Breakable>).get(tag)!;
      city.chunks.set(key, chunk);
      const pos = new THREE.Vector2(i * CONFIG.CHUNK + lamp.x, j * CONFIG.CHUNK + lamp.z);
      expect(city.collideBuildings(pos.clone(), 0.2, new THREE.Vector2())).not.toBeNull();
      expect(city.smashProps(pos, 0.2, new THREE.Vector2(CONFIG.PROP_BREAK_SPEED + 1, 0))).toBe(1);
      expect(spawn).toHaveBeenCalledTimes(1);
      expect(lamp.parts.length).toBeGreaterThan(0);
      expect(lamp.parts.every(part => !part.mesh.getVisibleAt(part.id))).toBeTrue();
      expect(bk.solids.some(solid => solid.tag === tag)).toBeFalse();
      const hasLamp = () => {
        const rebuild = prepare();
        for (const geometry of rebuild.organic!.ownedGeos) geometry.dispose();
        return [...rebuild.bk.breakMeta.values()].some(prop => prop.x === lamp.x && prop.z === lamp.z);
      };
      expect(hasLamp()).toBeFalse();
      city.reset();
      expect(hasLamp()).toBeTrue();
      return;
    }
    fail('No breakable lamp in the street world fixture');
  });

  it('pushes out of an oriented solid and back inside the world edge', () => {
    const { source, extent } = world;
    for (const cell of source.cells.values()) {
      const key = `${cell.i},${cell.j}`;
      const work = source.prepare(cell.i, cell.j, key);
      let step = work.next();
      while (!step.done) step = work.next();
      const solid = step.value.bk.solids.find(candidate => candidate.yaw !== undefined);
      if (!solid) continue;
      const chunk = { cx: cell.i, cy: cell.j, group: new THREE.Group() } as unknown as Chunk;
      chunk.group.userData['solidos'] = step.value.bk.solids;
      city.chunks.set(key, chunk);
      const inside = new THREE.Vector2(cell.i * CONFIG.CHUNK + solid.x, cell.j * CONFIG.CHUNK + solid.z);
      const start = inside.clone();
      expect(city.collideBuildings(inside, 1, new THREE.Vector2())).not.toBeNull();
      expect(inside.distanceTo(start)).toBeGreaterThan(0.5);
      break;
    }
    expect(city.chunks.size).toBe(1);

    const edge = new THREE.Vector2(extent.maxX - 0.2, 0);
    const normal = new THREE.Vector2();
    expect(city.collideBuildings(edge, 1, normal)).not.toBeNull();
    expect(edge.x).toBeCloseTo(extent.maxX - 1, 10);
    expect(normal.x).toBeCloseTo(-1, 10);
    expect(city.collideBuildings(new THREE.Vector2(0, extent.maxZ + 3), 1, normal)).not.toBeNull();
  });

  it('keeps traffic lane centerlines clear of street solids and the world edge', () => {
    const { source } = world;
    for (const cell of source.cells.values()) {
      const key = `${cell.i},${cell.j}`;
      const work = source.prepare(cell.i, cell.j, key);
      let step = work.next();
      while (!step.done) step = work.next();
      const chunk = { cx: cell.i, cy: cell.j, group: new THREE.Group() } as unknown as Chunk;
      chunk.group.userData['solidos'] = step.value.bk.solids;
      city.chunks.set(key, chunk);
    }
    const probe = new THREE.Vector2(), normal = new THREE.Vector2();
    let samples = 0, hits = 0;
    for (const path of world.lanes.paths) {
      for (let k = 0; k < path.xs.length; k++) {
        samples++;
        if (city.collideBuildings(probe.set(path.xs[k]!, path.zs[k]!), 1.2, normal) !== null) hits++;
      }
    }
    expect(samples).toBeGreaterThan(1000);
    expect(hits / samples).toBeLessThan(0.01);
  });

  it('slides along the Organic City boundary without repeated impacts', () => {
    expect(city.streetWorld).toBe(world);
    const car = new Vehicle('player', 'sedan', 0);
    const hit = new WorldHit(city);
    car.pos.set(world.extent.maxX - 3, world.spawn.z);
    car.angle = Math.PI / 12;
    car.speed = 25;
    car.vel.set(Math.sin(car.angle), Math.cos(car.angle)).multiplyScalar(car.speed);
    let hits = 0, rebound = 0;
    for (let i = 0; i < 60; i++) {
      car.step(CONFIG.FIXED_DT, { throttle: 0, brake: 0, steer: 0, handbrake: false }, true, 0);
      if (hit.resolve(car, CONFIG.FIXED_DT) > 2) hits++;
      rebound = Math.max(rebound, -car.vel.x);
    }
    expect(hits).toBe(1);
    expect(rebound).toBeLessThan(0.01);
    expect(car.vel.y).toBeGreaterThan(20);
  });

  it('crosses a curb from road level to sidewalk level', () => {
    const ground = new WorldHit(city).groundFor({ onViaduct: false } as Vehicle);
    const crossings = world.source.physical.boundaries.filter(boundary => {
      const dx = boundary.end.x - boundary.start.x, dz = boundary.end.z - boundary.start.z, length = Math.hypot(dx, dz);
      if (length < 4) return false;
      const mx = (boundary.start.x + boundary.end.x) / 2, mz = (boundary.start.z + boundary.end.z) / 2;
      const nx = -dz / length * 0.3, nz = dx / length * 0.3;
      return ground(mx - nx, mz - nz) === 0 && ground(mx + nx, mz + nz) === SIDEWALK_H;
    });
    expect(crossings.length).toBeGreaterThan(0);
  });
});
