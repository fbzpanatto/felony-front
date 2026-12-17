import { Vehicle } from '../../../models/vehicle';
import { cellKey, type StreetPath } from '../../traffic/street/lane-graph';
import type { PoliceContext } from '../model';
import { SoloContraflow } from './solo-contraflow';
import { StreetCop } from './street-cop';
import type { StreetNavigation } from './street-navigation';
import { StreetWallSight } from './street-wall-sight';

describe('solo contraflow recovery', () => {
  function setup() {
    const lane = { id: 0, kind: 'lane', length: 80, xs: [80,45,0], zs: [0,0,0], ys: [0,0,0],
      fx: [-1,-1], fz: [0,0], cum: [0,35,80] } as unknown as StreetPath;
    const paths = [lane];
    const curve = jasmine.createSpy().and.returnValue(0);
    const nav = {
      paths, graph: { paths, buckets: new Map([[cellKey(2,0), Int32Array.of(0)]]) },
      aim: { x: 0, z: 0 }, chaseCap: () => 50, field: { pursuitCurvature: curve }
    } as unknown as StreetNavigation;
    const city = { isOnRoad: (_x: number, _z: number) => true, collideBuildings: () => null };
    const walls = new StreetWallSight(city);
    const blocked = spyOn(walls,'blocked').and.returnValue(false);
    const player = new Vehicle('player','sedan',0);
    player.pos.set(75,4);
    player.vel.set(30,0);
    const ctx = { player } as PoliceContext;
    const sc = new StreetCop();
    sc.car = new Vehicle('police','interceptor',0);
    sc.mode = 'chase';
    sc.seenAge = 0;
    sc.car.onPlaceRoad = true;
    sc.car.pos.set(40,4);
    sc.car.angle = Math.PI / 2;
    sc.car.speed = 20;
    sc.path = 7;
    const pilot = new SoloContraflow();
    const plan = () => pilot.plan(sc, nav, ctx, sc.car.pos.distanceTo(player.pos), walls, city);
    return { sc, player, nav, curve, blocked, city, plan };
  }

  it('follows decreasing stations without committing to the wrong exits', () => {
    const { sc, nav, plan } = setup();
    expect(plan()).toBeTrue();
    expect(nav.aim.x).toBeGreaterThan(45);
    expect(nav.aim.z).toBeGreaterThan(0);
    expect(sc.want).toBeGreaterThan(6);
    expect(sc.onRail).toBeFalse();
    expect(sc.path).toBe(7);
  });

  it('brakes for the previous segment and accounts for reduced grip', () => {
    const { sc, curve, plan } = setup();
    expect(plan()).toBeTrue();
    const straight = sc.want;
    curve.and.callFake((_: StreetPath, i: number) => i === 0 ? 0.07 : 0);
    expect(plan()).toBeTrue();
    expect(sc.want).toBeLessThan(straight);
    const dry = sc.want;
    sc.grip = 0.6;
    expect(plan()).toBeTrue();
    expect(sc.want).toBeLessThan(dry);
  });

  it('rejects a divider, a blocked steering line, missing pavement and another deck', () => {
    const { sc, blocked, city, plan } = setup();
    blocked.and.callFake((_, _x, z) => z < 2);
    expect(plan()).toBeFalse();
    blocked.and.callFake((_, x) => x > 45);
    expect(plan()).toBeFalse();
    blocked.and.returnValue(false);
    city.isOnRoad = x => x < 45;
    expect(plan()).toBeFalse();
    city.isOnRoad = () => true;
    sc.car.roadY = 6;
    expect(plan()).toBeFalse();
  });

  it('leaves the next junction, a passed target and traffic maneuvers to existing controls', () => {
    const { sc, player, plan } = setup();
    player.pos.x = 85;
    expect(plan()).toBeFalse();
    player.pos.x = 25;
    expect(plan()).toBeFalse();
    player.pos.x = 75;
    for (const flag of ['passing','squeezing','queueRecovery'] as const) {
      sc[flag] = true;
      expect(plan()).toBeFalse();
      sc[flag] = false;
    }
    sc.seenAge = 0.01;
    expect(plan()).toBeFalse();
    sc.seenAge = 0;
    sc.mode = 'reverse';
    expect(plan()).toBeFalse();
  });
});
