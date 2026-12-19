import { Vehicle } from '../../../models/vehicle';
import { finish } from '../../traffic/street/lane-graph';
import { TrafficForecast } from '../../traffic/street/traffic-forecast';
import type { PoliceContext } from '../model';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { StreetPassing } from './street-passing';
import type { StreetPoliceDeps } from './street-police-deps';
import { StreetWallSight } from './street-wall-sight';
import { TeamBendPass } from './team-bend-pass';

describe('team passing on a bend', () => {
  function setup() {
    const sc = new StreetCop();
    sc.car = new Vehicle('police', 'interceptor', 0);
    sc.car.onPlaceRoad = sc.onRail = sc.cornering = true;
    sc.mode = 'chase';
    sc.car.angle = sc.seenAge = 0;
    sc.car.speed = 11;
    sc.want = sc.desire = 18;
    const lane = finish({kind:'lane', edgeId:'main', junction:-1, rank:1, speedCap:40, ring:null,
      xs:[0,0,3], zs:[0,20,60], tx:[0,0,0.075], tz:[1,1,0.997]}, 0, [])!;
    const lead = new Vehicle('traffic', 'sedan', 0);
    lead.pos.set(0,11);
    lead.angle = 0;
    lead.speed = 6;
    lead.vel.set(0,6);
    const neighbors = [lead];
    const states = new Map([[sc.car,sc]]);
    const route = new TrafficForecast();
    const ctx: PoliceContext = {player:new Vehicle('player','sedan',0), playerBaseTop:40, time:1, heat:5,
      forEachVehicleInto: (_x,_z,out) => out.push(...neighbors),
      traffic:{list:() => neighbors, extractCar:() => undefined, forecast: v => v === lead ? route : undefined}};
    const city = {isOnRoad: () => true, collideBuildings: () => null};
    const walls = new StreetWallSight(city);
    const blocked = spyOn(walls,'blocked').and.callFake((_v,x) => x < -1.5);
    const nav = {paths:[lane],solo:false} as unknown as StreetNavigation;
    const aim = {x:0,z:8};
    const passing = new StreetPassing({city} as unknown as StreetPoliceDeps,states,walls,nav,aim);
    function update() {
      route.update(lead,{path:0,seg:0,s:lead.pos.y,next:-1,red:false},[lane],ctx.time);
      passing.limitByLeader(sc,1/60,ctx,passing.observe(sc,ctx),true);
      ctx.time += 0.12;
    }
    return {sc,lead,neighbors,states,blocked,update,aim,lane,ctx,walls,city};
  }

  it('starts ahead of traffic despite a follower, holds alongside and clears the rear before merging', () => {
    const {sc,lead,neighbors,update,aim} = setup();
    const follower = new Vehicle('police','interceptor',0);
    follower.pos.set(0,-10);
    neighbors.push(follower);
    update();
    expect(sc.bendPass?.target).toBe(lead);
    expect(aim.x).toBeGreaterThan(3);
    const side = sc.bendPass!.offset;
    sc.car.pos.set(-side,11);
    sc.s = 11;
    update();
    expect(sc.bendPass?.offset).toBe(side);
    sc.car.pos.y = sc.s = 19;
    update();
    expect(sc.bendPass?.target).toBeUndefined();
  });

  it('rejects a wall clipping only a corner of the body', () => {
    const {sc,blocked,update} = setup();
    blocked.and.callFake((_v,x,z,r) => x < -1.5 || (r < 0.2 && x > 3 && z > 10));
    update();
    expect(sc.passing).toBeFalse();
  });

  it('rejects oncoming traffic and releases a plan if another tactic takes over', () => {
    const {sc,neighbors,update} = setup();
    const car = new Vehicle('traffic','sedan',0);
    car.pos.set(4.5,21);
    car.angle = Math.PI;
    car.vel.set(0,-10);
    neighbors.push(car);
    update();
    expect(sc.passing).toBeFalse();
    neighbors.pop();
    update();
    expect(sc.passing).toBeTrue();
    sc.pitArmed = true;
    update();
    expect(sc.bendPass?.target).toBeUndefined();
    expect(sc.passing).toBeFalse();
  });

  it('respects the earlier reservation and releases it for a disabled cruiser', () => {
    const {sc,lead,neighbors,states,update} = setup();
    const peer = setup().sc;
    peer.car.pos.set(0,-10);
    peer.passing = true;
    peer.passSince = 0;
    peer.bendPass = new TeamBendPass();
    peer.bendPass.offset = -4;
    peer.bendPass.target = lead;
    states.set(peer.car,peer);
    neighbors.push(peer.car);
    update();
    expect(sc.passing).toBeFalse();
    peer.car.stun = 1;
    update();
    expect(sc.passing).toBeTrue();
  });

  it('gives the first opening to a moving teammate between the follower and the sedan', () => {
    const {sc,lead,neighbors,states,ctx,walls,city,lane,aim} = setup();
    const peer = setup().sc;
    peer.car.pos.set(0,8);
    peer.s = 8;
    peer.car.vel.set(0,11);
    lead.pos.y = 18;
    states.set(peer.car,peer);
    neighbors.push(peer.car);
    const drive = () => new TeamBendPass().drive(sc,lane,lead,neighbors,ctx,walls,city,aim,1/60,states);
    expect(drive()).toBeFalse();
    peer.car.pos.set(0,-8);
    peer.s = -8;
    expect(drive()).toBeTrue();
  });
});
