import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import { Ground, tyreSurface } from '../../challenges/tyre-grip';
import { COP_CLASSES } from '../../../models/police-constants';
import { escalationFor } from '../../../models/escalation';
import { buildStreetGeometry } from '../../../models/organic-street-geometry';
import { generateStreetNetwork } from '../../../models/organic-street-network';
import { ORGANIC_FACTORY_SPECS } from '../../../models/organic-vehicle-balance';
import { checkOBBCollision, mulberry32 } from '../../../models/utils';
import { realTopSpeed, Vehicle } from '../../../models/vehicle';
import { buildStreetLaneGraph, type StreetLaneGraph } from '../../traffic/street/lane-graph';
import type { ChunkStreaming } from '../../city/streaming';
import type { Signals } from '../../city/signals';
import { VehicleFactoryService } from '../../vehicle-factory.service';
import type { GraphicsService } from '../../graphics.service';
import type { WorldHitCity } from '../../game/world-hit';
import { CityCollision } from '../../city/city-collision';
import { StreetSignals } from '../../city/street-signals';
import type { PoliceContext } from '../model';
import type { SightLines } from '../../graphics/sight-lines';
import { setPlaceRoad } from '../../game/place-support';
import { updateVehicleSupport } from '../../game/vehicle-support';
import { loadTown } from '../../places/campos-town/town-loader';
import { pursuitSteps } from '../../places/campos-town/town-pursuit';
import { runToEnd } from '../../places/sp070/sp070-road';
import { policeShove, SHOVE_SPEED } from './street-shove';
import { StreetPolice } from './street-police';
import { blockDistance } from './street-roadblock';
import { StreetPit } from './street-pit';

const SEED = 'deadbeefdeadbeefdeadbeefdeadbeef';
const DT = 1 / 60;
const VIEW_M = 45;
const GHOST_SPEED = 14;
const PLAYER_TOP = 38;
const FAR_M = 600;

let graph: StreetLaneGraph;
let realRandom: () => number;

function graphOf(): StreetLaneGraph {
  if (graph) return graph;
  const generated = generateStreetNetwork(SEED);
  if (generated.status !== 'ok') throw new Error(generated.status);
  const geometry = buildStreetGeometry(generated.network);
  if ('status' in geometry) throw new Error(geometry.reason);
  graph = buildStreetLaneGraph(generated.network, geometry);
  return graph;
}

class Rig {
  readonly cops: Vehicle[] = [];
  readonly pool: Vehicle[] = [];
  readonly player = new Vehicle('player', 'sedan', 0x888888, {} as never);
  readonly police: StreetPolice;
  readonly ctx: PoliceContext;
  roll = 0;
  private path = 0;
  private s = 0;

  constructor(heat: number, hide = true, signals?: StreetSignals, pit?: StreetPit) {
    const g = graphOf();
    const lanes = g.paths.filter(p => p.kind === 'lane' && !p.deadBound && p.length > 40);
    this.path = lanes[Math.floor(lanes.length / 2)]!.id;
    this.s = lanes[Math.floor(lanes.length / 2)]!.length / 2;
    this.place(0);
    this.ctx = {
      player: this.player, heat, time: 0, playerBaseTop: PLAYER_TOP, patrol: true, onFoot: false,
      forEachVehicleInto: () => undefined,
    };
    const stub: WorldHitCity = {
      isOnRoad: () => true, collideBuildings: () => null, collideSignals: () => null, smashProps: () => 0,
      wheelSurface: (x, z) => stub.isOnRoad(x, z) ? { y: 0, grass: false, finish: 'asphalt' } : { y: 0, grass: true, finish: 'grass' },
    };
    this.police = new StreetPolice({
      graph: g, signals, pit, cops: this.cops, pool: this.pool, city: stub,
      graphics: { fxY: 0, engineSmoke: () => undefined, sparks: () => undefined, explosion: () => undefined } as never,
      audio: { explosion: () => undefined },
      vehicleFactory: { createMesh: (t: Vehicle) => { t.mesh = new THREE.Group(); }, lampMatTail: null, lampMatBrake: null } as never,
      hidden: (x, z) => hide && (x - this.player.pos.x) ** 2 + (z - this.player.pos.y) ** 2 > VIEW_M * VIEW_M,
      scene: new THREE.Scene(), esc: () => escalationFor(1), classRoll: () => this.roll,
    });
  }

  run(seconds: number, moving: boolean, each?: () => void): void {
    for (let t = 0; t < seconds; t += DT) {
      this.ctx.time += DT;
      if (moving) this.place(GHOST_SPEED * DT);
      this.police.update(DT, this.ctx);
      each?.();
    }
  }

  private place(ds: number): void {
    const g = graphOf();
    this.s += ds;
    for (let p = g.paths[this.path]!; this.s >= p.length; p = g.paths[this.path]!) {
      this.s -= p.length;
      this.path = p.prefer.length ? p.prefer[Math.floor(Math.random() * p.prefer.length)]! : g.paths.find(q => q.kind === 'lane' && !q.deadBound)!.id;
    }
    const p = g.paths[this.path]!;
    let k = 0;
    while (k < p.xs.length - 2 && p.cum[k + 1]! < this.s) k++;
    const u = (this.s - p.cum[k]!) / (p.cum[k + 1]! - p.cum[k]!);
    this.player.pos.set(p.xs[k]! + (p.xs[k + 1]! - p.xs[k]!) * u, p.zs[k]! + (p.zs[k + 1]! - p.zs[k]!) * u);
    const speed = ds > 0 ? GHOST_SPEED : 0;
    this.player.vel.set(p.fx[k]! * speed, p.fz[k]! * speed);
    this.player.speed = speed;
    this.player.angle = p.angle[k]!;
  }
}

