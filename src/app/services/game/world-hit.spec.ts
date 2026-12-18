import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import type { VehicleRole } from '../../models/types';
import { CityCollision } from '../city/city-collision';
import type { Signals } from '../city/signals';
import type { ChunkStreaming } from '../city/streaming';
import type { GraphicsService } from '../graphics.service';
import { FATAL_IMPACT, WorldHit, type WorldHitCity } from './world-hit';
import { setStreetDeck, updateVehicleSupport } from './vehicle-support';

type Solid = { x: number; z: number; hw: number; hd: number };
type Input = { throttle: number; brake: number; steer: number; handbrake: boolean };

const START = new THREE.Vector2(3000, 3000);
const COAST: Input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const ROLES: VehicleRole[] = ['player', 'police'];
const WALL_HALF = 5;
const CLEARANCE = 4;

function worldHit(solids: Solid[], onRoad: (x: number) => boolean = () => true): WorldHit {
  const chunk = { cx: 0, cy: 0, group: new THREE.Group() };
  chunk.group.userData['solidos'] = solids;
  const streaming = { chunks: new Map([['0,0', chunk]]) } as unknown as ChunkStreaming;
  const real = new CityCollision(streaming, {} as Signals, {} as GraphicsService);
  const city: WorldHitCity = {
    collideBuildings: (p, r, out) => real.collideBuildings(p, r, out),
    collideSignals: () => null,
    smashProps: () => 0,
    isOnRoad: (x) => onRoad(x),
    wheelSurface: x => onRoad(x) ? { y: 0, grass: false, finish: 'asphalt' } : { y: CONFIG.SIDEWALK_H, grass: false, finish: 'paving' },
  };
  return new WorldHit(city);
}

function longWall(): Solid[] {
  return [{ x: START.x + WALL_HALF + CLEARANCE, z: START.y, hw: WALL_HALF, hd: 200 }];
}

function launch(role: VehicleRole, angle: number, speed: number): Vehicle {
  const car = new Vehicle(role, 'sedan', 0);
  car.pos.copy(START);
  car.angle = angle;
  car.speed = speed;
  car.vel.set(Math.sin(angle) * speed, Math.cos(angle) * speed);
  return car;
}

describe('WorldHit parity between player and police', () => {
  it('absorbs light and glancing hits without throwing the car off the wall', () => {
    for (const angle of [0.015, 0.25, Math.PI / 2]) {
      const speed = angle === Math.PI / 2 ? 3 : 25;
      const car = launch('player', angle, speed);
      car.pos.x += CLEARANCE - car.radius + 0.01;
      const hit = worldHit(longWall());
      expect(hit.resolve(car, CONFIG.FIXED_DT)).toBeCloseTo(speed * Math.sin(angle), 5);
      expect(car.vel.x).toBeCloseTo(0, 6);
      expect(car.speed).toBeCloseTo(car.vel.y * Math.cos(car.angle), 6);
    }
  });

  it('stays stopped under throttle after a frontal impact and charges damage once', () => {
    const car = launch('player', Math.PI / 2, 20);
    car.pos.x += CLEARANCE - car.radius + 0.01;
    const hit = worldHit(longWall());
    expect(hit.resolve(car, CONFIG.FIXED_DT)).toBeCloseTo(20);
    const hp = car.hp, x = car.pos.x;
    let motion = 0;
    for (let i = 0; i < 120; i++) {
      car.step(CONFIG.FIXED_DT, { ...COAST, throttle: 1 }, true, 0);
      hit.resolve(car, CONFIG.FIXED_DT);
      motion = Math.max(motion, Math.abs(car.pos.x - x), Math.abs(car.speed));
    }
    expect(motion).toBeLessThan(0.01);
    expect(car.hp).toBe(hp);
  });

  it('slides along a long wall with the same speed and heading', () => {
    const out = ROLES.map((role) => {
      const hit = worldHit(longWall());
      const car = launch(role, 15 * Math.PI / 180, 25);
      for (let i = 0; i < 60; i++) {
        car.step(CONFIG.FIXED_DT, COAST, true, 0);
        hit.resolve(car, CONFIG.FIXED_DT);
      }
      return { speed: car.speed, heading: car.angle, hp: car.hp };
    });
    expect(out[1].speed).toBeCloseTo(out[0].speed, 6);
    expect(out[1].heading).toBeCloseTo(out[0].heading, 6);
    expect(out[1].hp).toBeCloseTo(out[0].hp, 6);
    expect(out[0].speed).toBeGreaterThan(15);
  });

  it('loses the same hp head-on and dies above the fatal impact', () => {
    const crash = (role: VehicleRole, speed: number): { hp: number; alive: boolean; impact: number } => {
      const hit = worldHit(longWall());
      const car = launch(role, Math.PI / 2, speed);
      car.pos.x += CLEARANCE - car.radius + 0.3;
      const impact = hit.resolve(car, CONFIG.FIXED_DT);
      return { hp: car.hp, alive: car.alive, impact };
    };
    const [player, police] = ROLES.map((role) => crash(role, 20));
    expect(player.hp).toBeLessThan(new Vehicle('player', 'sedan', 0).maxHp);
    expect(police.hp).toBeCloseTo(player.hp, 6);

    for (const role of ROLES) {
      const fatal = crash(role, FATAL_IMPACT + 20);
      expect(fatal.impact).toBeGreaterThan(FATAL_IMPACT);
      expect(fatal.alive).toBeFalse();
      expect(fatal.hp).toBe(0);
    }
  });

  it('keeps player and police HP on curb entry and exit at 70 km/h', () => {
    for (const role of ROLES) {
      const hit = worldHit([], (x) => x < START.x + 4 || x > START.x + 8);
      const car = launch(role, Math.PI / 2, 70 / 3.6);
      car.groundAt = hit.groundFor(car);
      const levels: number[] = [];
      for (let i = 0; i < 40; i++) {
        car.step(CONFIG.FIXED_DT, COAST, true, 0);
        if (hit.curb(car) > 0) levels.push(car.curbLevel);
      }
      expect(levels).toEqual([CONFIG.SIDEWALK_H, 0]);
      expect(car.hp).toBe(car.maxHp);
    }
  });
});

