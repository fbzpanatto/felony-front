import { copCap } from '../../../models/escalation';
import { Vehicle } from '../../../models/vehicle';
import { TrafficForecast } from '../../traffic/street/traffic-forecast';
import { finish } from '../../traffic/street/lane-graph';
import type { PoliceContext } from '../model';
import { StreetContainment } from './street-containment';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { StreetPassing } from './street-passing';
import type { StreetPoliceDeps } from './street-police-deps';
import { StreetReturnPlanner } from './street-return-planner';
import { StreetSense } from './street-sense';
import { StreetTurnaround } from './street-turnaround';
import { StreetWallSight } from './street-wall-sight';

describe('team pursuit decisions', () => {
  function setup(solo = false, type: 'interceptor' | 'interceptor-c5' = 'interceptor') {
    const sc = new StreetCop();
    sc.car = new Vehicle('police', type, 0);
    sc.car.speed = 22;
    sc.car.angle = 0;
    sc.onRail = true;
    sc.mode = 'chase';
    sc.seenAge = 0;
    sc.want = sc.desire = 32;
    const lane = finish({kind:'lane', edgeId:'main', junction:-1, rank:1, speedCap:40, ring:null,
      xs:[0,0], zs:[0,120], tx:[0,0], tz:[1,1]}, 0, [])!;
    const nav = {paths:[lane],solo,field:{target:0},interceptPath:1,chaseCap:(sc: StreetCop) => sc.car.spec.maxSpeed} as unknown as StreetNavigation;
    const lead = new Vehicle('traffic','sedan',0);
    lead.pos.set(0,51);
    lead.angle = 0;
    lead.speed = 8;
    lead.vel.set(0,8);
    const player = new Vehicle('player','sedan',0);
    player.pos.set(0,-25);
    player.vel.set(0,-18);
    const ctx: PoliceContext = {player, playerBaseTop:40, time:1, heat:5,
      forEachVehicleInto: (_x,_z,out) => out.push(lead)};
    const city = {isOnRoad: () => true, collideBuildings: () => null, collideSignals: () => null};
    const walls = new StreetWallSight(city);
    const states = new Map<Vehicle,StreetCop>();
    const passing = new StreetPassing({city} as unknown as StreetPoliceDeps, states, walls, nav, {x:0,z:12});
    const drive = () => passing.limitByLeader(sc, 1/60, ctx, passing.observe(sc, ctx), true);
    return {sc,lead,ctx,nav,walls,drive,city,states};
  }

  it('caps mobile pursuit units even in late waves', () => {
    for (const wave of [1, 5, 13, 50]) expect(copCap(wave)).toBe(8);
  });

  it('starts moving aside before braking and rejects a gap with no exit', () => {
    for (const type of ['interceptor', 'interceptor-c5'] as const) for (const blocked of [false, true]) {
      const {sc,drive,walls} = setup(false, type);
      spyOn(walls, 'blocked').and.callFake((_car,_x,z) => blocked && z > 35);
      drive();
      expect(sc.passing).toBe(!blocked);
      expect(sc.car.speed).toBe(22);
    }
  });

  it('keeps the C5 on its approach line before a bend', () => {
    const {sc,drive,walls} = setup(false, 'interceptor-c5');
    sc.bendDistance = 28;
    spyOn(walls, 'blocked').and.returnValue(false);
    drive();
    expect(sc.passing).toBeFalse();
  });

  it('takes the open side of a crashed cruiser and brakes if both sides are blocked', () => {
    for (const blocked of [false,true]) for (const corner of [false,true]) {
      const {sc,ctx,states,walls,drive} = setup();
      const front = new StreetCop();
      front.car = new Vehicle('police','interceptor',0);
      front.car.pos.set(0,18);
      front.car.angle = 0;
      front.car.speed = 9;
      front.car.vel.set(0,9);
      front.car.softContact(14);
      front.mode = 'chase';
      front.support = 1;
      sc.support = 2;
      sc.cornering = corner;
      states.set(front.car,front);
      ctx.forEachVehicleInto = (_x,_z,out) => out.push(front.car);
      spyOn(walls,'blocked').and.callFake((_car,x) => x < 0 || blocked);
      drive();
      expect(sc.passing).toBe(!blocked && !corner);
      if (blocked || corner) expect(sc.want).toBeLessThan(sc.car.speed);
    }
  });

  it('leaves clearance for a car drifting back across its planned line', () => {
    for (const drift of [0, 3]) {
      const {sc,drive,walls,lead,ctx,nav} = setup();
      const route = new TrafficForecast();
      route.update(lead, {path:0,seg:0,s:lead.pos.y,next:-1,red:false}, nav.paths, ctx.time);
      ctx.traffic = {list: () => [lead], extractCar: () => undefined, forecast: () => route};
      lead.vel.x = drift;
      spyOn(walls, 'blocked').and.callFake((_car,x) => x < -0.1 || x > 3.6);
      drive();
      expect(sc.passing).toBe(!drift);
    }
  });

  it('returns control to navigation only with clearance and a receding leader', () => {
    for (const solo of [false, true]) for (const wall of [false, true]) {
      const {sc,drive,walls,lead} = setup(solo);
      sc.queueRecovery = true;
      sc.onRail = false;
      sc.passAngle = 0;
      sc.car.speed = sc.want = 5;
      sc.rebindT = 0.2;
      lead.pos.y = 21;
      spyOn(walls, 'clearPath').and.returnValue(!wall);
      drive();
      expect(sc.queueRecovery).toBe(solo || wall);
      expect(sc.rebindT).toBe(solo || wall ? 0.2 : 0);
      expect(sc.car.speed).toBe(5);
    }
  });

  it('uses the tight paved line only when the far end stays open', () => {
    for (const blocked of [false,true]) {
      const {sc,lead,drive,walls} = setup();
      sc.car.speed = 5;
      lead.pos.y = 17;
      lead.speed = 0;
      lead.vel.set(0,0);
      const limit = (sc.car.spec.wid + lead.spec.wid) / 2 + 0.4;
      spyOn(walls, 'blocked').and.callFake((_car,x,z) => Math.abs(x) > limit || (blocked && z > 18));
      drive();
      expect(sc.squeezing).toBe(!blocked);
      expect(sc.passing).toBe(!blocked);
      if (!blocked) expect(sc.want).toBeLessThanOrEqual(5);
    }
  });

  it('slows for an opening between walls and turns only once the actual car fits', () => {
    const {sc,ctx,nav} = setup();
    const city = {
      collideBuildings: (pos: Vehicle['pos'], radius: number) =>
        pos.y < 8 && Math.abs(pos.x) + radius > 2 ? pos : null,
      collideSignals: () => null,
    };
    const planner = new StreetReturnPlanner(new StreetTurnaround(city), new StreetSense({} as never),
      new StreetContainment(), new StreetWallSight(city), []);
    sc.car.speed = 5;
    sc.rearTime = 1;
    planner.pickTurnaround(sc, 0.2, ctx, nav);
    expect(sc.turnSide).toBe(0);
    expect(sc.openingS).toBeGreaterThanOrEqual(5);
    sc.s = sc.car.pos.y = sc.openingS;
    expect(planner.approachLimit(sc)).toBeLessThan(5);
    planner.pickTurnaround(sc, 0.2, ctx, nav);
    expect(sc.turnSide).not.toBe(0);
    expect(sc.openingPath).toBe(-1);
  });

  it('previews a wider stretch without moving the car or committing to a blocked turn', () => {
    for (const solo of [false,true]) {
      const {sc,ctx,nav,walls,city} = setup(solo);
      const turn = new StreetTurnaround(city);
      const planner = new StreetReturnPlanner(turn, new StreetSense({} as never), new StreetContainment(), walls, []);
      sc.car.speed = 8;
      sc.rearTime = 1;
      spyOn(turn,'clear').and.callFake((_c,_n,_side,_angle,origin) => !!origin && origin.pos.y >= 10);
      spyOn(turn,'threePointClear').and.returnValue(false);
      planner.pickTurnaround(sc, 0.2, ctx, nav);
      expect(sc.openingPath).toBe(solo ? -1 : 0);
      expect(sc.car.pos.length()).toBe(0);
      sc.s = 9;
      sc.car.pos.y = 9;
      expect(planner.approachLimit(sc)).toBe(solo ? 13 : 4);
      planner.pickTurnaround(sc, 0.2, ctx, nav);
      expect(sc.turnSide).toBe(0);
      ctx.player.pos.y = 25;
      planner.trackRearContact(sc, 0.1, ctx);
      expect(sc.rearTime).toBe(0);
      expect(sc.openingPath).toBe(-1);
    }
  });
});
