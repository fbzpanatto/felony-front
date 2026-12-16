import * as T from 'three';
import { Vehicle } from '../../models/vehicle';
import { TownBarriers } from '../places/campos-town/town-walls';
import { FootPursuit } from '../police/foot-pursuit';
import type { FootWorld } from '../police/foot-route';
import { OnFoot } from './on-foot';
import { FootVault } from './foot-vault';
import { setPlaceRoad } from './place-support';
import { makePlayerPerson, posePlayerPerson } from './player-model';

describe('Roadside vault', () => {
  const city: FootWorld = { isOnRoad: (_x,z) => z < 0, collideBuildings: () => null, collideSignals: () => null };
  let edges: TownBarriers;
  let floor: number;
  let top: number | null;

  beforeEach(() => {
    edges = new TownBarriers();
    edges.add(-20,0,20,0,true);
    floor = -.32;
    top = .954;
    setPlaceRoad({
      covers: () => true, support: () => undefined,
      groundY: (_x,z) => z < 0 ? 0 : floor,
      vaultHeight: () => top,
      footObstacle: (x,z,r,n,solid) => edges.push(x,z,r,n,solid),
      collide: (p,r,n) => {
        const d = edges.push(p.x,p.y,r,n);
        p.x += n.x*d;
        p.y += n.y*d;
        return d > 0;
      },
    });
  });
  afterEach(() => setPlaceRoad(null));

  it('crosses in both directions and lands at the terrain height even with uneven frames', () => {
    const person = makePlayerPerson();
    person.position.set(0,0,-.6);
    for (const sign of [1,-1]) {
      const vault = FootVault.plan(city,person.position,0,sign)!;
      let peak = -Infinity;
      for (let i = 0; i < 90 && !vault.done; i++) {
        vault.step(person,i%2 ? .011 : .031);
        peak = Math.max(peak,person.position.y);
      }
      expect(peak).toBeGreaterThan(.4);
      expect(vault.done).toBeTrue();
      expect(person.position.z).toBeCloseTo(sign);
      const landed = person.position.y;
      posePlayerPerson(person,0,0,city);
      expect(landed).toBeCloseTo(person.position.y+(sign === 1 ? floor : 0));
      expect(person.userData.contact.visible).toBeTrue();
    }
  });

  it('uses the facing direction and requires a fresh Space press to vault back', () => {
    const keys = { Space: true };
    const foot = Object.create(OnFoot.prototype) as OnFoot;
    const person = makePlayerPerson();
    person.position.z = -.65;
    Object.assign(foot, {
      city, person, viaS: -1, onFoot: true, footVel: new T.Vector2(),
      host: { keys, state: 'PLAYING', distance: 0 },
      graphics: { getFootMoveForward: (v: T.Vector3) => v.set(0,0,1) },
      collisions: { grid: { query: () => undefined } },
      _camF: new T.Vector3(), _tmp: new T.Vector2(), _n: new T.Vector2(),
      walkPhase: 0, breathPhase: 0, jackingTimer: 0, impactProtection: 0, batonProtection: 0,
    });
    const advance = () => { for (let i=0; i<60; i++) foot.step(1/60); };
    advance();
    expect(person.position.z).toBeCloseTo(1);
    person.rotation.y = Math.PI;
    advance();
    expect(person.position.z).toBeCloseTo(1);
    keys.Space = false;
    foot.step(1/60);
    keys.Space = true;
    advance();
    expect(person.position.z).toBeCloseTo(-1);
  });

  it('hops over sidewalk edges in both directions without reaching down', () => {
    floor = 0;
    top = .16;
    const person = makePlayerPerson();
    person.position.z = -.7;
    let peak = 0;
    person.userData.updateModel = (_dt,_speed,_breath,_strike,pose) => {
      if (!pose) return;
      expect(pose.grip).toBe(0);
      expect(pose.lean).toBe(0);
      peak = Math.max(peak,person.position.y);
    };
    for (const sign of [1,-1]) {
      const jump = FootVault.plan(city,person.position,0,sign,6)!;
      for (let i=0; i<60 && !jump.done; i++) jump.step(person,1/60);
      expect(person.position.z*sign).toBeGreaterThan(.6);
      person.position.z = sign*.7;
    }
    expect(peak).toBeGreaterThan(.16);
    expect(peak).toBeLessThan(.4);
  });

  it('interpolates a sloped wall and keeps building edges solid', () => {
    const walls = new TownBarriers();
    walls.add(0,0,4,0,true,.74,1.14);
    walls.add(0,2,4,2);
    const hit = { top: NaN };
    const n = new T.Vector2();
    walls.push(1,0,.6,n,false,hit);
    expect(hit.top).toBeCloseTo(.84);
    expect(walls.push(1,0,.6,n,true)).toBe(0);
    expect(walls.push(1,2,.6,n,true)).toBeGreaterThan(0);
  });

  it('rejects solid walls, open ground and excessively high obstacles', () => {
    const pos = new T.Vector3(0,0,-.7);
    top = 2;
    expect(FootVault.plan(city,pos,0,1,6)).toBeUndefined();
    top = null;
    expect(FootVault.plan(city,pos,0,1,6)).toBeUndefined();
    top = .954;
    edges = new TownBarriers();
    edges.add(-10,0,10,0);
    expect(FootVault.plan(city,pos,0,1,6)).toBeUndefined();
    edges = new TownBarriers();
    expect(FootVault.plan(city,pos,0,1,6)).toBeUndefined();
  });

  it('extends the approach and carries the running cycle into the landing', () => {
    const person = makePlayerPerson();
    person.position.z = -1.8;
    expect(FootVault.plan(city,person.position,0,1)).toBeUndefined();
    const jump = FootVault.plan(city,person.position,0,1,6)!;
    const update = jasmine.createSpy('updateModel');
    person.userData.updateModel = update;
    for (let i=0; i<60 && !jump.done; i++) jump.step(person,1/60);
    expect(person.position.z).toBeCloseTo(2);
    expect(update.calls.mostRecent().args[1]).toBe(6);
    expect(update.calls.mostRecent().args[4]).toBeUndefined();
  });

  it('plants the hand before rolling sideways and holds it through the push', () => {
    for (const speed of [0,4.72,6.11]) {
      const person = makePlayerPerson();
      person.position.z = speed ? -1.5 : -.6;
      const jump = FootVault.plan(city,person.position,0,1,speed)!;
      let planted = false, rolled = false;
      person.userData.updateModel = (_dt,_speed,_breath,_strike,pose) => {
        if (!pose || person.position.z > 0) return;
        if (pose.lean > 0) {
          expect(planted).toBeTrue();
          expect(pose.grip).toBe(1);
          expect(person.position.z+pose.hand.z).toBeCloseTo(.104);
          expect(person.position.y+pose.hand.y).toBeCloseTo(top!+.05);
          rolled = true;
        }
        planted ||= pose.grip === 1;
      };
      for (let i=0; i<60 && !jump.done; i++) jump.step(person,1/60);
      expect(rolled).toBeTrue();
    }
  });

  it('rejects a wrong approach, a drop, a solid landing and a building wall', () => {
    const start = new T.Vector3(0,0,-.65);
    expect(FootVault.plan(city,start,0,-1)).toBeUndefined();
    floor = -3;
    expect(FootVault.plan(city,start,0,1)).toBeUndefined();
    floor = 0;
    edges.add(-2,1,2,1);
    expect(FootVault.plan(city,start,0,1)).toBeUndefined();
    edges = new TownBarriers();
    edges.add(-2,0,2,0);
    expect(FootVault.plan(city,start,0,1)).toBeUndefined();
  });

  it('lets an officer vault during pursuit without striking midair', () => {
    const pursuit = new FootPursuit(city, () => undefined);
    const scene = new T.Scene();
    const player = new Vehicle('player','sedan',0);
    const car = new Vehicle('traffic','sedan',0);
    car.pos.set(0,-3);
    player.pos.set(2,3);
    const hit = jasmine.createSpy('hit');
    const ctx = { player, onFoot: true, heat: 1, playerBaseTop: 0, time: 0, onFootHit: hit };
    let airborne = false;
    for (let i=0; i<150; i++) {
      pursuit.update(1/60,ctx,[car],scene);
      const pos = scene.children[0].position;
      if (pos.y > .32) {
        airborne = true;
        expect(hit).not.toHaveBeenCalled();
      }
    }
    expect(airborne).toBeTrue();
    expect(scene.children[0].position.z).toBeGreaterThan(1);
    expect(hit).toHaveBeenCalled();
    pursuit.clear(scene);
  });
});
