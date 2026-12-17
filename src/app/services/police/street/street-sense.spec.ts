import { buildStreetWorld, DEFAULT_STREET_SEED } from '../../city/street-world';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { setPlaceRoad } from '../../game/place-support';
import { Vehicle } from '../../../models/vehicle';
import { CityService } from '../../city.service';
import type { GameStateService } from '../../game-state.service';
import type { GraphicsService } from '../../graphics.service';
import { losClear, StreetSense, type SenseCity, type Watcher } from './street-sense';

const OUTSIDE_M = 40;
const LANE_SPAN_M = 16;
const shared = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const graphics = {
  geo: { box: new THREE.BoxGeometry(), plane: shared, roadPlane: shared },
  mat: { solid: new THREE.MeshBasicMaterial() },
  matSprite: { glow: new THREE.SpriteMaterial() },
  cityBatch: (key: string) => ({ key, shadow: false }),
  batchCull: { attach: () => {} },
} as unknown as GraphicsService;

function streetCity(): CityService {
  const city = new CityService(graphics, {} as GameStateService);
  city.initStreetPreview(new THREE.Scene(), buildStreetWorld(graphics, DEFAULT_STREET_SEED, true));
  return city;
}

const SOLID = { minX: 40, maxX: 50, minZ: 10, maxZ: 20 };
const PUSH = 3;

function inSolid(x: number, z: number): boolean {
  return x >= SOLID.minX && x <= SOLID.maxX && z >= SOLID.minZ && z <= SOLID.maxZ;
}

interface Stub extends SenseCity { readonly probes: THREE.Vector2[] }

function stubCity(): Stub {
  const probes: THREE.Vector2[] = [];
  return {
    probes,
    wheelSurface: () => ({ y: 0, grass: false, finish: 'asphalt' }),
    isOnRoad: (_x: number, z: number): boolean => Math.abs(z) < 5,
    collideBuildings: (pos: THREE.Vector2, _r: number, out: THREE.Vector2): THREE.Vector2 | null => {
      probes.push(pos);
      if (!inSolid(pos.x, pos.y)) return null;
      pos.y += PUSH;
      return out.set(0, 1);
    },
  };
}

function car(x: number, z: number, angle = Math.PI / 2): Vehicle {
  const v = new Vehicle('police', 'interceptor', 0, {} as never);
  v.pos.set(x, z);
  v.angle = angle;
  return v;
}

function watcher(c: Vehicle): Watcher { return { car: c, seenAge: Infinity }; }

