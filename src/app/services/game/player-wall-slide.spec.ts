import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import type { AudioService } from '../audio.service';
import type { AuthService } from '../auth.service';
import type { CityService } from '../city.service';
import { CityCollision } from '../city/city-collision';
import type { Signals } from '../city/signals';
import type { ChunkStreaming } from '../city/streaming';
import type { GameStateService } from '../game-state.service';
import type { GarageService } from '../garage.service';
import type { GraphicsService } from '../graphics.service';
import type { RunService } from '../run.service';
import { PlayerDriving } from './player-driving';
import { viaductCollide } from './vehicle-support';
import type { WaveHeat } from './wave-heat';

type Solid = { x: number; z: number; hw: number; hd: number; yaw?: number };
type Input = { throttle: number; brake: number; steer: number; handbrake: boolean };

interface Scenario { solids: Solid[]; yaw: number; incidence: number }
interface Outcome { speed: number; heading: number; peakImpact: number }

const START = new THREE.Vector2(3000, 3000);
const SPEED = 25;
const TICKS = 60;
const CLEARANCE = 4;
const WALL_HALF = 5;
const LONG = 200;
const COAST: Input = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const HELD: Input = { throttle: 1, brake: 0, steer: 1, handbrake: false };

function longWall(yaw: number): Solid[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), off = WALL_HALF + CLEARANCE;
  return [{ x: START.x + off * c, z: START.y - off * s, hw: WALL_HALF, hd: LONG, yaw: yaw === 0 ? undefined : yaw }];
}

function boxRow(gap: number): Solid[] {
  const pitch = 2 * WALL_HALF + gap, off = WALL_HALF + CLEARANCE;
  const solids: Solid[] = [];
  for (let k = -3; k <= 20; k++) solids.push({ x: START.x + off, z: START.y + k * pitch, hw: WALL_HALF, hd: WALL_HALF });
  return solids;
}

function drive(solids: Solid[] | null, yaw: number, incidence: number, slide: boolean, bridge: number,
  input: Input = COAST, ticks = TICKS): Outcome {
  const prevSlide = CONFIG.WALL_SLIDE, prevBridge = CONFIG.WALL_BRIDGE_GAP;
  CONFIG.WALL_SLIDE = slide;
  CONFIG.WALL_BRIDGE_GAP = bridge;
  try {
    const player = new Vehicle('player', 'sedan', 0);
    player.pos.copy(START);
    player.angle = yaw + incidence;
    player.speed = SPEED;

    const chunk = { cx: 0, cy: 0, group: new THREE.Group() };
    chunk.group.userData['solidos'] = solids ?? [];
    const streaming = { chunks: new Map([['0,0', chunk]]) } as unknown as ChunkStreaming;
    const real = new CityCollision(streaming, {} as Signals, {} as GraphicsService);
    const city = {
      collideBuildings: (p: THREE.Vector2, r: number, out: THREE.Vector2) => real.collideBuildings(p, r, out),
      collideSignals: () => null,
      smashProps: () => 0,
      isOnRoad: () => true,
    } as unknown as CityService;
    const graphics = { sparks: () => undefined, addShake: () => undefined, addPopupOverlay: () => undefined, debris: () => undefined } as unknown as GraphicsService;
    let peakImpact = 0;
    const audio = { crash: (v: number) => { peakImpact = Math.max(peakImpact, v * 18); } } as unknown as AudioService;
    const host = { player, state: 'PLAYING', onFoot: false, keys: {}, distance: 0 };
    const driving = new PlayerDriving(
      host as never, { combo: 0 } as WaveHeat, {} as GameStateService, graphics, audio, city,
      {} as GarageService, {} as AuthService, {} as RunService,
    );

    expect(viaductCollide(player, new THREE.Vector2())).toBeNull();
    const resolve = (driving as unknown as { resolveWorldHit(dt: number): void }).resolveWorldHit.bind(driving);
    for (let i = 0; i < ticks; i++) {
      player.step(CONFIG.FIXED_DT, input, true, 0);
      resolve(CONFIG.FIXED_DT);
    }
    return { speed: player.speed, heading: Math.abs(Math.sin(player.angle - yaw)), peakImpact };
  } finally {
    CONFIG.WALL_SLIDE = prevSlide;
    CONFIG.WALL_BRIDGE_GAP = prevBridge;
  }
}

function compare(s: Scenario, bridgeGap: number): { control: Outcome; old: Outcome; slide: Outcome } {
  const control = drive(null, s.yaw, s.incidence, false, 0);
  return {
    control,
    old: drive(s.solids, s.yaw, s.incidence, false, 0),
    slide: drive(s.solids, s.yaw, s.incidence, true, bridgeGap),
  };
}

describe('Player wall slide', () => {
  const incidence = 15 * Math.PI / 180;

  function expectSlides(s: Scenario, floor: number): void {
    const { control, old, slide } = compare(s, 2.5);
    const oldRatio = old.speed / control.speed, newRatio = slide.speed / control.speed;
    expect(newRatio).toBeGreaterThan(oldRatio);
    expect(newRatio).toBeGreaterThanOrEqual(floor);
    expect(slide.heading).toBeLessThan(Math.sin(s.incidence));
  }

  it('keeps speed when grazing an axis-aligned wall at 15 degrees', () => {
    expectSlides({ solids: longWall(0), yaw: 0, incidence }, 0.85);
  });

  it('keeps speed along a row of boxes with 0.8 m and 2 m gaps', () => {
    expectSlides({ solids: boxRow(0.8), yaw: 0, incidence }, 0);
    expectSlides({ solids: boxRow(2), yaw: 0, incidence }, 0);
  });

  it('keeps speed along a 30 degree yawed wall', () => {
    const yaw = Math.PI / 6;
    expectSlides({ solids: longWall(yaw), yaw, incidence }, 0.85);
  });

  it('crosses gaps in a row held against it as smoothly as a solid wall', () => {
    const wall = drive(longWall(0), 0, incidence, true, 2.5, HELD, 300);
    const bridged = drive(boxRow(2), 0, incidence, true, 2.5, HELD, 300);
    const open = drive(boxRow(2), 0, incidence, true, 0, HELD, 300);
    expect(Math.abs(bridged.speed - wall.speed)).toBeLessThan(0.01 * wall.speed);
    expect(bridged.speed).toBeGreaterThan(open.speed);
  });

  it('still stops dead and takes damage on a head-on hit', () => {
    for (const slide of [false, true]) {
      const out = drive(longWall(0), 0, Math.PI / 2, slide, 2.5);
      expect(Math.abs(out.speed)).toBeLessThan(1);
      expect(out.peakImpact).toBeGreaterThan(2);
    }
  });

  it('rotates the heading away from the wall on either side', () => {
    for (const side of [1, -1]) {
      const car = new Vehicle('player', 'sedan', 0);
      car.angle = side * incidence;
      car.speed = SPEED;
      car.vel.set(Math.sin(car.angle) * SPEED, Math.cos(car.angle) * SPEED);
      car.resolveWorldCollision(new THREE.Vector2(-side, 0), CONFIG.FIXED_DT, true);
      expect(Math.abs(car.angle)).toBeLessThan(incidence);
      expect(Math.sign(car.angle)).toBe(side);
    }
  });
});
