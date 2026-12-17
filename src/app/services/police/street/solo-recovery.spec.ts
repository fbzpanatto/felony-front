import { Vehicle } from '../../../models/vehicle';
import type { StreetPath } from '../../traffic/street/lane-graph';
import { SoloTrail } from './solo-trail';
import { StreetCop } from './street-cop';
import { StreetNavigation } from './street-navigation';
import { StreetSense } from './street-sense';
import { StreetWallSight } from './street-wall-sight';

describe('solo pilot recovery', () => {
  const road = { id: 0, kind: 'lane', length: 60, xs: [0,60], zs: [0,0], fx: [1], fz: [0],
    succ: Int32Array.of(1,2,3,4,5) } as unknown as StreetPath;
  const connector = { ...road, kind: 'connector', succ: Int32Array.of(1) } as StreetPath;
  const city = { isOnRoad: () => true, collideBuildings: () => null };
  const walls = new StreetWallSight(city);
  const sense = new StreetSense({ ...city, wheelSurface: () => ({ grass:false, y:0, finish:'asphalt' }) });
  let pilot: SoloTrail;
  let sc: StreetCop;
  let player: Vehicle;

  beforeEach(() => {
    pilot = new SoloTrail();
    sc = new StreetCop();
    sc.car = new Vehicle('police','interceptor',0);
    sc.car.angle = Math.PI / 2;
    sc.mode = 'chase';
    sc.onRail = true;
    sc.seenAge = 0;
    player = new Vehicle('player','sedan',0);
    player.speed = 20;
    player.vel.set(20,0);
    sense.report(20,0);
    sense.observedVelocity.set(20,0);
    sense.contraflow = true;
  });

  it('waits for the actual exit at a five-way junction even with steering input', () => {
    const nav: StreetNavigation = Object.assign(Object.create(StreetNavigation.prototype), {
      pilot, paths: [road], field: { valid:true, seq:1, target:0, targetS:60 }, sense,
      flank: { next: () => undefined }
    });
    player.pos.set(56,0);
    sc.s = 48;
    sense.turnRate = 1.2;
    nav.chooseNext(sc);
    expect(sc.next).toBe(-1);
    expect(pilot.limitLead(road, player, 0.8)).toBeCloseTo(0.2);
    expect(pilot.limitLead(connector, player, 0.8)).toBe(0.8);
  });

  it('only extends an aligned, unavoidable exit if the player can leave first', () => {
    const target = (path: StreetPath) => pilot.recovery.target(sc, path, 20, 0, 34, sense);
    sc.car.pos.x = -200;
    expect(target(connector)).toBe(60);
    expect(target(road)).toBe(34);
    expect(target({ ...connector, succ:road.succ })).toBe(34);
    sc.car.pos.x = 115;
    expect(target(connector)).toBe(34);
    sc.car.pos.x = -200;
    sense.observedVelocity.x = -20;
    expect(target(connector)).toBe(34);
    sense.observedVelocity.x = 20;
    sense.anchorAge = 1;
    expect(target(connector)).toBe(34);
  });

  it('recognizes a wide parallel approach only on a confirmed road with clear pavement', () => {
    player.pos.set(-16,12);
    const ctx = { player, heat:5, playerBaseTop:40, time:0 };
    const test = (target: number) => pilot.alongside(sc, ctx, 20, walls, city, target);
    expect(test(1)).toBeFalse();
    expect(test(0)).toBeTrue();
    spyOn(walls, 'blocked').and.returnValue(true);
    expect(test(0)).toBeFalse();
  });

  it('can abandon an early U-turn without overriding reverse or a three-point turn', () => {
    player.pos.set(-12,2);
    const ctx = { player, heat:5, playerBaseTop:40, time:0 };
    sc.onRail = false;
    sc.turnSide = 1;
    sc.turnHeading = sc.car.angle + Math.PI;
    const field = { target: 2, valid:true, pending:false };
    const nav: StreetNavigation = Object.assign(Object.create(StreetNavigation.prototype), {
      pilot, field, walls, deps: { city }
    });
    const cancel = () => nav.cancelSoloTurn(sc, ctx);
    expect(cancel()).toBeFalse();
    field.target = sc.path;
    expect(cancel()).toBeTrue();
    field.pending = true;
    expect(cancel()).toBeFalse();
    field.pending = false;
    player.vel.x = -20;
    expect(cancel()).toBeFalse();
    player.vel.x = 20;
    sc.car.speed = -1;
    expect(cancel()).toBeFalse();
    sc.car.speed = 4;
    sc.threePoint.start(false);
    expect(cancel()).toBeFalse();
  });

  it('requires both distances to grow and limits replans during a sustained loss', () => {
    const field = { target:1, valid:true, targetS:0 };
    const chooseNext = jasmine.createSpy('chooseNext');
    const nav = { paths:[road,connector], field, chooseNext } as unknown as StreetNavigation;
    sc.next = 1;
    for (let i = 0; i < 8; i++) pilot.recovery.check(sc, nav, i / 2, 120 + i * 4);
    expect(chooseNext).not.toHaveBeenCalled();
    for (let i = 8; i < 15; i++) {
      field.targetS += 4;
      pilot.recovery.check(sc, nav, i / 2, 120 + i * 4);
    }
    expect(chooseNext).toHaveBeenCalledTimes(1);
    sc.passing = true;
    for (let i = 15; i < 22; i++) {
      field.targetS += 4;
      pilot.recovery.check(sc, nav, i / 2, 120 + i * 4);
    }
    expect(chooseNext).toHaveBeenCalledTimes(1);
  });
});