describe('WorldHit on a street bridge deck', () => {
  afterEach(() => setStreetDeck(null));

  it('lifts the car with the deck grade but keeps roadSegS at -1 so curbs and wall hits still apply', () => {
    setStreetDeck((x, z, out) => {
      out.y = 0.5; out.dy = 0.05; out.tx = 1; out.tz = 0;
      return x > 0 && z > 0;
    });
    for (const role of ROLES) {
      const hit = worldHit(longWall(), (x) => x < START.x + 4 || x > START.x + 8);
      const car = launch(role, Math.PI / 2, 12);
      car.groundAt = hit.groundFor(car);
      updateVehicleSupport(car);
      expect(car.roadY).toBe(0.5);
      expect(car.roadGrade).toBeCloseTo(0.05, 9);
      expect(car.roadSegS).toBe(-1);
      expect(car.onViaduct).toBeFalse();
      for (let i = 0; i < 40; i++) {
        car.step(CONFIG.FIXED_DT, COAST, true, car.roadGrade);
        updateVehicleSupport(car);
        hit.curb(car);
      }
      expect(car.curbLevel).toBe(CONFIG.SIDEWALK_H);
      const crash = launch(role, Math.PI / 2, 20);
      crash.pos.x += CLEARANCE - crash.radius + 0.3;
      expect(hit.resolve(crash, CONFIG.FIXED_DT)).toBeGreaterThan(0);
      crash.angle = -Math.PI / 2;
      updateVehicleSupport(crash);
      expect(crash.roadGrade).toBeCloseTo(-0.05, 9);
    }
  });
});

describe('WorldHit lot outline', () => {
  const OUTLINE_X = START.x + CLEARANCE;

  function outlineHit(solids: Solid[]): WorldHit {
    const chunk = { cx: 0, cy: 0, group: new THREE.Group() };
    chunk.group.userData['solidos'] = solids;
    const collision = new CityCollision({ chunks: new Map([['0,0', chunk]]) } as unknown as ChunkStreaming, {} as Signals, {} as GraphicsService);
    const city: WorldHitCity = {
      collideBuildings: (p, r, out, lots) => {
        if (lots === true && p.x + r > OUTLINE_X) { p.x = OUTLINE_X - r; out.set(-1, 0); return out; }
        return collision.collideBuildings(p, r, out);
      },
      collideSignals: () => null,
      smashProps: () => 0,
      isOnRoad: () => true,
      wheelSurface: () => ({ y: 0, grass: false, finish: 'asphalt' }),
    };
    return new WorldHit(city);
  }

  const drive = (hit: WorldHit, role: VehicleRole): { impact: number; x: number } => {
    const car = launch(role, Math.PI / 2, 20);
    let impact = 0;
    for (let i = 0; i < 30; i++) {
      car.step(CONFIG.FIXED_DT, COAST, true, 0);
      impact = Math.max(impact, hit.resolve(car, CONFIG.FIXED_DT));
    }
    return { impact, x: car.pos.x };
  };

  it('does not stop the player or police at a boundary with no modelled solid', () => {
    for (const role of ROLES) {
      const { impact, x } = drive(outlineHit([]), role);
      expect(impact).withContext(role).toBe(0);
      expect(x).withContext(role).toBeGreaterThan(OUTLINE_X);
    }
  });

  it('still stops the player and police at a real building solid', () => {
    const building: Solid[] = [{ x: OUTLINE_X + 2, z: START.y, hw: 2, hd: 20 }];
    for (const role of ROLES) {
      const { impact, x } = drive(outlineHit(building), role);
      expect(impact).withContext(role).toBeGreaterThan(0);
      expect(x).withContext(role).toBeLessThan(OUTLINE_X + 1);
    }
  });
});
