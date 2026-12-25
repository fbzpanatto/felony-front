import { curveLookahead } from '../../../models/curve-lookahead';
import { alongsideTraffic, openRacingLine } from './bend-pass';
import { Vehicle } from '../../../models/vehicle';
import type { StreetPath } from '../../traffic/street/lane-graph';
import type { PoliceContext } from '../model';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { StreetPassing } from './street-passing';
import type { StreetPoliceDeps } from './street-police-deps';
import { StreetWallSight } from './street-wall-sight';

describe('police traffic on bends', () => {
  function setup(solo = true) {
    const path = { kind: 'lane', length: 100, xs: [0,0,8], zs: [0,12,99.6], cum: [0,12,100],
      fx: [0,0.091], fz: [1,0.996], angle: [0,0.091,0.091], ys: [0,0,0] } as unknown as StreetPath;
    const sc = new StreetCop();
    sc.car = new Vehicle('police','interceptor',0);
    sc.car.angle = 0;
    sc.car.speed = 18;
    sc.onRail = sc.cornering = true;
    sc.mode = 'chase';
    sc.bend = 0.015;
    sc.want = sc.desire = 22;
    const leader = new Vehicle('traffic','sedan',0);
    leader.angle = 0;
    leader.pos.set(0,20);
    leader.speed = 8;
    leader.vel.set(0,8);
    const city = { isOnRoad: () => true, collideBuildings: () => null };
    const walls = new StreetWallSight(city);
    const blocked = spyOn(walls,'blocked').and.returnValue(false);
    const nav = { paths: [path], solo } as unknown as StreetNavigation;
    const aim = {x:0,z:10};
    const passing = new StreetPassing({city} as unknown as StreetPoliceDeps, new Map(), walls, nav, aim);
    const neighbors = [leader];
    const ctx: PoliceContext = { player: new Vehicle('player','sedan',0), playerBaseTop:40, time:1, heat:5,
      forEachVehicleInto: (_x,_z,out) => out.push(...neighbors) };
    const scan = () => passing.limitByLeader(sc, 1/60, ctx);
    return {sc,leader,neighbors,blocked,city,scan,passing,walls,path,aim};
  }

  it('keeps braking distance behind moving traffic and restores the full buffer on poor grip', () => {
    const {sc,leader,scan,blocked} = setup();
    sc.cornering = false;
    sc.bend = 0;
    blocked.and.returnValue(true);
    leader.pos.y = sc.car.halfLen + leader.halfLen + 1 + 6;
    scan();
    expect(sc.passing).toBeFalse();
    expect(sc.want).toBeGreaterThan(leader.speed);
    expect(sc.want).toBeLessThan(sc.car.speed);
    sc.grip = 0.7;
    sc.want = sc.desire;
    scan();
    expect(sc.want).toBeCloseTo(leader.speed);
  });

  it('keeps the corner speed ceiling and checks the swept path between entry and exit', () => {
    const {sc,scan,blocked} = setup();
    scan();
    expect(sc.passing).toBeTrue();
    expect(sc.want).toBeLessThanOrEqual(sc.desire);
    blocked.and.callFake((_car,_x,z) => z > 3 && z < 6);
    scan();
    expect(sc.passing).toBeFalse();
  });

  it('stays behind when a turn, poor grip, oncoming traffic or another maneuver rules out a pass', () => {
    for (const change of [{bend:0.05},{s:90},{grip:0.7},{pitArmed:true},{turnSide:1},{queueRecovery:true}]) {
      const {sc,scan} = setup();
      Object.assign(sc,change);
      scan();
      expect(sc.passing).withContext(JSON.stringify(change)).toBeFalse();
    }
    const {sc,neighbors,blocked,scan} = setup();
    const oncoming = new Vehicle('traffic','sedan',0);
    oncoming.pos.set(-3.5,30);
    oncoming.angle = Math.PI;
    oncoming.vel.set(0,-20);
    neighbors.push(oncoming);
    blocked.and.callFake((_car,x) => x > 1 || x < -5);
    scan();
    expect(sc.passing).toBeFalse();
  });

  it('leaves team cornering alone and abandons a pass before the next junction', () => {
    const team = setup(false);
    team.scan();
    expect(team.sc.passing).toBeFalse();
    const {sc,scan,neighbors} = setup();
    scan();
    expect(sc.passing).toBeTrue();
    sc.s = 95;
    neighbors.length = 0;
    scan();
    expect(sc.passing).toBeFalse();
  });

  it('spots slower traffic beyond the tangent on its own road, ignoring a separate deck', () => {
    const {sc,leader,scan,passing} = setup();
    sc.car.speed = 32;
    leader.pos.set(3.1,44);
    leader.roadY = 8;
    scan();
    expect(passing.scan.blocker).toBeNull();
    leader.roadY = 0;
    scan();
    expect(passing.scan.blocker).toBe(leader);
  });

  it('keeps the racing line for a clear bend, independent of traffic on other roads', () => {
    const {sc,leader,neighbors} = setup();
    expect(curveLookahead(18, 0, 0.25)).toBe(18);
    expect(curveLookahead(18, -0.02, 0.25)).toBe(10);
    expect(openRacingLine(sc,neighbors,15)).toBeFalse();
    leader.pos.x = 10;
    expect(openRacingLine(sc,neighbors,15)).toBeTrue();
    leader.pos.x = 0;
    leader.roadY = 6;
    expect(openRacingLine(sc,neighbors,15)).toBeTrue();
    sc.passing = true;
    expect(openRacingLine(sc,neighbors,15)).toBeFalse();
  });

  it('holds the passing line while a civilian occupies the return path', () => {
    const {sc,leader,neighbors,scan,aim} = setup();
    sc.passing = true;
    sc.offset = 3;
    sc.car.pos.x = aim.x = -3;
    leader.pos.y = 1;
    sc.bend = 0.03;
    expect(alongsideTraffic(sc,neighbors)).toBeTrue();
    scan();
    expect(sc.offset).toBe(3);
    leader.pos.y = -10;
    scan();
    expect(sc.offset).toBeLessThan(3);
  });

  it('uses a tight gap at low speed only if the entire exit is paved and clear', () => {
    const {sc,leader,blocked,scan,path} = setup();
    sc.car.speed = 6;
    sc.bend = 0;
    sc.cornering = false;
    leader.vel.set(0,0);
    leader.speed = 0;
    leader.pos.y = 15;
    Object.assign(path, {xs:[0,0], zs:[0,100], fx:[0], fz:[1], cum:[0,100], angle:[0,0]});
    const clearance = sc.car.spec.wid + leader.spec.wid / 2 + 0.6;
    let closed = true;
    blocked.and.callFake((_car,x,z,r) => Math.abs(x) + r > clearance || closed && z >= 18);
    scan();
    expect(sc.passing).toBeFalse();
    closed = false;
    scan();
    expect(sc.squeezing).toBeTrue();
    expect(sc.passing).toBeTrue();
    expect(sc.want).toBeLessThanOrEqual(5);
  });

  it('reserves enough paved space for a rolling shove and rejects excessive closing speed', () => {
    const {sc,leader,neighbors,blocked,walls} = setup();
    const city = {isOnRoad: () => true, collideSignals: () => null};
    leader.pos.y = 6;
    const push = () => sc.shove.tryPush(sc.car,leader,neighbors,walls,city,1/60);
    expect(push()).toBeFalse();
    sc.car.speed = 9;
    blocked.and.callFake((_car,_x,z) => z > 13);
    expect(push()).toBeFalse();
    blocked.and.returnValue(false);
    const queue = new Vehicle('traffic','sedan',0);
    queue.pos.y = 17;
    neighbors.push(queue);
    expect(push()).toBeFalse();
    neighbors.pop();
    expect(sc.shove.tryPush(sc.car,leader,neighbors,walls,city,1/60,9)).toBeFalse();
    leader.vel.set(0,-8);
    expect(push()).toBeFalse();
    leader.vel.set(0,8);
    expect(push()).toBeTrue();
    expect(sc.shove.speed).toBeGreaterThan(leader.speed);
    expect(sc.shove.speed - leader.speed).toBeLessThan(2.7);
  });
});