describe('street police', () => {
  it('keeps pursuit on the Campos grade in both directions from spawn', async () => {
    const town = await loadTown();
    const graph = runToEnd(pursuitSteps(town));
    setPlaceRoad(town);
    try {
      for (const dir of [-1, 1]) {
        const path = graph.paths.find(p => p.length > 100 && dir * (p.ys.at(-1)! - p.ys[0]!) > 6)!;
        const k = path.cum.findIndex(d => d >= 20);
        const ahead = path.cum.findIndex(d => d >= path.cum[k]! + 25);
        for (const kmh of [30, 60, 100]) {
          const { police, player, ctx } = new Rig(2);
          police.useGraph(graph);
          player.pos.set(path.xs[ahead]!, path.zs[ahead]!);
          player.angle = path.angle[ahead]!;
          updateVehicleSupport(player);
          police['makeCop'](path.xs[k]!, path.zs[k]!, path, path.cum[k]!, k, 2);
          const unit = police['list'][0]!, cop = unit.car;
          expect(cop.onPlaceRoad).toBeTrue();
          for (const v of [cop, player]) {
            v.speed = kmh / 3.6;
            v.vel.set(Math.sin(v.angle), Math.cos(v.angle)).multiplyScalar(v.speed);
          }
          for (let i = 0; i < 12; i++) {
            player.step(DT, { throttle: 1, brake: 0, steer: 0, handbrake: false }, true, player.roadGrade);
            updateVehicleSupport(player);
            unit.seenAge = 0;
            police['driver'].stepCop(unit, DT, ctx, 2, cop.pos.distanceTo(player.pos));
          }
          expect(cop.pursuing).toBeTrue();
          expect(cop.onPlaceRoad).toBeTrue();
          const y = cop.roadY, grade = cop.roadGrade;
          town.support(cop);
          expect(y).toBeCloseTo(cop.roadY, 7);
          expect(grade).toBeCloseTo(cop.roadGrade, 7);
        }
      }
    } finally {
      setPlaceRoad(null);
    }
  }, 120000);

  it('keeps the last uphill heading across the center line during a Campos search', async () => {
    const rig = new Rig(2), police = rig.police;
    const graph = runToEnd(pursuitSteps(await loadTown()));
    police.useGraph(graph);
    const up = graph.paths.slice().reverse().find(path => path.length > 90 && path.ys.at(-1)! > path.ys[0]! + 6 &&
      graph.paths[path.id - 1]?.xs.at(-1) === path.xs[0] && graph.paths[path.id - 1]?.zs.at(-1) === path.zs[0] &&
      graph.paths[path.id - 1]?.xs[0] === path.xs.at(-1) && graph.paths[path.id - 1]?.zs[0] === path.zs.at(-1))!;
    const down = graph.paths[up.id - 1]!;
    const k = Math.floor(down.fx.length / 2);
    police.sense.report(down.xs[k]!, down.zs[k]!);
    police.sense.observedVelocity.set(-15 * down.fx[k]!, -15 * down.fz[k]!);
    police.sense.observedY = down.ys[k]!;
    police.sense.anchorAge = CONFIG.COP_MEMORY + 1;
    police['navigation'].route(DT, 2);
    police['navigation'].field.pump(Infinity);
    expect(police['navigation'].field.target).toBe(up.id);
    police['makeCop'](down.xs[k]!, down.zs[k]!, down, down.cum[k]!, k, 2);
    const unit = police['list'][0]!;
    police['driver']['pickMode'](unit, DT, 2);
    expect(unit.mode).toBe('search');
    expect(police['navigation']['routed'](unit)).toBeTrue();
    police['navigation'].bind(unit, up.id, police['navigation'].field.targetS, up.cum.findIndex(d => d >= police['navigation'].field.targetS) - 1);
    expect(police['navigation']['routed'](unit)).toBeFalse();
    police.sense.anchorAge = CONFIG.COP_MEMORY + CONFIG.COP_SEARCH_TIME;
    police['navigation'].route(DT, 2);
    expect(police['navigation'].field.valid).toBeFalse();
  }, 60000);

  it('shares one route slice across fixed steps and resumes on the next frame', () => {
    const rig = new Rig(2);
    const police = rig.police;
    police.report(rig.player.pos.x, rig.player.pos.y);
    const field = police['navigation'].field;
    spyOnProperty(field, 'pending', 'get').and.returnValue(true);
    const pump = spyOn(field, 'pump');
    const build = spyOn(field, 'build');
    for (let i = 0; i < CONFIG.MAX_SUBSTEPS; i++) police['navigation'].route(DT, 2, 100);
    expect(pump).toHaveBeenCalledTimes(1);
    expect(build).not.toHaveBeenCalled();
    police['navigation'].route(DT, 2, 116);
    expect(pump).toHaveBeenCalledTimes(2);
  });

  beforeEach(() => {
    realRandom = Math.random;
    Math.random = mulberry32(0x5eed);
  });

  afterEach(() => { Math.random = realRandom; });

  function approach(wall: 'bend' | 'gap' | 'grass' | 'graze' | 'paving') {
    const rig = new Rig(3);
    const car = new Vehicle('police', 'interceptor', 0);
    car.pos.set(1000, 1000);
    car.speed = 26;
    car.angle = 0;
    const sc = { car, want: 30 };
    const police = rig.police;
    const city = police['deps'].city;
    const halfGap = car.spec.wid / 2 + 0.01;
    city.isOnRoad = () => wall !== 'grass' && wall !== 'paving';
    if (wall === 'paving') city.wheelSurface = () => ({ y: CONFIG.SIDEWALK_H, grass: false, finish: 'paving' });
    const group = new THREE.Group();
    if (wall === 'bend') group.userData['solidos'] = [{ x: 1000, z: 1037, hw: 80, hd: 5 }];
    if (wall === 'gap' || wall === 'graze') {
      group.userData['solidos'] = [-1, 1].map(side => ({ x: 1000 + side * (5 + halfGap), z: 1025, hw: 5, hd: 35 }));
    }
    if (wall === 'graze') car.angle = 0.025;
    car.vel.set(Math.sin(car.angle) * car.speed, Math.cos(car.angle) * car.speed);
    const chunks = new Map([['test', { cx: 0, cy: 0, group }]]);
    const collision = new CityCollision({ chunks } as unknown as ChunkStreaming, {} as Signals, {} as GraphicsService);
    city.collideBuildings = collision.collideBuildings.bind(collision);
    car.groundAt = police['driver']['hitWorld'].groundFor(car);
    const step = spyOn(car, 'step').and.callThrough();
    police['navigation'].aim.x = wall === 'bend' ? 1040 : wall === 'graze' ? 1002 : 1000;
    police['navigation'].aim.z = wall === 'bend' ? 1010 : 1080;
    let firstBrake = Infinity, maxImpact = 0;
    for (let tick = 0; tick < 90; tick++) {
      sc.want = 30;
      police['driver']['move'](sc as Parameters<typeof police['driver']['move']>[0], DT);
      if (car.braking && firstBrake === Infinity) firstBrake = car.pos.y - 1000;
      maxImpact = Math.max(maxImpact, police['driver']['hitWorld'].resolve(car, DT));
    }
    return { car, firstBrake, maxImpact, terrain: step.calls.mostRecent().args[4] };
  }

  function escapeRig(count = 1) {
    const rig = new Rig(2, false);
    const { x, y } = rig.player.pos;
    rig.ctx.onFoot = true;
    for (let i = 0; i < count; i++) rig.police['makeCop'](x + 24, y + i * 4, graphOf().paths[0]!, 0, 0, 2);
    rig.run(DT, false);
    const officers = rig.police['foot']['officers'];
    for (const [i, officer] of officers.entries()) {
      officer.person.position.set(x, 0, y + i * 4);
      officer.car.pos.x = x + 100;
    }
    const ride = new Vehicle('traffic', 'van', 0);
    ride.mesh = new THREE.Group();
    ride.body = new THREE.Group();
    ride.mesh.add(ride.body);
    const mat = new THREE.MeshBasicMaterial();
    const factory = new VehicleFactoryService({
      geo: { box: new THREE.BoxGeometry() }, mat: { neonRed: mat, dark: mat },
      matSprite: { glow: new THREE.SpriteMaterial() },
    } as unknown as GraphicsService);
    factory.init();
    rig.police['deps'].vehicleFactory.attachCivilianSiren = factory.attachCivilianSiren.bind(factory);
    ride.pos.set(x - 15, y);
    const traffic = [ride];
    rig.ctx.traffic = { list: () => traffic, extractCar: car => traffic.splice(traffic.indexOf(car), 1) };
    rig.ctx.onFoot = false;
    rig.player.pos.y += 20;
    return { rig, officers, ride, traffic };
  }

  it('transfers only a vacant cruiser without recycling it or deleting the officer', () => {
    const { rig, officers } = escapeRig();
    const car = rig.cops[0]!;
    const p = rig.police;
    expect(p.canTakeCruiser(car)).toBeTrue();
    car.fireTimer = 1;
    expect(p.takeCruiser(car)).toBeFalse();
    car.fireTimer = -1;
    car.hp = 30;
    car.flatTires = 1;
    expect(p.takeCruiser(car)).toBeTrue();
    expect(p.takeCruiser(car)).toBeFalse();
    expect(car.role).toBe('player');
    expect(car.temporaryPolice).toBeTrue();
    expect(car.hp).toBe(30);
    expect(car.flatTires).toBe(1);
    expect(rig.cops).not.toContain(car);
    expect(rig.pool).not.toContain(car);
    rig.run(DT, false);
    expect(officers.length).toBe(1);
    expect(p['foot'].parked.has(car)).toBeFalse();
    expect(rig.cops.every(c => !p.canTakeCruiser(c))).toBeTrue();
  });

  it('runs at 17 km/h and takes the nearby van with its own performance', () => {
    const { rig, officers, ride, traffic } = escapeRig();
    const cruiser = rig.cops[0]!;
    const spec = ride.spec;
    const start = officers[0]!.person.position.x;
    rig.run(0.99, false);
    expect(start - officers[0]!.person.position.x).toBeCloseTo(17 / 3.6, 4);
    expect(rig.cops[0]).toBe(cruiser);
    rig.run(3, false);
    expect(officers.length).toBe(0);
    expect(rig.cops[0]).toBe(ride);
    expect(ride.role).toBe('police');
    expect(ride.spec).toBe(spec);
    expect(ride.sirenGlow?.material.opacity).toBeGreaterThan(0);
    expect(ride.speed).toBeGreaterThan(0);
    expect(traffic).toEqual([cruiser]);
    expect(cruiser.parked).toBeTrue();
    expect(cruiser.temporaryPolice).toBeTrue();
  });

  it('takes a stopped car after losing the cruiser and flashes both roof lights during pursuit', () => {
    const { rig, officers, ride, traffic } = escapeRig();
    const cruiser = rig.cops[0]!;
    expect(rig.police.takeCruiser(cruiser)).toBeTrue();
    cruiser.pos.copy(rig.player.pos);
    rig.ctx.player = cruiser;
    Object.assign(rig.ctx, { entryTarget: ride });
    rig.run(0.5, false);
    expect(officers[0]!.ride).toBeUndefined();
    Object.assign(rig.ctx, { entryTarget: null });
    const flashes = new Set<string>();
    rig.run(5, false, () => {
      if (ride.sirenR?.visible && !ride.sirenB?.visible) flashes.add('red');
      if (ride.sirenB?.visible && !ride.sirenR?.visible) flashes.add('blue');
    });
    expect(officers.length).toBe(0);
    expect(rig.cops).toEqual([ride]);
    expect(traffic).toEqual([]);
    expect(cruiser.role).toBe('player');
    expect(rig.pool).not.toContain(cruiser);
    expect(ride.role).toBe('police');
    expect(ride.speed).toBeGreaterThan(0);
    expect(flashes.size).toBe(2);
  });

  it('reserves a single ride and runs back at full speed if it drives away', () => {
    const { rig, officers, ride } = escapeRig(2);
    rig.run(DT, false);
    expect(officers.filter(o => o.ride === ride).length).toBe(1);
    ride.speed = 6;
    const start = officers[0]!.person.position.x;
    rig.run(0.99, false);
    expect(officers.every(o => !o.ride)).toBeTrue();
    expect(officers[0]!.person.position.x - start).toBeCloseTo(17 / 3.6, 4);
  });

  it('keeps the cruiser for a marginal saving and resumes pursuit when the driver exits', () => {
    const { rig, officers, ride } = escapeRig();
    const officer = officers[0]!;
    officer.car.pos.x = ride.pos.x + 32;
    rig.run(DT, false);
    expect(officer.ride).toBeUndefined();
    officer.car.pos.x += 80;
    rig.run(0.5, false);
    expect(officer.ride).toBe(ride);
    rig.ctx.onFoot = true;
    rig.run(DT, false);
    expect(officer.ride).toBeUndefined();
    expect(officer.target).toEqual(rig.player.pos);
  });

  for (const model of ['sedan', 'bavarian', 'kaido'] as const) {
    it('parks a pursuing cruiser and reaches a wanted walker on the road', () => {
    const rig = new Rig(2, false);
    const lane = graphOf().paths[0]!;
    const player = rig.player.pos;
    rig.police['makeCop'](player.x + 9, player.y, lane, 0, 0, 2);
    const cop = rig.cops[0]!;
    const parked = cop.pos.clone();
    rig.ctx.onFoot = true;
    const hit = rig.ctx.onFootHit = jasmine.createSpy('baton hit');
    rig.run(8, false);
    expect(cop.pos.distanceTo(parked)).toBeLessThan(0.01);
    expect(hit).toHaveBeenCalled();
    rig.ctx.heat = 0;
    rig.run(1, false);
    expect(rig.police['foot'].active).toBeFalse();
  });

  it('closes a highway gap against the stock ' + model, () => {
      const rig = new Rig(1);
      const police = rig.police;
      const player = new Vehicle('player', model, 0);
      const ctx = { ...rig.ctx, player, playerBaseTop: player.spec.maxSpeed };
      police.update(DT, ctx);
      police.clear();
      const lane = graphOf().paths.find(p => p.kind === 'lane')!;
      police['makeCop'](0, 0, lane, 0, 0, 1);
      const unit = police['list'][0]!;
      const cop = unit.car;
      player.pos.set(0, 50);
      cop.angle = player.angle = 0;
      for (const car of [player, cop]) {
        car.speed = 32;
        car.vel.set(0, 32);
        car.groundAt = () => 0;
      }
      let peak = 0;
      for (let frame = 0; frame < 60 * 50; frame++) {
        player.step(DT, { throttle: 1, steer: 0, brake: 0, handbrake: false }, true);
        unit.seenAge = 0;
        police['driver'].stepCop(unit, DT, ctx, 1, cop.pos.distanceTo(player.pos));
        peak = Math.max(peak, cop.speed);
        if (cop.pos.distanceTo(player.pos) < police['driver']['trail'](unit, player.speed) + 4) break;
      }
      expect(peak * 3.6).toBeGreaterThan(128);
      expect(cop.pos.distanceTo(player.pos)).toBeLessThan(police['driver']['trail'](unit, player.speed) + 4);
    });
  }

  it('turns back toward a reported player on an open lawn and respects an intervening wall', () => {
    const rig = new Rig(1), police = rig.police;
    police['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = police['list'][0]!, city = police['deps'].city;
    city.isOnRoad = (_x, z) => z >= -4;
    unit.car.angle = 0;
    rig.player.pos.set(0, -40);
    const witness = new Vehicle('police', 'interceptor', 0);
    witness.pos.set(0, -45);
    police['sense'].perceive(DT, [unit, { car: witness, seenAge: Infinity }], rig.player, 1, false, false);
    expect(unit.seenAge).not.toBe(0);
    rig.player.pos.set(20, -50);
    police['navigation'].pickDirect(unit, 54, rig.ctx);
    police['driver']['plan'](unit, DT, rig.ctx, 54);
    expect(unit.direct).toBeTrue();
    expect(police['navigation'].aim).toEqual(jasmine.objectContaining({ x: 0, z: -40 }));
    expect(unit.want).toBeLessThan(15);
    city.collideBuildings = (pos, r, normal) => Math.abs(pos.y + 20) <= r ? normal.set(0, 1) : null;
    police['navigation'].pickDirect(unit, 54, rig.ctx);
    expect(unit.direct).toBeFalse();
  });

  it('keeps pursuing across a clear lawn while the player rejoins the road', () => {
    const rig = new Rig(1), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.seenAge = 0;
    p['deps'].city.isOnRoad = (_x, z) => z < 4 || z > 18;
    for (const z of [12, 20]) {
      rig.player.pos.set(0, z);
      p['navigation'].pickDirect(unit, z, rig.ctx);
      expect(unit.direct).toBeTrue();
    }
    unit.car.pos.y = 19;
    p['navigation'].pickDirect(unit, 1, rig.ctx);
    expect(unit.grassPursuit).toBeFalse();
  });

  it('steers a lost cop back to the nearest road instead of through the house', () => {
    const rig = new Rig(1), p = rig.police;
    const lane = graphOf().paths.find(path => path.kind === 'lane' && path.length > 40)!;
    const nx = -lane.fz[0]!, nz = lane.fx[0]!;
    const x = lane.xs[0]! + nx * 25, z = lane.zs[0]! + nz * 25;
    p['makeCop'](x, z, lane, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.car.pos.set(x, z);
    unit.onRail = false;
    unit.direct = false;
    unit.lostT = 1;
    p['sense'].anchor.set(x + nx * 30, z + nz * 30);
    p['deps'].city.collideBuildings = (_pos, _r, normal) => normal.set(1, 0);
    p['navigation'].rebind(unit, 1);
    expect(unit.onRail).toBeFalse();
    expect(unit.roadOk).toBeTrue();
    p['navigation'].offRailAim(unit);
    expect(Math.hypot(p['navigation'].aim.x - x, p['navigation'].aim.z - z)).toBeLessThanOrEqual(25.5);
    expect(Math.hypot(p['navigation'].aim.x - unit.roadX, p['navigation'].aim.z - unit.roadZ)).toBe(0);
  });

  it('recycles a cop lost off the road only while the player cannot see it', () => {
    const rig = new Rig(1), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.car.pos.set(0, 0);
    unit.onRail = false;
    unit.direct = false;
    unit.mode = 'chase';
    unit.desire = 0;
    p['deps'].city.isOnRoad = () => false;
    rig.player.pos.set(10, 0);
    let recycled = false;
    for (let t = 0; t < 5 && !recycled; t += DT) recycled = p['driver']['track'](unit, DT);
    expect(recycled).toBeFalse();
    rig.player.pos.set(200, 0);
    for (let t = 0; t < 0.5 && !recycled; t += DT) recycled = p['driver']['track'](unit, DT);
    expect(recycled).toBeTrue();
  });

  it('pursues against lane direction on a clear straight and keeps patrol on its route', () => {
    const rig = new Rig(1), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.car.angle = Math.PI;
    unit.seenAge = 0;
    rig.player.pos.set(0, -110);
    unit.mode = 'patrol';
    p['navigation'].pickDirect(unit, 110, rig.ctx);
    expect(unit.direct).toBeFalse();
    unit.mode = 'chase';
    p['navigation'].pickDirect(unit, 110, rig.ctx);
    expect(unit.direct).toBeTrue();
    expect(unit.onRail).toBeFalse();
  });

  it('keeps a route-based pass in its original reference frame until clear', () => {
    const rig = new Rig(1), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.seenAge = 0;
    unit.passing = true;
    rig.player.pos.set(0, 30);
    p['navigation'].pickDirect(unit, 30, rig.ctx);
    expect(unit.onRail).toBeTrue();
    expect(unit.direct).toBeFalse();
    unit.passing = false;
    p['navigation'].pickDirect(unit, 30, rig.ctx);
    expect(unit.direct).toBeTrue();
    expect(unit.onRail).toBeFalse();
  });

  it('stays on the lane when the lead point cuts across a median', () => {
    const rig = new Rig(1);
    const p = rig.police;
    const lane = graphOf().paths[0]!;
    p['makeCop'](0, 0, lane, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.seenAge = 0;
    rig.player.pos.set(0, 15);
    rig.player.vel.set(16, 0);
    p['deps'].city.isOnRoad = x => x < 4 || x > 10;
    p['navigation'].pickDirect(unit, 15, rig.ctx);
    expect(unit.direct).toBeFalse();
    expect(unit.onRail).toBeTrue();
  });

  it('rejects a direct line when a solid road edge clips the body', () => {
    const rig = new Rig(1), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.seenAge = 0;
    rig.player.pos.set(0, 18);
    p['deps'].city.collideBuildings = (pos, radius, normal) =>
      Math.hypot(pos.x - 1, pos.y - 9) < radius ? normal.set(-1, 0) : null;
    p['navigation'].pickDirect(unit, 18, rig.ctx);
    expect(unit.direct).toBeFalse();
    expect(unit.onRail).toBeTrue();
  });

  for (const gap of [6, 44]) {
    it(`slows after a speeding report ${gap} m behind and follows once the player passes`, () => {
      const rig = new Rig(0, false), p = rig.police;
      const lane = graphOf().paths.find(path => path.kind === 'lane' && path.length > 50)!;
      const z = lane.zs[0]! + lane.fz[0]! * 8, x = lane.xs[0]! + lane.fx[0]! * 8;
      p['makeCop'](x, z, lane, 8, 0, 0);
      const unit = p['list'][0]!, c = unit.car;
      const rx = Math.cos(c.angle), rz = -Math.sin(c.angle);
      p['deps'].city.collideBuildings = (pos, radius, normal) => {
        const lateral = (pos.x - x) * rx + (pos.y - z) * rz;
        return Math.abs(lateral) + radius > 2.5 ? normal.set(-Math.sign(lateral) * rx, -Math.sign(lateral) * rz) : null;
      };
      c.speed = 17;
      c.vel.set(lane.fx[0]! * c.speed, lane.fz[0]! * c.speed);
      rig.player.pos.copy(c.pos).addScaledVector(c.vel, -gap / c.speed);
      rig.player.angle = c.angle;
      rig.player.speed = 18;
      rig.player.vel.copy(c.vel).multiplyScalar(18 / 17);
      expect(p.witnessCrime(rig.player.pos.x, rig.player.pos.y)).toBeTrue();
      p.report(rig.player.pos.x, rig.player.pos.y);
      rig.ctx.heat = 1;
      p.update(DT, rig.ctx);
      expect(unit.seenAge === 0).toBe(gap < CONFIG.COP_VIEW_MIRROR);
      expect(unit.direct).toBeFalse();
      expect(unit.car.speed).toBeLessThan(17);
      expect(unit.rearYield).toBeTrue();
      rig.player.pos.copy(c.pos).addScaledVector(rig.player.vel, 1);
      unit.trailPhase = -Math.PI / 2;
      p.update(DT, rig.ctx);
      expect(unit.rearYield).toBeFalse();
      expect(unit.direct).toBeTrue();
      expect(unit.want).toBeGreaterThan(rig.player.speed);
    });
  }

  it('keeps navigation when a blocked turn cannot fit and yields to a faster car behind', () => {
    const rig = new Rig(2), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 2);
    const unit = p['list'][0]!, next = unit.next;
    unit.car.angle = 0;
    unit.seenAge = 0;
    rig.player.pos.set(0, -16);
    rig.player.vel.set(0, 15);
    p['driver']['returns'].trackRearContact(unit, DT, rig.ctx);
    p['driver']['returns'].pickTurnaround(unit, DT, rig.ctx);
    expect(unit.rearYield).toBeTrue();
    expect(unit.turnSide).toBe(0);
    rig.player.vel.set(0, -15);
    p['deps'].city.collideBuildings = (pos, radius, normal) =>
      Math.abs(pos.x) + radius > 3 ? normal.set(-Math.sign(pos.x), 0) : null;
    p['driver']['returns'].trackRearContact(unit, DT, rig.ctx);
    p['driver']['returns'].pickTurnaround(unit, 1, rig.ctx);
    expect(unit.turnSide).toBe(0);
    expect(unit.onRail).toBeTrue();
    expect(unit.next).toBe(next);
  });

  it('prefers a pass, limits the shove to one light car and stops for a queue', () => {
    const rig = new Rig(2), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 2);
    const unit = p['list'][0]!, c = unit.car;
    c.angle = 0;
    c.pursuing = true;
    unit.onRail = false;
    unit.direct = true;
    rig.player.pos.set(0, 50);
    const sedan = new Vehicle('traffic', 'sedan', 0);
    sedan.pos.set(0, 10);
    const traffic = [sedan];
    rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(...traffic); };
    p['driver']['plan'](unit, DT, rig.ctx, 50);
    expect(unit.passing).toBeTrue();
    expect(policeShove(c, sedan, 1)).toBeFalse();
    p['deps'].city.collideBuildings = (pos, radius, normal) =>
      Math.abs(pos.x) + radius > 2.5 ? normal.set(-Math.sign(pos.x), 0) : null;
    p['driver']['plan'](unit, DT, rig.ctx, 50);
    expect(unit.want).toBe(SHOVE_SPEED);
    expect(policeShove(c, sedan, 1)).toBeTrue();
    unit.queueRecovery = true;
    unit.passAngle = c.angle;
    unit.seenAge = 0;
    p['driver']['plan'](unit, DT, rig.ctx, 50);
    expect(policeShove(c, sedan, 1)).toBeTrue();
    expect(unit.queueRecovery).toBeFalse();
    const bus = new Vehicle('traffic', 'bus', 0);
    bus.pos.set(0, 18);
    traffic.push(bus);
    p['driver']['plan'](unit, DT, rig.ctx, 50);
    expect(policeShove(c, sedan, 1)).toBeFalse();
    expect(unit.want).toBe(0);
    traffic.shift();
    bus.pos.set(0, 10);
    p['driver']['plan'](unit, DT, rig.ctx, 50);
    expect(policeShove(c, bus, 1)).toBeFalse();
  });

  for (const direction of [-1, 1]) for (const start of [0, -2]) {
    it(`makes one three-point turn after an opposite pass toward ${direction} from ${start}`, () => {
      const rig = new Rig(2), p = rig.police;
      p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 2);
      const unit = p['list'][0]!, car = unit.car;
      car.pos.y = start;
      car.angle = direction * Math.PI / 2;
      car.speed = 12;
      car.vel.set(direction * car.speed, 0);
      rig.player.pos.set(-direction * 10, 2);
      rig.player.vel.set(-direction * 9, 0);
      rig.player.speed = 9;
      rig.player.angle = -car.angle;
      p['deps'].city.collideBuildings = (pos, radius, normal) =>
        Math.abs(pos.y) + radius > 5 ? normal.set(0, -Math.sign(pos.y)) : null;
      let reverse = false, turns = 0, active = false, outside = 0;
      for (let tick = 0; tick < 480; tick++) {
        rig.player.pos.addScaledVector(rig.player.vel, DT);
        p.sense.perceive(DT, [unit], rig.player, 2, false, false);
        p['driver'].stepCop(unit, DT, rig.ctx, 2, car.pos.distanceTo(rig.player.pos));
        if (unit.turnSide && !active) turns++;
        active = !!unit.turnSide;
        if (active) expect(unit.direct || unit.onRail || unit.mode === 'reverse').toBeFalse();
        reverse ||= car.speed < -1;
        outside = Math.max(outside, Math.abs(car.pos.y) + car.halfLen * Math.abs(Math.cos(car.angle)) +
          car.spec.wid / 2 * Math.abs(Math.sin(car.angle)));
        if (turns && !active && car.vel.x * direction < -2) break;
      }
      expect(turns).toBe(1);
      expect(reverse).toBeTrue();
      expect(outside).toBeLessThan(5);
      expect(unit.turnSide).toBe(0);
      expect(car.vel.x * direction).toBeLessThan(-2);
      expect(Math.cos(car.angle - rig.player.angle)).toBeGreaterThan(0.96);
      expect(unit.direct).toBeTrue();
      expect(p.stats.reverses).toBe(0);
    });
  }

  for (const obstacle of ['none', 'median', 'bus'] as const) {
    it(`turns across the road midblock with ${obstacle} on the preferred side`, () => {
      const rig = new Rig(0, false), p = rig.police;
      const lane = graphOf().paths.find(path => path.kind === 'lane' && path.length > 70)!;
      p['makeCop'](0, 0, lane, 30, 0, 0);
      const unit = p['list'][0]!, c = unit.car;
      rig.ctx.heat = 1;
      rig.player.pos.set(0, -25);
      c.angle = 0;
      if (obstacle === 'median') p['deps'].city.collideBuildings = (pos, radius, normal) =>
        pos.x - radius < -2.5 ? normal.set(1, 0) : null;
      const bus = new Vehicle('traffic', 'bus', 0);
      if (obstacle === 'bus') {
        bus.pos.set(-5, 3);
        rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(bus); };
      }
      p.update(DT, rig.ctx);
      const side = obstacle === 'none' ? -1 : 1;
      expect(unit.turnSide).toBe(side);
      expect(unit.onRail).toBeFalse();
      let contact = false;
      rig.run(3.6, false, () => {
        if (obstacle === 'bus') contact ||= checkOBBCollision(c.pos, c.halfLen, c.spec.wid / 2, c.angle,
          bus.pos, bus.halfLen, bus.spec.wid / 2, bus.angle).collide;
      });
      expect(c.pos.x * side).toBeGreaterThan(3);
      expect(c.vel.y).toBeLessThan(0);
      expect(c.hp).toBe(c.maxHp);
      expect(contact).toBeFalse();
    });
  }

  for (const sign of [-1, 1]) {
    it('routes a visible turn across grass toward its exit, turn sign ' + sign, () => {
      const rig = new Rig(2), p = rig.police, paths = graphOf().paths;
      const lane = paths.find(path => path.kind === 'lane' && path.succ.length >= 2 &&
        Array.from(path.succ).some(id => {
          const exit = paths[id]!, k = exit.fx.length - 1, j = path.fx.length - 1;
          return exit.succ.length > 0 && sign * (exit.fx[k]! * path.fz[j]! - exit.fz[k]! * path.fx[j]!) > 0.85;
        }))!;
      const j = lane.fx.length - 1;
      const turn = Array.from(lane.succ, id => paths[id]!).find(exit => {
        const k = exit.fx.length - 1;
        return exit.succ.length > 0 && sign * (exit.fx[k]! * lane.fz[j]! - exit.fz[k]! * lane.fx[j]!) > 0.85;
      })!;
      const out = paths[turn.succ[0]!]!, dx = out.fx[0]!, dz = out.fz[0]!;
      const x = lane.xs[j + 1]!, z = lane.zs[j + 1]!;
      p['makeCop'](x - 4 * lane.fx[j]!, z - 4 * lane.fz[j]!, lane, lane.length - 4, j, 2);
      const unit = p['list'][0]!;
      rig.player.pos.set(out.xs[0]! + 2 * dz, out.zs[0]! - 2 * dx);
      rig.player.vel.set(14 * dx, 14 * dz);
      const playerPos = rig.player.pos;
      p['deps'].city.isOnRoad = (px, pz) => Math.hypot(px - playerPos.x, pz - playerPos.y) > 8;
      p['sense'].perceive(DT, [unit], rig.player, 2, false, false);
      expect(unit.seenAge).toBe(0);
      p['navigation'].route(DT, 2);
      p['navigation'].field.pump(Infinity);
      p['navigation'].pickDirect(unit, 12, rig.ctx);
      p['navigation'].chooseNext(unit);
      p['driver']['plan'](unit, DT, rig.ctx, 12);
      expect(unit.predicting).toBeTrue();
      expect(unit.next).toBe(turn.id);
      expect(unit.bend * sign).toBeGreaterThan(0);
      expect(unit.bendDistance).toBeGreaterThanOrEqual(4);
      expect(unit.bendDistance).toBeLessThan(4 + turn.length);
      p['navigation'].aimRail(unit, unit.bendDistance);
      const apex = { ...p['navigation'].aim };
      unit.bend = 0;
      p['navigation'].aimRail(unit, unit.bendDistance);
      const k = turn.cum.findIndex(d => d >= unit.bendDistance - 4) - 1;
      const inside = (apex.x - p['navigation'].aim.x) * turn.fz[k]! - (apex.z - p['navigation'].aim.z) * turn.fx[k]!;
      expect(inside * sign).toBeGreaterThan(0);
      p['deps'].city.isOnRoad = () => true;
      unit.direct = true;
      unit.onRail = false;
      p['navigation'].pickDirect(unit, 12, rig.ctx, DT);
      expect(unit.direct).toBeFalse();
      expect(unit.onRail).toBeTrue();
      expect(unit.next).toBe(turn.id);
      expect(unit.bend * sign).toBeGreaterThan(0);
      unit.car.speed = 30;
      p['driver']['plan'](unit, DT, rig.ctx, 12);
      p['driver']['move'](unit, DT);
      expect(p['driver']['controls'].brake).toBeGreaterThan(0);
      expect(p['driver']['controls'].throttle).toBe(0);
    });
  }

  it('starts backing away within half a second of a blocked nose', () => {
    const rig = new Rig(1);
    const p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = p['list'][0]!;
    unit.desire = 20;
    unit.car.speed = 0;
    unit.car.angle = 0;
    p['deps'].city.isOnRoad = x => x >= 0;
    p['deps'].city.collideBuildings = (pos, _radius, normal) => pos.y >= unit.car.halfLen ? normal.set(0, -1) : null;
    for (let frame = 0; frame < 30 && unit.reverseT === 0; frame++) p['driver']['track'](unit, DT);
    expect(unit.reverseT).toBeGreaterThan(0);
    expect(unit.escapeSide).toBe(1);
    p['driver']['pickMode'](unit, DT, 1);
    p['driver']['plan'](unit, DT, rig.ctx, 30);
    p['driver']['move'](unit, DT);
    expect(unit.car.speed).toBeLessThan(0);
  });

  it('launches faster on asphalt and settles at the factory top speed', () => {
    const rig = new Rig(3);
    const police = rig.police;
    const player = new Vehicle('player', 'interceptor', 0);
    police['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 3);
    const unit = police['list'][0]!, car = unit.car;
    car.angle = 0;
    car.groundAt = () => 0;
    unit.want = police.topCap;
    police['navigation'].aim.z = 10000;
    let ticks = 0;
    while (player.groundSpeed() < 100 / 3.6 && ticks++ < 600) {
      player.step(DT, { throttle: 1, brake: 0, steer: 0, handbrake: false }, true);
      police['driver']['move'](unit, DT);
    }
    expect(car.groundSpeed()).toBeGreaterThan(player.groundSpeed() + 3);
    expect(car.spec.steerRate).toBeGreaterThan(player.spec.steerRate);
    expect(car.spec.maxSpeed).toBe(player.spec.maxSpeed);
    expect(car.spec.brake).toBe(player.spec.brake);
    for (let tick = 0; tick < 3600; tick++) police['driver']['move'](unit, DT);
    expect(car.groundSpeed()).toBeCloseTo(realTopSpeed(car.spec), 2);
    unit.want = 0;
    for (let tick = 0; tick < 400; tick++) police['driver']['move'](unit, DT);
    expect(car.groundSpeed()).toBe(0);
  });

  it('holds maneuver speed steadily downhill across simulation rates', () => {
    const police = new Rig(1).police;
    const customSpec = { ...CONFIG.VEHICLES.interceptor, ...ORGANIC_FACTORY_SPECS.interceptor };
    police['navigation'].aim.z = 10000;
    for (const hz of [30, 60, 120]) {
      const car = new Vehicle('police', 'interceptor', 0, { customSpec });
      car.groundAt = () => 0;
      car.roadGrade = -0.12;
      car.speed = 6;
      car.vel.set(0, 6);
      const unit = { car, mode: 'chase', want: 6, wallScan: 0, wallLimit: Infinity } as Parameters<StreetPolice['driver']['move']>[0];
      let maxError = 0;
      for (let frame = 0; frame < hz * 3; frame++) {
        police['driver']['move'](unit, 1 / hz);
        maxError = Math.max(maxError, Math.abs(car.speed - unit.want));
      }
      expect(maxError).withContext(`${hz} Hz`).toBeLessThan(0.025);
    }
  });

  it('leaves room for another cop to finish passing or reversing in the same scan', () => {
    const rig = new Rig(3), p = rig.police;
    for (const z of [0, 15]) p['makeCop'](0, z, graphOf().paths[0]!, 0, 0, 3);
    const unit = p['list'][0]!, leader = p['list'][1]!;
    unit.car.angle = leader.car.angle = 0;
    unit.car.speed = 12;
    let scans = 0;
    rig.ctx.forEachVehicleInto = (_x, _z, out) => { scans++; out.push(leader.car); };
    const follow = () => {
      unit.want = 30;
      p['passing'].limitByLeader(unit, DT, rig.ctx);
      return unit.want;
    };
    const normal = follow();
    leader.passing = true;
    expect(follow()).toBeLessThan(normal);
    leader.passing = false;
    leader.mode = 'reverse';
    expect(follow()).toBeLessThan(normal);
    expect(scans).toBe(3);
  });

  it('starts steering for reverse while the car rolls to a stop', () => {
    const rig = new Rig(3), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 3);
    const unit = p['list'][0]!;
    unit.mode = 'reverse';
    unit.car.angle = 0;
    unit.car.speed = 1;
    unit.car.vel.set(0, 1);
    unit.escapeSide = 1;
    p['driver']['plan'](unit, DT, rig.ctx, 30);
    p['driver']['move'](unit, DT);
    expect(unit.car.steer).toBeLessThan(0);
  });

  it('checks for an occupied rear before backing up around a wall', () => {
    const rig = new Rig(3), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 3);
    const unit = p['list'][0]!;
    unit.car.angle = 0;
    unit.mode = 'reverse';
    unit.reverseT = 1.7;
    unit.escapeSide = 1;
    const bus = new Vehicle('traffic', 'bus', 0);
    bus.pos.set(0, -unit.car.halfLen - bus.halfLen - 0.5);
    rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(bus); };
    p['driver']['plan'](unit, DT, rig.ctx, 30);
    p['driver']['move'](unit, DT);
    expect(unit.car.groundSpeed()).toBe(0);
    unit.reverseT = 1.7;
    bus.pos.set(0, -30);
    for (let t = 0; t < 1.7; t += DT) {
      p['driver']['plan'](unit, DT, rig.ctx, 30);
      p['driver']['move'](unit, DT);
    }
    expect(unit.car.pos.length()).toBeGreaterThan(5);
    expect(unit.car.angle).toBeGreaterThan(0.3);
  });

  it('sends one trailing unit down the other exit until the next sighting', () => {
    const rig = new Rig(2), police = rig.police, graph = graphOf(), paths = graph.paths;
    const field = police['navigation'].field;
    const lane = paths.find(path => {
      if (path.kind !== 'lane' || path.length <= 32 || path.succ.length !== 2) return false;
      const valid = Array.from(path.succ).every(id => {
        const turn = paths[id]!;
        return turn.kind === 'connector' && graph.junctions[turn.junction]?.kind === 'junction' &&
          paths[turn.succ[0]!]?.kind === 'lane';
      });
      if (!valid) return false;
      field.build(paths[path.succ[0]!]!.succ[0]!, 0);
      return Number.isFinite(field.cost[path.succ[1]!]);
    })!;
    const first = paths[lane.succ[0]!]!, other = paths[lane.succ[1]!]!;
    const k = lane.xs.length - 1;
    for (const gap of [7, 16, 26]) police['makeCop'](lane.xs[k]!, lane.zs[k]!, lane, lane.length - gap, k - 1, 2);
    const squad = police['list'], wing = squad[1]!;
    police.sense.report(lane.xs[k]!, lane.zs[k]!);
    police.sense.observedVelocity.set(14 * lane.fx[k - 1]!, 14 * lane.fz[k - 1]!);
    police['navigation'].splitSearch(2);
    expect(squad.map(unit => unit.next)).toEqual([first.id, first.id, first.id]);

    police.sense.anchorAge = 1;
    police['navigation'].splitSearch(2);
    field.build(first.succ[0]!, 5);
    police['navigation'].chooseNext(wing);
    expect(squad.map(unit => unit.next)).toEqual([first.id, other.id, first.id]);

    police.sense.report(lane.xs[k]!, lane.zs[k]!);
    police['navigation'].splitSearch(2);
    expect(police['navigation'].rerouteDue(wing)).toBeTrue();
    police['navigation'].chooseNext(wing);
    expect(wing.next).toBe(first.id);
  });

  for (const speed of [0, 2, -1]) {
    it(`drives the SWAT into a visible player moving at ${speed} m/s`, () => {
      const rig = new Rig(3), p = rig.police, player = rig.player;
      rig.roll = 0.6;
      player.pos.set(0, 0);
      player.angle = 0;
      player.speed = speed;
      player.vel.set(0, speed);
      p['makeCop'](0, -14, graphOf().paths[0]!, 0, 0, 3);
      const unit = p['list'][0]!, car = unit.car;
      expect(car.type).toBe('swat');
      car.angle = 0;
      for (let frame = 0; frame < 240; frame++) {
        unit.seenAge = 0;
        p['driver'].stepCop(unit, DT, rig.ctx, 3, car.pos.distanceTo(player.pos));
        player.pos.addScaledVector(player.vel, DT);
        if (checkOBBCollision(car.pos, car.halfLen, car.spec.wid / 2, car.angle,
          player.pos, player.halfLen, player.spec.wid / 2, player.angle).collide) {
          expect(car.speed).toBeGreaterThan(8);
          return;
        }
      }
      fail('SWAT kept a following gap');
    });
  }

  it('leaves front containment to the next eligible interceptor', () => {
    const rig = new Rig(3), p = rig.police, lane = graphOf().paths[0]!;
    rig.player.pos.set(0, 0);
    rig.player.angle = 0;
    rig.roll = 0.6;
    p['makeCop'](0, 12, lane, 0, 0, 3);
    rig.roll = 0;
    for (const z of [18, -12]) p['makeCop'](0, z, lane, 0, 0, 3);
    for (const unit of p['list']) {
      unit.car.angle = 0;
      unit.seenAge = 0;
    }
    p['containment'].update(p['list'], rig.ctx, escalationFor(1), DT);
    expect(p['containment'].front).toBe(p['list'][1]!);
  });

  it('delays a new box but cancels an unsafe maneuver immediately', () => {
    const rig = new Rig(3), p = rig.police, box = p['containment'];
    rig.player.pos.set(0, 0);
    rig.player.angle = 0;
    for (const z of [18, -12]) p['makeCop'](0, z, graphOf().paths[0]!, 0, 0, 3);
    const front = p['list'][0]!;
    for (const unit of p['list']) {
      unit.car.angle = 0;
      unit.seenAge = 0;
    }
    front.turnSide = 1;
    box.update(p['list'], rig.ctx, escalationFor(1), DT);
    expect(box.front).toBeUndefined();
    front.turnSide = 0;
    box.update(p['list'], rig.ctx, escalationFor(1), DT);
    expect(box.front).toBeUndefined();
    box.update(p['list'], rig.ctx, escalationFor(1), 0.2);
    expect(box.front).toBe(front);
    front.passing = true;
    box.update(p['list'], rig.ctx, escalationFor(1), DT);
    expect(box.front).toBeUndefined();
  });

  it('assigns one front unit to contain a slow player and releases the box during drift', () => {
    const rig = new Rig(3), p = rig.police, lane = graphOf().paths[0]!;
    rig.player.pos.set(0, 0);
    rig.player.angle = 0;
    rig.player.speed = 12;
    rig.player.vel.set(0, 12);
    for (const z of [18, 26, -12]) p['makeCop'](0, z, lane, 0, 0, 3);
    for (const unit of p['list']) {
      unit.car.angle = 0;
      unit.direct = true;
      unit.seenAge = 0;
    }
    p['containment'].update(p['list'], rig.ctx, escalationFor(1), DT);
    for (const unit of p['list']) p['driver']['plan'](unit, DT, rig.ctx, unit.car.pos.distanceTo(rig.player.pos));
    const front = p['list'][0]!;
    expect(p['list'].filter(unit => unit.boxing)).toEqual([front]);
    expect(front.want).toBeLessThan(rig.player.speed);
    expect(front.warnHorn).toBeTrue();
    rig.player.drifting = true;
    p['containment'].update(p['list'], rig.ctx, escalationFor(1), DT);
    p['driver']['plan'](front, DT, rig.ctx, 18);
    expect(front.boxing).toBeFalse();
  });

  it('steers from a trailing position into a telegraphed PIT on a clear straight', () => {
    const pit = new StreetPit({ sparks: () => undefined, addShake: () => undefined }, () => 0);
    const rig = new Rig(3, false, undefined, pit), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 3);
    const unit = p['list'][0]!;
    unit.car.angle = rig.player.angle = 0;
    unit.car.speed = rig.player.speed = 22;
    unit.car.vel.set(0, 22);
    rig.player.vel.set(0, 22);
    rig.player.pos.set(0, 16);
    let armed = false;
    for (let tick = 0; tick < 480 && pit.pinT <= 0; tick++) {
      rig.player.pos.addScaledVector(rig.player.vel, DT);
      p.update(DT, rig.ctx);
      armed ||= unit.pitArmed;
    }
    expect(armed).toBeTrue();
    expect(pit.pinT).toBeGreaterThan(0);
  });

  it('absorbs a side impact once, at the same mass as the player interceptor', () => {
    const rig = new Rig(1), police = rig.police;
    police['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = police['list'][0]!, car = unit.car;
    const player = new Vehicle('player', 'interceptor', 0);
    expect(car.mass).toBe(player.mass);
    car.angle = 0;
    car.applyImpulse(car.mass * 6, 0, 10);
    let previous = car.vel.x;
    expect(previous).toBeCloseTo(6);
    police['navigation'].aim.z = 100;
    for (let frame = 0; frame < 10; frame++) {
      police['driver']['move'](unit, DT);
      expect(car.vel.x).toBeGreaterThanOrEqual(0);
      expect(car.vel.x).toBeLessThan(previous);
      previous = car.vel.x;
    }
  });

  it('brakes before opening a bend into a facade', () => {
    const run = approach('bend');
    expect(run.firstBrake).toBeLessThan(8);
    expect(run.maxImpact).toBeLessThan(2);
    expect(run.car.pos.x).toBeGreaterThan(1002);
  });

  it('passes a straight opening two centimetres wider than the body', () => {
    const run = approach('gap');
    expect(run.firstBrake).toBe(Infinity);
    expect(run.car.pos.y).toBeGreaterThan(1035);
    expect(run.maxImpact).toBe(0);
  });

  it('slides along a facade at a shallow angle', () => {
    const run = approach('graze');
    expect(run.maxImpact).toBeGreaterThan(0);
    expect(run.maxImpact).toBeLessThan(2);
    expect(run.car.hp).toBe(run.car.maxHp);
    expect(run.car.pos.y).toBeGreaterThan(1035);
  });

  it('uses the same tyre grip as the player without a second offroad penalty', () => {
    const asphalt = approach('gap');
    const paving = approach('paving');
    const grass = approach('grass');
    for (const [run, ground] of [[asphalt, Ground.Asphalt], [paving, Ground.Paved], [grass, Ground.Grass]] as const) {
      expect(run.terrain?.offroad).toBe(0);
      expect(run.terrain?.road?.frontGrip).toBeCloseTo(tyreSurface(ground).grip);
      expect(run.terrain?.road?.rearGrip).toBeCloseTo(tyreSurface(ground).grip);
    }
    expect(paving.car.speed).toBeLessThan(asphalt.car.speed);
    expect(grass.car.speed).toBeLessThan(paving.car.speed);
    expect(grass.maxImpact).toBe(0);
    expect(grass.car.hp).toBe(grass.car.maxHp);
  });

  it('crosses both curb edges at speed without a collision effect or HP loss', () => {
    const rig = new Rig(3);
    const police = rig.police;
    const car = new Vehicle('police', 'interceptor', 0);
    const sparks = spyOn(police['deps'].graphics, 'sparks');
    const city = police['deps'].city;
    city.isOnRoad = (_x, z) => z < 1003 || z > 1010;
    city.wheelSurface = (x, z) => city.isOnRoad(x, z)
      ? { y: 0, grass: false, finish: 'asphalt' } : { y: CONFIG.SIDEWALK_H, grass: false, finish: 'paving' };
    car.pos.set(1000, 1000);
    car.angle = 0;
    car.speed = 26;
    police['navigation'].aim.x = 1000;
    police['navigation'].aim.z = 1100;
    const sc = { car, want: 26 } as Parameters<typeof police['driver']['move']>[0];
    let speedOnSidewalk = car.speed;
    for (let i = 0; i < 60; i++) {
      police['driver']['move'](sc, DT);
      police['driver']['finish'](sc, DT, rig.ctx, 3, 20);
      if (car.pos.y < 1010) speedOnSidewalk = car.speed;
    }
    expect(speedOnSidewalk).toBeLessThan(26);
    expect(car.pos.y).toBeGreaterThan(1010);
    expect(car.hp).toBe(car.maxHp);
    expect(sparks).not.toHaveBeenCalled();
  });

  it('holds a patrol car at the same stop line and lets a chase continue', () => {
    const result = generateStreetNetwork(SEED);
    if (result.status !== 'ok') throw new Error(result.status);
    const graph = graphOf();
    const signals = new StreetSignals(graph, result.network);
    const approach = signals.approaches[0]!;
    const path = graph.paths[approach.lanes[0]!]!;
    for (let t = 0; t < 30 && signals.color(path.id) !== 'red'; t += 0.1) {
      for (const a of signals.approaches) signals.demand(a.lanes[0]!, 5);
      signals.advance(t);
    }
    expect(signals.color(path.id)).toBe('red');
    const rig = new Rig(0, true, signals);
    const car = new Vehicle('player', 'sedan', 0x222222);
    const sc = {
      car, mode: 'patrol' as 'patrol' | 'chase', path: path.id, next: path.succ[0]!,
      s: path.length - car.halfLen - 2, onRail: true, jamT: 8, stuckT: 1,
    };
    const police = rig.police['navigation'] as unknown as { patrolStop(cop: typeof sc): number };
    expect(police.patrolStop(sc)).toBeCloseTo(1.2, 6);
    expect(sc.jamT).toBe(0);
    sc.mode = 'chase';
    expect(police.patrolStop(sc)).toBe(Infinity);
  });

  it('lines up with moving traffic while there is still room to change lanes', () => {
    const rig = new Rig(1), police = rig.police;
    police['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 1);
    const unit = police['list'][0]!, cop = unit.car;
    const taxi = new Vehicle('traffic', 'taxi', 0);
    cop.angle = 0.04;
    cop.speed = 20;
    taxi.pos.set(0, 41);
    taxi.vel.set(0, 4);
    taxi.speed = 4;
    unit.mode = 'chase';
    unit.direct = true;
    unit.onRail = false;
    unit.want = 30;
    rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(taxi); };
    police['passing'].limitByLeader(unit, DT, rig.ctx);
    expect(unit.passing).toBeTrue();
    expect(unit.passAngle).toBeCloseTo(taxi.angle, 5);
  });

  for (const [clearance, closing] of [[0.08, 0], [-0.3, 0], [0.4, 0.5]] as const) {
    it(`checks body clearance ${clearance} m and inward motion ${closing} m/s without another traffic scan`, () => {
      const rig = new Rig(3), p = rig.police;
      rig.player.pos.set(0, 55);
      p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 3);
      const unit = p['list'][0]!, car = unit.car;
      car.angle = 0;
      car.speed = 7;
      car.vel.set(0, 7);
      const cars = [-1, 1].map(side => {
        const other = new Vehicle('traffic', 'sedan', 0);
        other.angle = 0;
        other.pos.set(side * (car.spec.wid + other.spec.wid + clearance) / 2, 16);
        other.vel.x = -side * closing;
        return other;
      });
      let scans = 0;
      rig.ctx.forEachVehicleInto = (_x, _z, out) => { scans++; out.push(...cars, rig.player); };
      p['deps'].city.collideBuildings = (pos, radius, normal) =>
        Math.abs(pos.x) + radius > 3.65 ? normal.set(-Math.sign(pos.x) || 1, 0) : null;
      for (let frame = 0; frame < 150; frame++) {
        unit.seenAge = 0;
        p['driver'].stepCop(unit, DT, rig.ctx, 3, car.pos.distanceTo(rig.player.pos));
        for (const other of cars) other.pos.addScaledVector(other.vel, DT);
      }
      expect(scans).toBe(150 + p.stats.reverses);
      if (clearance > 0 && !closing) {
        expect(p.stats.reverses).toBe(0);
        expect(car.pos.y).toBeGreaterThan(21);
      } else {
        expect(p.stats.reverses).toBe(2);
        expect(car.pos.y).toBeLessThan(11);
      }
    });
  }

  it('picks a free slot beside a stopped queue and its own line once clear', () => {
    const rig = new Rig(2);
    const police = rig.police['passing'] as unknown as { neighbors: Vehicle[]; freeLane(sc: object, ctx: PoliceContext, look: number, gap: number): number };
    const cop = new Vehicle('player', 'sedan', 0x222222, {} as never);
    const queued = new Vehicle('traffic', 'sedan', 0x444444, {} as never);
    cop.pos.set(0, 0); cop.angle = 0;
    queued.pos.set(0, 10); queued.angle = 0; queued.speed = 0;
    const sc = { car: cop, onRail: false, direct: false, offset: 0, passing: false, mode: 'chase' };
    police.neighbors.length = 0;
    police.neighbors.push(queued);
    expect(police.freeLane(sc, rig.ctx, 30, 5)).not.toBe(0);
    police.neighbors.length = 0;
    expect(police.freeLane(sc, rig.ctx, 30, 5)).toBe(0);
  });

  it('draws contact and steering separately for prediction, drift and shared last sighting', () => {
    const rig = new Rig(2);
    const lane = graphOf().paths.find(p => p.kind === 'lane' && p.length > 40)!;
    type Unit = { car: Vehicle; seenAge: number };
    const police = rig.police as unknown as {
      list: Unit[]; makeCop(x: number, z: number, path: typeof lane, at: number, seg: number, heat: number): void;
      driver: { stepCop(sc: Unit, dt: number, ctx: PoliceContext, heat: number, dist: number): void };
    };
    police.makeCop(lane.xs[0]!, lane.zs[0]!, lane, 0, 0, 2);
    const unit = police.list[0]!;
    unit.seenAge = 0;
    rig.player.pos.copy(unit.car.pos);
    rig.player.pos.y += 10;
    rig.player.vel.set(0, 10);
    const lines = jasmine.createSpyObj<SightLines>('lines', ['add']);
    const { x, y: z } = rig.player.pos;
    const draw = () => {
      lines.add.calls.reset();
      police.driver.stepCop(unit, DT, rig.ctx, 2, 10);
      rig.police.addSightLines(lines, x, z, 1.5);
      return lines.add.calls.allArgs();
    };
    const [sight, ahead] = draw();
    expect(sight!.slice(2)).toEqual([x, z, 1.5, 'sight']);
    expect(ahead![5]).toBe('prediction');
    expect(ahead![3]).toBeGreaterThan(z);
    rig.player.drifting = true;
    const [visible, following] = draw();
    expect(following!.slice(2)).toEqual([x, z, 1.5, 'following']);
    expect(following!.slice(0, 2)).not.toEqual(visible!.slice(0, 2));
    rig.police.report(x - 5, z - 7);
    unit.seenAge = Infinity;
    const [radio] = draw();
    expect(radio!.slice(2)).toEqual([x - 5, z - 7, 1.5, 'radio']);
  });

  it('tracks the current position during drift and spin, then resumes leading', () => {
    const rig = new Rig(2);
    const car = new Vehicle('police', 'interceptor', 0);
    const unit = { car, direct: true, onRail: false, mode: 'chase', passing: false, offset: 0, capScale: 1, cls: rig.police.classes.medium, trailPhase: 0, close: true };
    const police = rig.police['driver'] as unknown as {
      plan(sc: typeof unit, dt: number, ctx: PoliceContext, dist: number): void;
      aim: { x: number; z: number };
    };
    rig.player.pos.set(10, 20);
    rig.player.vel.set(4, 8);
    const aim = () => {
      police.plan(unit, DT, rig.ctx, 20);
      return { ...police.aim };
    };
    const predicted = aim();
    expect(predicted.x).toBeGreaterThan(10);
    expect(predicted.z).toBeGreaterThan(20);
    rig.player.drifting = true;
    expect(aim()).toEqual({ x: 10, z: 20 });
    rig.player.pos.set(11, 22);
    expect(aim()).toEqual({ x: 11, z: 22 });
    rig.player.drifting = false;
    rig.player.driftSpinT = 0.3;
    expect(aim()).toEqual({ x: 11, z: 22 });
    rig.player.driftSpinT = 0;
    expect(aim().x).toBeCloseTo(predicted.x + 1);
  });

  it('clears a stopped queue during direct pursuit with the player far beyond it', () => {
    const rig = new Rig(2);
    const car = new Vehicle('police', 'sedan', 0x222222);
    const queued = new Vehicle('traffic', 'sedan', 0x444444);
    car.pos.set(0, 0);
    car.angle = 0;
    car.speed = 8;
    queued.pos.set(0, 16);
    queued.angle = 0;
    const leader = new Vehicle('traffic', 'sedan', 0x444444);
    leader.pos.set(0, 24);
    leader.angle = 0;
    rig.player.pos.set(0, 65);
    rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(queued, leader, rig.player); };
    const sc = { car, onRail: false, direct: true, mode: 'chase', offset: 0, passing: false, passAngle: NaN, passLine: 0, capScale: 1, cls: rig.police.classes.medium, trailPhase: 0, close: true };
    const police = rig.police['driver'] as unknown as {
      plan(cop: typeof sc, dt: number, ctx: PoliceContext, dist: number): void;
      move(cop: typeof sc, dt: number): void;
    };
    let collided = false;
    for (let t = 0; t < 5; t += DT) {
      police.plan(sc, DT, rig.ctx, car.pos.distanceTo(rig.player.pos));
      police.move(sc, DT);
      for (const other of [queued, leader]) {
        collided ||= checkOBBCollision(car.pos, car.halfLen, car.spec.wid / 2, car.angle,
          other.pos, other.halfLen, other.spec.wid / 2, other.angle).collide;
      }
    }
    expect(car.pos.y).toBeGreaterThan(leader.pos.y + car.halfLen + leader.halfLen);
    expect(collided).toBeFalse();
    expect(sc.passing).toBeFalse();
  });

  const queueStarts = [0, 0.12, 0.24, 0.36, 0.50, 0.65, 0.8].map(angle => ({ angle, first: 5.45 }));
  queueStarts.push({ angle: 0.24, first: 5.1 });
  for (const { angle, first } of queueStarts) for (const side of [-1, 1]) {
    it(`backs out once and clears the queue at ${angle} rad, side ${side}, first car at ${first} m`, () => {
      const rig = new Rig(2), p = rig.police;
      p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 2);
      const unit = p['list'][0]!, cop = unit.car;
      cop.angle = -side * angle;
      cop.speed = 0;
      rig.player.pos.set(-side * 10, 45);
      const queue = [first, first + 5.5, first + 11].map(z => {
        const car = new Vehicle('traffic', 'taxi', 0);
        car.pos.set(0, z);
        return car;
      });
      rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(cop, ...queue, rig.player); };
      p['deps'].city.isOnRoad = x => x < 2;
      p['deps'].city.collideBuildings = (pos, r, n) =>
        pos.x * side < -2 + r ? n.set(side, 0) : null;
      let signedOffset = 0, contact = false;
      for (let tick = 0; tick < 900 && cop.pos.y < 23; tick++) {
        unit.seenAge = 0;
        p['driver'].stepCop(unit, DT, rig.ctx, 2, cop.pos.distanceTo(rig.player.pos));
        signedOffset = Math.max(signedOffset, cop.pos.x * side);
        contact ||= queue.some(car => checkOBBCollision(cop.pos, cop.halfLen, cop.spec.wid / 2, cop.angle,
          car.pos, car.halfLen, car.spec.wid / 2, car.angle).collide);
      }
      expect(cop.pos.y).toBeGreaterThan(22);
      expect(signedOffset).toBeGreaterThan(2.5);
      expect(contact).toBeFalse();
      expect(p.stats.reverses).toBe(1);
    });
  }

  it('releases the bus following cap when aligned with a clear passing lane', () => {
    const rig = new Rig(2);
    const car = new Vehicle('police', 'sedan', 0);
    car.pos.set(-3.3, 0);
    car.angle = 0;
    car.speed = 6;
    const bus = new Vehicle('traffic', 'bus', 0);
    bus.angle = 0;
    bus.pos.set(0, car.halfLen + bus.halfLen + 1);
    rig.player.pos.set(0, 65);
    rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(bus); };
    const unit = { car, mode: 'chase', direct: true, onRail: false, passing: true,
      passAngle: 0, passLine: 0, offset: 3.5, want: 0, capScale: 1, cls: rig.police.classes.medium, trailPhase: 0, close: true };
    const police = rig.police['driver'] as unknown as {
      plan(sc: typeof unit, dt: number, ctx: PoliceContext, dist: number): void;
      passing: { scan: { blocker: Vehicle | null; gap: number } };
    };
    police.plan(unit, DT, rig.ctx, car.pos.distanceTo(rig.player.pos));
    expect(police.passing.scan.blocker).toBe(bus);
    expect(police.passing.scan.gap).toBeCloseTo(0);
    expect(unit.passing).toBeTrue();
    expect(unit.want).toBeGreaterThan(car.speed);
    expect(unit.want).toBeLessThanOrEqual(rig.police.topCap);
  });

  for (const traffic of ['clear', 'oncoming', 'pulling out'] as const) {
    it('takes two pursuing cops past a stopped bus with the passing lane ' + traffic, () => {
      const rig = new Rig(2);
      const bus = new Vehicle('traffic', 'bus', 0);
      bus.pos.set(0, 26);
      bus.angle = 0;
      const civil = new Vehicle('traffic', 'sedan', 0);
      civil.pos.set(traffic === 'oncoming' ? -4 : 0, traffic === 'oncoming' ? 38 : 13);
      const squad = [0, -12].map(z => {
        const car = new Vehicle('police', 'interceptor', 0);
        car.pos.set(0, z);
        car.angle = 0;
        car.speed = 9;
        car.vel.set(0, car.speed);
        return { car, onRail: false, direct: true, mode: 'chase', offset: 0, passing: false,
          passAngle: NaN, passLine: 0, want: 0, capScale: 1, cls: rig.police.classes.medium, trailPhase: 0, close: true,
          threePoint: { active: false }, jamT: 0, support: 0, coverExit: -1 };
      });
      for (const unit of squad) (rig.police['states'] as Map<Vehicle, unknown>).set(unit.car, unit);
      const police = rig.police['driver'] as unknown as {
        plan(cop: typeof squad[number], dt: number, ctx: PoliceContext, dist: number): void;
        move(cop: typeof squad[number], dt: number): void;
        deps: { city: { collideBuildings(p: THREE.Vector2, r: number): number | null } };
      };
      police.deps.city.collideBuildings = (p, r) => p.x - r < -7 || p.x + r > 2 ? 0 : null;
      rig.player.pos.set(0, 65);
      const vehicles = [bus, ...squad.map(unit => unit.car)];
      if (traffic !== 'clear') vehicles.push(civil);
      rig.ctx.forEachVehicleInto = (_x, _z, out) => { out.push(...vehicles); };
      let contact = '', maxSpeed = 0, firstPass = Infinity;
      for (let t = 0; t < 12 && squad[1]!.car.pos.y < 36; t += DT) {
        if (traffic === 'oncoming') civil.vel.set(0, -12);
        if (traffic === 'pulling out') civil.vel.set(civil.pos.x > -4 ? -3 : 0, civil.pos.x > -4 ? 2 : 11);
        civil.angle = Math.atan2(civil.vel.x, civil.vel.y);
        civil.speed = civil.vel.length();
        civil.pos.addScaledVector(civil.vel, DT);
        for (const unit of squad) {
          const c = unit.car;
          police.plan(unit, DT, rig.ctx, c.pos.distanceTo(rig.player.pos));
          police.move(unit, DT);
          if (unit.passing) firstPass = Math.min(firstPass, t);
          maxSpeed = Math.max(maxSpeed, c.speed);
          for (const v of vehicles) {
            if (v !== c && checkOBBCollision(c.pos, c.halfLen, c.spec.wid / 2, c.angle,
              v.pos, v.halfLen, v.spec.wid / 2, v.angle).collide && !contact) contact = v.role + ' ' + v.type + ' at ' + t;
          }
        }
      }
      expect(contact).toBe('');
      if (traffic === 'clear') {
        expect(firstPass).toBe(0);
      } else {
        expect(firstPass).toBeGreaterThan(0);
      }
      expect(Math.min(...squad.map(unit => unit.car.pos.y))).toBeGreaterThan(35);
      expect(maxSpeed).toBeLessThanOrEqual(rig.police.topCap);
    });
  }

  describe('freeLane', () => {
    let rig: Rig;
    let sc: {
      car: Vehicle; onRail: false; direct: boolean; offset: number; passing: boolean; passAngle: number; passLine: number; mode: 'chase';
    };
    let police: {
      neighbors: Vehicle[]; freeLane(cop: typeof sc, ctx: PoliceContext, look: number, gap: number): number;
    };

    beforeEach(() => {
      rig = new Rig(2);
      const car = new Vehicle('player', 'sedan', 0x222222);
      car.pos.set(0, 0);
      car.angle = 0;
      sc = { car, onRail: false, direct: false, offset: 0, passing: false, passAngle: NaN, passLine: 0, mode: 'chase' };
      police = rig.police['passing'] as unknown as typeof police;
    });

    function neighbor(x: number, z: number, speed = 0): Vehicle {
      const car = new Vehicle('traffic', 'sedan', 0x444444);
      car.pos.set(x, z);
      car.angle = speed < 0 ? Math.PI : 0;
      car.speed = Math.abs(speed);
      car.vel.set(0, speed);
      police.neighbors.push(car);
      return car;
    }

    function sidewalkRightOf(x: number): void {
      (rig.police as unknown as { deps: { city: { isOnRoad: (px: number) => boolean } } }).deps.city.isOnRoad = (px: number) => px < x;
    }

    it('centers between queues and abandons the corridor when traffic closes it', () => {
      neighbor(-0.6, 12);
      const far = neighbor(5.4, 12);
      const center = police.freeLane(sc, rig.ctx, 30, 6);
      expect(center).toBeCloseTo(-2.4);
      sc.offset = center;
      sc.passing = true;
      rig.police['deps'].city.collideBuildings = (p, radius) => p.x + radius > 7 ? p : null;
      far.vel.x = -5;
      expect(police.freeLane(sc, rig.ctx, 30, 6)).toBeGreaterThan(0);
    });

    it('takes the shorter opening across the center line in pursuit', () => {
      neighbor(0.45, 10);
      expect(police.freeLane(sc, rig.ctx, 30, 5)).toBeGreaterThan(0);
    });

    it('prefers the free oncoming side over the sidewalk', () => {
      sidewalkRightOf(2);
      neighbor(0, 10);
      expect(police.freeLane(sc, rig.ctx, 30, 5)).toBeGreaterThan(0);
    });

    it('takes the sidewalk on the right when oncoming traffic blocks the left', () => {
      sidewalkRightOf(2);
      neighbor(-1.2, 10);
      neighbor(-5, 15, -12);
      const offset = police.freeLane(sc, rig.ctx, 30, 5);
      expect(offset).toBeLessThan(0);
      expect(offset).toBeGreaterThanOrEqual(-5);
    });

    it('keeps an offset while passing a car alongside in its own line', () => {
      sc.passing = true;
      sc.passAngle = 0;
      sc.offset = 3;
      sc.car.pos.x = -sc.offset;
      neighbor(0, 0);
      expect(police.freeLane(sc, rig.ctx, 30, 5)).not.toBe(0);
    });

    it('ignores the player straight ahead in direct pursuit', () => {
      sc.direct = true;
      rig.player.pos.set(0, 10);
      rig.player.angle = 0;
      police.neighbors.push(rig.player);
      expect(police.freeLane(sc, rig.ctx, 30, 5)).toBe(0);
    });

    it('ignores a car behind the rear clearance plus both half lengths', () => {
      const car = neighbor(0, 0);
      car.pos.y = -(2.1 + sc.car.halfLen + car.halfLen);
      expect(police.freeLane(sc, rig.ctx, 30, 5)).toBe(0);
    });
  });

  it('keeps the patrol count at heat 0', () => {
    const rig = new Rig(0);
    let peak = 0;
    rig.run(60, false, () => { peak = Math.max(peak, rig.cops.length); });
    expect(peak).toBe(CONFIG.COP_PATROL_UNITS);
    expect(rig.police.leadState).toBe('patrol');
    for (const car of rig.cops) expect(car.spec).toEqual({ ...CONFIG.VEHICLES.interceptor, ...COP_CLASSES.medium.spec });
  });

  it('fills the wanted count at heat 3 and never exceeds it', () => {
    const rig = new Rig(3);
    let peak = 0;
    rig.run(60, true, () => { peak = Math.max(peak, rig.cops.length); });
    expect(peak).toBe(Math.floor(3 * 1.9));
    expect(rig.police.leadState).toBe('chase');
  });

  it('returns far cops to the pool and reuses them', () => {
    const rig = new Rig(3);
    rig.run(40, false);
    const before = rig.cops.length;
    const pooled = rig.pool.length, gone = rig.police.stats.despawned;
    expect(before).toBeGreaterThan(0);
    const home = rig.player.pos.clone();
    rig.player.pos.x += FAR_M;
    rig.run(1, false);
    expect(rig.cops.length).toBe(0);
    expect(rig.pool.length).toBe(pooled + before);
    expect(rig.pool.every(c => !c.mesh.visible)).toBeTrue();
    expect(rig.police.stats.despawned - gone).toBe(before);
    const stocked = rig.pool.length;
    rig.player.pos.copy(home);
    rig.run(30, false);
    expect(rig.cops.length).toBeGreaterThan(0);
    expect(rig.pool.length).toBeLessThan(stocked);
  });

  it('reuses pooled cops only within their own class', () => {
    const rig = new Rig(3);
    rig.run(40, false);
    const home = rig.player.pos.clone();
    rig.player.pos.x += FAR_M;
    rig.run(1, false);
    const stocked = rig.pool.length;
    expect(stocked).toBeGreaterThan(0);
    expect(rig.pool.every(c => c.type === 'interceptor')).toBeTrue();
    rig.roll = 0.999;
    rig.player.pos.copy(home);
    rig.run(30, false);
    expect(rig.cops.length).toBeGreaterThan(0);
    expect(rig.cops.every(c => c.type === 'interceptor-c5')).toBeTrue();
    expect(rig.pool.length).toBe(stocked);
    expect(rig.pool.every(c => !c.mesh.visible)).toBeTrue();
  });

  it('caps each class by the player top speed and by its own top speed', () => {
    const rig = new Rig(3);
    for (const cls of Object.values(rig.police.classes)) {
      const car = new Vehicle('police', cls.type, 0, { customSpec: cls.pursuitSpec });
      const unit = { car, capScale: cls.capMax };
      for (const top of [0, 20, PLAYER_TOP, 50, 90]) {
        rig.police['navigation'].playerTop = top;
        const own = cls.pursuitSpec.maxSpeed;
        expect(rig.police['navigation'].chaseCap(unit as never)).toBeCloseTo(top > 0 ? Math.min(own, top * cls.capMax) : own, 6);
      }
    }
    rig.police['navigation'].playerTop = PLAYER_TOP;
    const [heavy, fast] = [rig.police.classes.heavy, rig.police.classes.fast];
    const capOf = (cls: typeof heavy): number => rig.police['navigation'].chaseCap({ car: new Vehicle('police', cls.type, 0, { customSpec: cls.pursuitSpec }), capScale: cls.capMax } as never);
    expect(capOf(heavy)).toBeLessThan(PLAYER_TOP);
    expect(capOf(fast)).toBeGreaterThan(PLAYER_TOP);
  });

  it('replaces a destroyed cop', () => {
    const rig = new Rig(3);
    rig.run(40, false);
    const wanted = rig.cops.length;
    rig.cops[0]!.alive = false;
    rig.run(DT, false);
    expect(rig.police.stats.destroyed).toBe(1);
    expect(rig.cops.length).toBe(wanted - 1);
    let restored = false;
    rig.run(CONFIG.COP_RESPAWN + 20, false, () => { restored ||= rig.cops.length === wanted; });
    expect(restored).toBeTrue();
  });

  it('goes cold after the memory and search time with nobody watching', () => {
    const rig = new Rig(2, false);
    rig.run(CONFIG.COP_MEMORY + CONFIG.COP_SEARCH_TIME + 1, false);
    expect(rig.cops.length).toBe(0);
    expect(rig.police.trailCold()).toBeTrue();
    expect(rig.police.leadState).toBeNull();
    rig.police.report(0, 0);
    expect(rig.police.trailCold()).toBeFalse();
  });

  it('chases a moving player for a minute without a NaN', () => {
    const rig = new Rig(3);
    let nan = 0;
    rig.run(60, true, () => {
      for (const c of rig.cops) if (!Number.isFinite(c.pos.x + c.pos.y + c.speed + c.angle)) nan++;
    });
    expect(nan).toBe(0);
    expect(rig.police.stats.spawned).toBeGreaterThan(0);
  });

  it('keeps patrolling through corners without circling a single segment', () => {
    Math.random = mulberry32(12345);
    const graph = graphOf();
    const rig = new Rig(0, false);
    const police = rig.police as unknown as {
      makeCop(x: number, z: number, lane: StreetLaneGraph['paths'][number], s: number, seg: number, heat: number): void;
      list: { path: number }[];
    };
    for (const lane of graph.paths.filter(p => p.kind === 'lane').slice(0, 12)) {
      police.makeCop(lane.xs[0]!, lane.zs[0]!, lane, 0, 0, 0);
      const cop = rig.cops[0]!;
      cop.speed = lane.speedLimit;
      rig.player.pos.copy(cop.pos);
      let path = lane.id, entryAngle = cop.angle, maxTurn = 0;
      rig.run(30, false, () => {
        rig.player.pos.copy(cop.pos);
        const current = police.list[0]!.path;
        if (path !== current) {
          path = current;
          entryAngle = cop.angle;
        }
        maxTurn = Math.max(maxTurn, Math.abs(cop.angle - entryAngle));
      });
      expect(maxTurn).withContext('patrol from lane ' + lane.id).toBeLessThan(3 * Math.PI);
      rig.police.clear();
    }
  });

  it('caps pursuit speed relative to the player top speed', () => {
    const rig = new Rig(1);
    rig.ctx.playerBaseTop = 15;
    let peak = 0;
    rig.run(40, true, () => { for (const c of rig.cops) peak = Math.max(peak, c.speed); });
    expect(peak).toBeGreaterThan(GHOST_SPEED);
    expect(peak).toBeLessThanOrEqual(15 * CONFIG.COP_CHASE_SPEED_MAX + 0.5);
    const unit = rig.police['list'][0]!;
    rig.ctx.playerBaseTop = 200;
    rig.police.update(DT, rig.ctx);
    expect(rig.police['navigation'].chaseCap(unit)).toBe(rig.police.topCap);
    rig.ctx.playerBaseTop = 0;
    rig.police.update(DT, rig.ctx);
    expect(rig.police['navigation'].chaseCap(unit)).toBe(rig.police.topCap);
  });

  it('spawns pursuit cops outside the forward cone of a moving player', () => {
    const rig = new Rig(3);
    let seen = 0, spawns = 0;
    rig.run(60, true, () => {
      if (rig.police.stats.spawned === seen) return;
      seen = rig.police.stats.spawned;
      spawns++;
      const cop = rig.cops[rig.cops.length - 1]!;
      const dx = cop.pos.x - rig.player.pos.x, dz = cop.pos.y - rig.player.pos.y;
      const d = Math.hypot(dx, dz);
      const ahead = (dx * rig.player.vel.x + dz * rig.player.vel.y) / (d * GHOST_SPEED);
      expect(ahead > CONFIG.COP_SPAWN_AHEAD_COS && d < CONFIG.COP_SPAWN_AHEAD_FAR).toBeFalse();
    });
    expect(spawns).toBeGreaterThan(0);
  });

  it('brings pursuit cops in rolling, and patrols from a stop', () => {
    for (const [heat, rolling] of [[3, true], [0.5, false]] as const) {
      const rig = new Rig(heat);
      let seen = 0;
      rig.run(30, true, () => {
        if (rig.police.stats.spawned === seen) return;
        seen = rig.police.stats.spawned;
        expect(rig.cops.at(-1)!.speed > 5).withContext(`heat ${heat}`).toBe(rolling);
      });
      expect(seen).toBeGreaterThan(0);
    }
  });

  it('keeps at most two pursuit cops within the close radius behind the player at max heat', () => {
    const rig = new Rig(5, false);
    const g = graphOf();
    const lane = g.paths.find(p => p.kind === 'lane' && !p.deadBound && p.length >= 160)!;
    rig['path'] = lane.id;
    rig['s'] = 120;
    rig['place'](0);
    const fx = Math.sin(rig.player.angle), fz = Math.cos(rig.player.angle);
    let k = 0;
    for (const d of [15, 25, 35, 50]) {
      const s = 120 - d;
      while (k < lane.xs.length - 2 && lane.cum[k + 1]! < s) k++;
      rig.police['makeCop'](rig.player.pos.x - fx * d, rig.player.pos.y - fz * d, lane, s, k, 5);
    }
    let worst = 0;
    let elapsed = 0;
    rig.run(30, true, () => {
      elapsed += DT;
      if (elapsed < 5) return;
      let close = 0;
      for (const c of rig.cops) {
        const dx = c.pos.x - rig.player.pos.x, dz = c.pos.y - rig.player.pos.y;
        if (dx * fx + dz * fz < 0 && Math.hypot(dx, dz) <= CONFIG.COP_CLOSE_M) close++;
      }
      worst = Math.max(worst, close);
    });
    expect(worst).toBeLessThanOrEqual(CONFIG.COP_CLOSE_UNITS);
  });
});

