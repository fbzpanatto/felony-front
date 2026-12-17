import { Vector2 } from 'three';
import { Vehicle } from '../../../models/vehicle';
import { setStreetOverpass } from '../../game/street-overpass-support';
import { cellKey, type StreetLaneGraph, type StreetPath } from '../../traffic/street/lane-graph';
import { airObstruction } from './air-sight';
import { PilotRadio } from './pilot-radio';
import { StreetSense, type SenseCity } from './street-sense';

function setup() {
  const city: SenseCity = {
    wheelSurface: () => ({absoluteY:true, y:1000, grass:false, finish:'asphalt'}),
    isOnRoad: () => true, collideBuildings: () => null
  };
  const player = new Vehicle('player','sedan',0);
  player.roadY = 1000;
  player.pos.set(0,0);
  const observer = new Vector2(100,0);
  const blocked = () => airObstruction(city,observer,1034,player,false);
  return {city, player, observer, blocked};
}

describe('solo air support', () => {
  it('checks the entire sloping line, including hilltops on asphalt', () => {
    const {city,player,observer,blocked} = setup();
    expect(blocked()).toBeNull();
    const flat = city.wheelSurface(0,0);
    city.wheelSurface = x => ({...flat, y: x>54 && x<65 ? 1024 : 1000});
    expect(blocked()).toBe('relevo');
    expect(airObstruction(city,observer,1050,player,false)).toBeNull();
    expect(airObstruction(city,observer,1050,player,true)).toBe('esconderijo');
    observer.x = 111;
    expect(blocked()).toBe('alcance');
  });

  it('checks buildings against the ray height and respects flyover cover', () => {
    const {city,player,blocked} = setup();
    city.isOnRoad = () => false;
    let wall = 20;
    city.collideBuildings = (p,_,n) => Math.abs(p.x-wall)<3 ? n : null;
    expect(blocked()).toBe('edificação');
    wall = 80;
    expect(blocked()).toBeNull();
    setStreetOverpass((x,_,out) => {
      out.flyover = {i:0,j:0,cx:0,cz:0,dx:1,dz:0,halfM:30,curbM:5};
      out.lateral = 0;
      out.y = 8;
      return x === 0;
    });
    try {
      expect(blocked()).toBe('viaduto');
      player.deckLevel = 1;
      expect(blocked()).toBeNull();
    } finally { setStreetOverpass(null); }
  });

  it('relays measured motion at most twice per second without changing cruiser visibility', () => {
    const {city,player} = setup();
    const lane = {id:0, edgeId:'avenue', kind:'lane', xs:[0,60], zs:[0,0], fx:[1], fz:[0],
      ys:[1000,1000], cum:[0,60]} as unknown as StreetPath;
    const graph: StreetLaneGraph = {paths:[lane], junctions:[], buckets:new Map([[cellKey(0,0),Int32Array.of(0)]])};
    const sense = new StreetSense(city);
    const radio = new PilotRadio();
    const ctx = {time:0,heat:5,player,playerBaseTop:50};
    player.vel.set(20,0);
    function step(time: number, ground: boolean, lock: boolean) {
      const dt = time - ctx.time;
      ctx.time = time;
      player.pos.set(time*20,0);
      if (ground) sense.observe(player,dt,false);
      else sense.perceive(dt,[],player,5,false,false,true);
      radio.update(ctx,sense,graph,ground,lock);
      return radio.snapshot(time,sense.trailCold());
    }
    expect(step(0,false,true).source).toBe('rádio');
    expect(radio.last).toEqual(jasmine.objectContaining({x:0,vx:20,vz:0,speed:20,path:0,edge:'avenue'}));
    expect(sense.seesPlayer([])).toBeFalse();
    step(0.49,false,true);
    expect(sense.anchor.x).toBe(0);
    step(0.5,false,true);
    expect(sense.anchor.x).toBe(10);
    expect(sense.observedY).toBe(1000);
    expect(step(0.6,true,true).source).toBe('viatura');
    expect(sense.airReport).toBeFalse();
    step(1,false,true);
    expect(sense.anchor.x).toBe(12);
    radio.obstruction = 'relevo';
    const frame = step(1.2,false,false);
    expect(frame.loss).toEqual({time:1.2,reason:'relevo'});
    expect(frame.source).toBe('última posição');
    expect(step(24,false,false).source).toBe('sem pista');
    expect(sense.anchor.x).toBe(12);
    expect(sense.hasContact()).toBeFalse();
  });
});