describe('street sense', () => {
  it('keeps the last visible pose behind a crest and reacquires only in clear sight', () => {
    const sense = new StreetSense(stubCity()), w = watcher(car(0,0)), player = car(60,0);
    player.onPlaceRoad = w.car.onPlaceRoad = true;
    w.car.roadY = 1000;
    player.roadY = 1006;
    player.vel.set(12,0);
    let crest = 3;
    setPlaceRoad({ covers: () => true, support: () => undefined, collide: () => false,
      groundY: x => 1000 + x / 10 + (Math.abs(x - 30) < 2 ? crest : 0) });
    const scan = (dt = 0.1) => sense.perceive(dt,[w],player,5,false,false,true);
    try {
      expect(scan()).toBeFalse();
      expect(sense.trailCold()).toBeTrue();
      expect(sense.hasContact()).toBeFalse();
      expect(new StreetSense(stubCity()).perceive(0.1,[watcher(w.car)],player,5,false,false)).toBeTrue();
      crest = 0;
      expect(scan()).toBeTrue();
      player.pos.x = 80;
      player.roadY = 1008;
      player.vel.set(-15,0);
      crest = 3;
      expect(scan(CONFIG.COP_CONTACT_TIME + 0.1)).toBeFalse();
      expect(sense.hasContact()).toBeFalse();
      expect(sense.anchor.x).toBe(60);
      expect(sense.observedY).toBe(1006);
      expect(sense.observedVelocity.x).toBe(12);
      expect(scan(CONFIG.COP_MEMORY + CONFIG.COP_SEARCH_TIME)).toBeFalse();
      expect(sense.trailCold()).toBeTrue();
      crest = 0;
      expect(scan()).toBeTrue();
      expect(sense.anchor.x).toBe(80);
      expect(sense.observedVelocity.x).toBe(-15);
    } finally {
      setPlaceRoad(null);
    }
  });

  it('keeps the last sighting until a real reacquisition below one star', () => {
    const sense = new StreetSense(stubCity()), w = watcher(car(0, 0)), player = car(20, 0);
    sense.report(10, 0);
    expect(sense.perceive(0.1, [w], player, 0.4, false, true)).toBeFalse();
    expect(sense.anchor.x).toBe(10);
    expect(sense.perceive(0.1, [w], player, 0.4, false, false)).toBeTrue();
    expect(sense.anchor.x).toBe(20);
    expect(sense.perceive(0.1, [w], player, 0, false, false)).toBeFalse();
  });

  it('sees along the road', () => {
    expect(losClear(stubCity(), 0, 0, 100, 0)).toBeTrue();
  });

  it('is blocked by a solid beside the road', () => {
    expect(losClear(stubCity(), 45, 40, 45, -2)).toBeFalse();
  });

  it('is clear off the road when no solid is in the way', () => {
    expect(losClear(stubCity(), 0, 30, 30, 30)).toBeTrue();
  });

  it('tracks the slide through countersteer and drops prediction on spin', () => {
    const player = car(30, 0, 0), watchers = [watcher(car(10, 0))];
    const sense = new StreetSense(stubCity());
    player.onPlaceRoad = player.drifting = true;
    player.speed = 12;
    player.vel.set(12, 0);
    sense.perceive(0.1, watchers, player, 3, false, false);
    player.steer = -0.2;
    player.vel.set(12, -1);
    sense.perceive(0.1, watchers, player, 3, false, false);
    expect(sense.turnRate).toBeGreaterThan(0);
    expect(sense.observedVelocity.equals(player.vel)).toBeTrue();
    player.driftSpinT = 1;
    sense.perceive(0.1, watchers, player, 3, false, false);
    expect(sense.turnRate).toBe(0);
    expect(sense.observedVelocity.lengthSq()).toBe(0);
  });

  it('never hands a car position to the collision probe', () => {
    const city = stubCity();
    const c = car(10, 30);
    const player = car(60, 30);
    const sense = new StreetSense(city);
    const watchers = [watcher(c)];
    sense.perceive(0.1, watchers, player, 3, false, false);
    sense.bustPressure(watchers, player.pos.x, player.pos.y, 80);
    sense.witnessCrime(watchers, player.pos.x, player.pos.y, 80);
    expect(city.probes.length).toBeGreaterThan(0);
    for (const probe of city.probes) {
      expect(probe).not.toBe(c.pos);
      expect(probe).not.toBe(player.pos);
    }
    expect(c.pos.toArray()).toEqual([10, 30]);
    expect(player.pos.toArray()).toEqual([60, 30]);
  });

  it('sees inside the view cone, not behind beyond the mirror', () => {
    const player = car(100, 0);
    const front = watcher(car(0, 0));
    const behind = watcher(car(0, 0, -Math.PI / 2));
    new StreetSense(stubCity()).perceive(0.1, [front, behind], player, 3, false, false);
    expect(front.seenAge).toBe(0);
    expect(behind.seenAge).toBe(Infinity);
  });

  it('acquires lateral traffic and loses a distant rear contact even while tracking', () => {
    const sense = new StreetSense(stubCity()), w = watcher(car(0, 0, 0));
    const player = car(60, 0);
    player.vel.set(12, 0);
    expect(sense.perceive(0.1, [w], player, 3, false, false)).toBeTrue();
    player.pos.set(0, -70);
    player.vel.set(-9, 0);
    expect(sense.perceive(0.1, [w], player, 3, false, false)).toBeFalse();
    expect(sense.observedVelocity.toArray()).toEqual([12, 0]);
    player.pos.y = -20;
    expect(sense.perceive(0.1, [w], player, 3, false, false)).toBeTrue();
  });

  it('checks walls even at point-blank range', () => {
    const sense = new StreetSense(stubCity());
    expect(sense.perceive(0.1, [watcher(car(45, 8, 0))], car(45, 17), 3, false, false)).toBeFalse();
  });

  it('reports an anchor on sight, then goes cold after the memory and search time', () => {
    const sense = new StreetSense(stubCity());
    const w = watcher(car(0, 0));
    const player = car(50, 0);
    sense.perceive(0.1, [w], player, 2, false, false);
    expect(sense.anchorAge).toBe(0);
    expect(sense.hasContact()).toBeTrue();
    expect(sense.trailCold()).toBeFalse();
    player.pos.set(500, 0);
    const cold = CONFIG.COP_MEMORY + CONFIG.COP_SEARCH_TIME;
    for (let t = 0; t < cold + 1; t += 0.5) sense.perceive(0.5, [w], player, 2, false, false);
    expect(sense.trailCold()).toBeTrue();
    expect(sense.trailProgress()).toBe(1);
    sense.report(1, 2);
    expect(sense.trailCold()).toBeFalse();
    expect(sense.trailProgress()).toBe(0);
  });

  it('sees along a street lane and is blocked outside the world extent', () => {
    const city = streetCity();
    const { lanes, extent, spawn } = city.streetWorld!;
    const lane = lanes.paths.find(p => p.kind === 'lane' && p.length > LANE_SPAN_M)!;
    const k = Array.from(lane.cum).findIndex(c => c >= LANE_SPAN_M);
    expect(losClear(city, lane.xs[0]!, lane.zs[0]!, lane.xs[k]!, lane.zs[k]!)).toBeTrue();
    expect(losClear(city, spawn.x, spawn.z, spawn.x, extent.maxZ + OUTSIDE_M)).toBeFalse();
  });
});