describe('street pursuit maneuvers', () => {
  function approach(rhino = false) {
    const rig = new Rig(4);
    const police = rig.police;
    rig.player.pos.set(0, 0);
    rig.player.angle = 0;
    rig.player.speed = 22;
    rig.player.vel.set(0, 22);
    rig.roll = rhino ? 0.6 : 0;
    police['makeCop'](0, rhino ? 50 : 18, graphOf().paths[0]!, 0, 0, 4);
    const unit = police['list'][0]!;
    unit.mode = 'chase';
    unit.seenAge = 0;
    unit.car.angle = rhino ? Math.PI : 0;
    unit.car.speed = 20;
    unit.car.vel.set(0, rhino ? -20 : 20);
    const driver = police['driver'];
    const update = (dt: number, busy = false) => driver.interception.update(dt, police['list'], rig.ctx, busy);
    return { rig, unit, driver, update };
  }

  it('warns before braking, then yields to navigation when sight is lost', () => {
    const { rig, unit, driver, update } = approach();
    update(DT);
    expect(unit.warnHorn).toBeTrue();
    driver.stepCop(unit, DT, rig.ctx, 4, 18);
    expect(driver.interception.unit === unit).toBeTrue();
    expect(driver['controls'].brake).toBe(0);
    update(0.6);
    driver.stepCop(unit, DT, rig.ctx, 4, 18);
    expect(driver['controls'].brake).toBeGreaterThan(0);
    expect(unit.turnSide).toBeFalsy();
    unit.seenAge = 1;
    update(DT);
    expect(driver.interception.unit).toBeUndefined();
  });

  it('reserves one front unit through the real chase loop and keeps charging after a bend releases it', () => {
    const { rig, driver, unit } = approach(true);
    rig.police['spawnTimer'] = 20;
    rig.run(0.3, false);
    expect(driver.interception.unit === unit).toBeTrue();
    expect(unit.car.speed).toBeGreaterThan(20);
    rig.player.roadCurv = 0.05;
    rig.run(0.1, false);
    expect(driver.interception.unit).toBeUndefined();
    expect(unit.want).toBeGreaterThan(20);
  });

  it('cancels the brake check when the forward path leaves the road', () => {
    const { rig, unit, driver, update } = approach();
    unit.rearYield = true;
    unit.rearTime = 0.1;
    rig.police['deps'].city.isOnRoad = (_, z) => z < 22;
    update(DT);
    expect(driver.interception.unit === unit).toBeTrue();
    driver.stepCop(unit, DT, rig.ctx, 4, 18);
    expect(driver.interception.unit).toBeUndefined();
  });

  it('locks the SWAT heading and cancels on a nearby hazard with a cooldown', () => {
    const { rig, unit, driver, update } = approach(true);
    const aim = { x: 0, z: 0 };
    update(DT);
    expect(driver.interception.unit === unit).toBeTrue();
    update(0.5);
    driver.interception.plan(unit, rig.player, aim);
    const x = aim.x;
    rig.player.pos.x += 3;
    driver.interception.plan(unit, rig.player, aim);
    expect(aim.x).toBeCloseTo(x);
    update(DT, true);
    update(1);
    expect(driver.interception.unit).toBeUndefined();
  });

  it('does not interrupt a turnaround or an unstable player', () => {
    const { rig, unit, driver, update } = approach();
    unit.turnSide = 1;
    update(DT);
    expect(driver.interception.unit).toBeUndefined();
    unit.turnSide = 0;
    rig.player.flatTires = 1;
    update(1);
    expect(driver.interception.unit).toBeUndefined();
  });

  function road(heat: number, hidden = true) {
    const rig = new Rig(heat, hidden);
    const g = graphOf(), car = rig.player;
    const lane = g.paths.find(p => p.kind === 'lane' && !p.level && !p.ring && p.length > 100)!;
    const k = lane.cum.findIndex(s => s > lane.length / 2) - 1;
    const d = lane.length / 2 - lane.cum[k]! - 62;
    car.pos.set(lane.xs[k]! + d * lane.fx[k]!, lane.zs[k]! + d * lane.fz[k]!);
    car.angle = Math.atan2(lane.fx[k]!, lane.fz[k]!);
    car.speed = 13;
    const block = rig.police['roadblock'];
    const tick = (dt: number, observed = true, busy = false) => block.update(dt, rig.ctx, g, observed, busy);
    const cross = (side: number, along: number) => {
      const root = block['view']!.root;
      car.angle = root.rotation.y;
      const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
      car.pos.set(root.position.x + side * fz + along * fx, root.position.z - side * fx + along * fz);
      tick(DT);
    };
    return { rig, car, block, tick, cross };
  }

  it('gives faster cars more warning and leaves the adjacent lane open', () => {
    expect(blockDistance(45)).toBeGreaterThan(blockDistance(14));
    const { car, tick, cross } = road(4);
    tick(4);
    cross(3.4, -4);
    cross(3.4, 4);
    expect(car.flatTires).toBe(0);
  });

  it('only deploys outside view with fresh sight and a free approach', () => {
    const visible = road(3, false);
    visible.tick(4);
    expect(visible.block['view']).toBeUndefined();
    const { tick, block, rig } = road(3);
    tick(4, false);
    tick(1, true, true);
    expect(block['view']).toBeUndefined();
    rig.police['deps'].city.isOnRoad = () => false;
    tick(1);
    expect(block['view']).toBeUndefined();
  });

  it('breaks panels independently and clears the scene on reset', () => {
    const { car, block, tick, cross } = road(3);
    tick(4);
    cross(1.8, 0);
    expect(block.close).toBeTrue();
    expect(block['view']!.panels.filter(p => p.visible).length).toBe(1);
    cross(1.8, 0);
    expect(car.speed).toBeCloseTo(13 * 0.8);
    block.reset();
    expect(block['view']!.root.parent).toBeNull();
  });

  it('sweeps individual wheels across the strip and heals the steering bias', () => {
    const { car, tick, cross } = road(4);
    tick(4);
    cross(1.75, -4);
    cross(1.75, 0);
    expect(car.flatTires).toBe(1);
    cross(1.75, 4);
    expect(car.flatTires).toBe(2);
    expect(car.tirePull).toBeLessThan(0);
    cross(1.75, -4);
    expect(car.flatTires).toBe(2);
    car.flatTires = 0;
    expect(car.tirePull).toBe(0);
  });
});

