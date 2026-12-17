import { Vehicle } from '../../../models/vehicle';
import { finish } from '../../traffic/street/lane-graph';
import { TrafficForecast } from '../../traffic/street/traffic-forecast';
import type { PoliceContext } from '../model';
import { SoloPass } from './solo-pass';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { StreetPassing } from './street-passing';
import type { StreetPoliceDeps } from './street-police-deps';
import { StreetWallSight } from './street-wall-sight';

describe('solo pilot predictive passing', () => {
  function setup(length = 140) {
    const sc = new StreetCop();
    sc.car = new Vehicle('police', 'interceptor', 0);
    sc.car.speed = 22;
    sc.car.angle = 0;
    sc.onRail = true;
    sc.mode = 'chase';
    sc.want = sc.desire = 32;
    const lane = finish({kind:'lane', edgeId:'main', junction:-1, rank:1, speedCap:40, ring:null,
      xs:[0,0], zs:[0,length], tx:[0,0], tz:[1,1]}, 0, [])!;
    const lead = new Vehicle('traffic','sedan',0);
    lead.pos.set(0,26);
    lead.angle = 0;
    lead.speed = 8;
    lead.vel.set(0,8);
    const neighbors = [lead];
    const route = new TrafficForecast();
    const ctx: PoliceContext = {player:new Vehicle('player','sedan',0), playerBaseTop:40, time:1, heat:5,
      traffic:{list:() => neighbors, extractCar:() => undefined, forecast: v => v === lead ? route : undefined}};
    const city = {isOnRoad: () => true, collideBuildings: () => null};
    const walls = new StreetWallSight(city);
    const blocked = spyOn(walls,'blocked').and.returnValue(false);
    const pilot = new SoloPass();
    const plan = () => {
      route.update(lead,{path:0,seg:0,s:lead.pos.y,next:-1,red:false},[lane],ctx.time);
      return pilot.plan(sc,lane,neighbors,ctx,walls,city);
    };
    return {sc,lead,ctx,neighbors,plan,pilot,blocked,lane,walls,city};
  }

  it('separates an uphill car from traffic on another level', () => {
    const {lane,lead,ctx,plan} = setup();
    lane.ys[1] = 28;
    lead.roadY = 5.2;
    expect(plan()).not.toBe(0);
    lead.roadY = 12;
    ctx.time += 0.2;
    expect(plan()).toBe(0);
  });

  it('only starts an early pass when solo pursuit owns the steering', () => {
    const planPass = spyOn(SoloPass.prototype, 'plan').and.callThrough();
    for (const change of [{}, {pitArmed:true}, {boxing:true}, {turnSide:1}, {queueRecovery:true},
      {direct:true}, {support:1}, {rearTime:1}, {grip:0.8}, {mode:'search'}, {team:true}]) {
      const {lane,lead,ctx,sc,neighbors,plan,walls,city} = setup();
      plan();
      const nav = {paths:[lane],solo:!('team' in change)} as unknown as StreetNavigation;
      const passing = new StreetPassing({city} as unknown as StreetPoliceDeps, new Map(), walls, nav, {x:0,z:12});
      ctx.forEachVehicleInto = (_x,_z,out) => out.push(...neighbors);
      Object.assign(sc,change);
      planPass.calls.reset();
      passing.limitByLeader(sc,1/60,ctx);
      if (!Object.keys(change).length) {
        expect(planPass.calls.mostRecent().returnValue).not.toBe(0);
        expect(sc.passing).toBeTrue();
      } else if ('grip' in change) {
        expect(planPass.calls.mostRecent().returnValue).toBe(0);
      } else {
        expect(planPass).withContext(JSON.stringify(change)).not.toHaveBeenCalled();
      }
      expect(sc.want).toBeLessThanOrEqual(32);
      expect(lead.pos.y).toBe(26);
    }
  });

  it('keeps team plans per cruiser and leaves assigned tactics in control', () => {
    const {lane,ctx,sc,neighbors,plan,walls,city} = setup();
    plan();
    const nav = {paths:[lane],solo:false} as unknown as StreetNavigation;
    const passing = new StreetPassing({city} as unknown as StreetPoliceDeps, new Map(), walls, nav, {x:0,z:12});
    ctx.forEachVehicleInto = (_x,_z,out) => out.push(...neighbors);
    const check = (cop: StreetCop) => passing.limitByLeader(cop,1/60,ctx,passing.observe(cop,ctx),true);
    sc.support = 1;
    sc.seenAge = 0;
    check(sc);
    expect(sc.passPlan).toBeDefined();
    const other = setup().sc;
    other.seenAge = 0;
    other.support = 2;
    check(other);
    expect(other.passPlan).toBeUndefined();
    other.support = 0;
    neighbors.push(sc.car);
    check(other);
    expect(other.passPlan).toBeUndefined();
    neighbors.pop();
    check(other);
    expect(other.passPlan).toBeDefined();
    expect(other.passPlan).not.toBe(sc.passPlan);
  });

  it('checks both sides and stays on the chosen side after the other opens', () => {
    const {sc,ctx,blocked,plan} = setup();
    blocked.and.callFake((_c,x) => x > 1);
    const offset = plan();
    expect(offset).toBeGreaterThan(2);
    sc.offset = 0.5;
    sc.passing = true;
    ctx.time += 0.15;
    blocked.and.returnValue(false);
    expect(plan()).toBe(offset);
  });

  it('rejects a blocked return, a short lane and opposing traffic in the only opening', () => {
    expect(setup(44).plan()).toBe(0);
    const {ctx,plan,neighbors,blocked} = setup();
    blocked.and.callFake((_c,_x,z) => z > 50);
    expect(plan()).toBe(0);
    ctx.time += 0.2;
    blocked.and.callFake((_c,x) => x < -1);
    const opposing = new Vehicle('traffic','sedan',0);
    opposing.angle = Math.PI;
    opposing.pos.set(3,49);
    opposing.vel.set(0,-14);
    opposing.speed = 14;
    neighbors.push(opposing);
    expect(plan()).toBe(0);
    opposing.roadY = 8;
    ctx.time += 0.2;
    expect(plan()).toBeLessThan(-2);
  });

  it('limits approach speed and abandons the corridor when a new obstacle appears', () => {
    const {sc,ctx,lead,plan,pilot,blocked} = setup();
    expect(plan()).not.toBe(0);
    sc.passing = true;
    ctx.time += 0.2;
    lead.pos.y = 18;
    expect(plan()).not.toBe(0);
    expect(pilot.speed).toBeLessThan(sc.car.speed);
    expect(pilot.speed).toBeGreaterThan(lead.speed);
    sc.passing = true;
    blocked.and.returnValue(true);
    ctx.time += 0.15;
    expect(plan()).toBe(0);
  });
});