describe('street pursuit coordination', () => {
  function convoy() {
    const rig = new Rig(3, false);
    rig.player.pos.set(0, 0);
    rig.player.angle = 0;
    for (let i = 0; i < 5; i++) {
      rig.police['makeCop'](0, -12 - 10 * i, graphOf().paths[0]!, 0, 0, 3);
      rig.cops[i]!.angle = 0;
    }
    rig.ctx.forEachVehicleInto = (_x, _z, out) => out.push(...rig.cops, rig.player);
    return rig;
  }

  it('opens both flanks without backing up and staggers the restart', () => {
    const rig = convoy();
    rig.run(8, false);
    expect(rig.police.stats.reverses).toBe(0);
    expect(rig.cops[1]!.pos.x * rig.cops[2]!.pos.x).toBeLessThan(-4);
    expect(rig.cops[4]!.pos.y).toBeLessThan(rig.cops[3]!.pos.y - 5);
    rig.player.speed = 7;
    rig.player.vel.set(0, 7);
    const move = () => { rig.player.pos.y += 7 * DT; };
    rig.run(0.2, false, move);
    expect(rig.cops[0]!.speed).toBeGreaterThan(1);
    expect(rig.cops[4]!.speed).toBeLessThan(0.4);
    rig.run(1, false, move);
    expect(rig.cops.every(c => c.speed > 1)).toBeTrue();
  });

  it('squeezes past a sedan when the normal passing line hits a wall', () => {
    const rig = new Rig(3, false), p = rig.police;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 3);
    const unit = p['list'][0]!, car = unit.car;
    car.angle = 0;
    rig.player.pos.set(0, 55);
    rig.player.angle = 0;
    const sedan = new Vehicle('traffic', 'sedan', 0);
    sedan.pos.set(0, 15);
    sedan.angle = 0;
    rig.ctx.forEachVehicleInto = (_x, _z, out) => out.push(sedan, rig.player);
    const wall = 4.4;
    p['deps'].city.collideBuildings = (pos, r, n) => Math.abs(pos.x) + r > wall ? n.set(-Math.sign(pos.x), 0) : null;
    let clearance = Infinity, squeezed = false;
    rig.run(6, false, () => {
      squeezed ||= unit.squeezing && unit.passing;
      const side = Math.abs(Math.cos(car.angle)) * car.spec.wid / 2 + Math.abs(Math.sin(car.angle)) * car.halfLen;
      clearance = Math.min(clearance, wall - Math.abs(car.pos.x) - side);
      if (Math.abs(car.pos.y - sedan.pos.y) < car.halfLen + sedan.halfLen) {
        clearance = Math.min(clearance, Math.abs(car.pos.x) - side - sedan.spec.wid / 2);
      }
    });
    expect(squeezed).toBeTrue();
    expect(clearance).toBeGreaterThan(0);
    expect(car.pos.y).toBeGreaterThan(22);
    expect(p.stats.reverses).toBe(0);
  });

  it('lets SWAT open a narrow passage but never pushes into a teammate', () => {
    const rig = new Rig(4), p = rig.police;
    rig.roll = 0.6;
    p['makeCop'](0, 0, graphOf().paths[0]!, 0, 0, 4);
    const unit = p['list'][0]!, car = unit.car;
    car.angle = 0;
    car.pursuing = true;
    unit.onRail = false;
    unit.direct = true;
    rig.player.pos.set(0, 50);
    const sedan = new Vehicle('traffic', 'sedan', 0);
    sedan.pos.set(0, 9);
    const traffic = [sedan];
    rig.ctx.forEachVehicleInto = (_x, _z, out) => out.push(...traffic);
    p['deps'].city.collideBuildings = (pos, r, n) => Math.abs(pos.x) + r > 2 ? n.set(-Math.sign(pos.x), 0) : null;
    p['driver']['plan'](unit, DT, rig.ctx, 50);
    expect(car.type).toBe('swat');
    expect(policeShove(car, sedan, 1)).toBeTrue();
    const teammate = new Vehicle('police', 'interceptor', 0);
    teammate.pos.set(0, 15);
    traffic.push(teammate);
    p['driver']['plan'](unit, DT, rig.ctx, 50);
    expect(policeShove(car, sedan, 1)).toBeFalse();
  });

  it('waits behind a teammate on a narrow street without repeatedly reversing', () => {
    const rig = convoy();
    const city = rig.police['deps'].city;
    city.isOnRoad = x => Math.abs(x) < 2;
    city.collideBuildings = (pos, r, n) => Math.abs(pos.x) + r > 2 ? n.set(-Math.sign(pos.x), 0) : null;
    rig.run(8, false);
    expect(rig.police.stats.reverses).toBe(0);
    expect(rig.cops.every(c => Math.abs(c.pos.x) < 1)).toBeTrue();
    expect(rig.cops[0]!.pos.y).toBeGreaterThan(-8);
  });

  it('drops the formation when the target disappears or the road bends', () => {
    const rig = convoy();
    rig.run(0.4, false);
    const list = rig.police['list'];
    expect(list.filter(c => c.wing).length).toBe(2);
    rig.player.roadCurv = 0.1;
    rig.run(DT, false);
    expect(list.every(c => !c.support)).toBeTrue();
    rig.player.roadCurv = 0;
    rig.ctx.hidden = true;
    rig.run(0.4, false);
    expect(list.every(c => !c.wing)).toBeTrue();
  });

  it('moves the target along the observed lane without rebuilding the route', () => {
    const rig = new Rig(3), nav = rig.police['navigation'];
    const path = graphOf().paths.find(p => p.kind === 'lane' && p.length > 100 && !p.level)!;
    const k = path.cum.findIndex(d => d > 40) - 1;
    const x = path.xs[k]! + (40 - path.cum[k]!) * path.fx[k]!;
    const z = path.zs[k]! + (40 - path.cum[k]!) * path.fz[k]!;
    rig.police.sense.report(x, z);
    rig.police.sense.observedVelocity.set(path.fx[k]! * 20, path.fz[k]! * 20);
    nav.route(1, 3);
    nav.field.pump(Infinity);
    const seq = nav.field.seq;
    expect(nav.field.target).toBe(path.id);
    expect(nav.field.targetS).toBeCloseTo(54);
    rig.police.sense.anchorAge = 1;
    nav.route(1, 3);
    expect(nav.field.seq).toBe(seq);
    expect(nav.field.pending).toBeFalse();
    expect(nav.field.targetS).toBeCloseTo(40);
  });
});
