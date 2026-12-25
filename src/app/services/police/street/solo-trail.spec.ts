import { Vehicle } from '../../../models/vehicle';
import type { StreetPath } from '../../traffic/street/lane-graph';
import type { StreetNavigation } from './street-navigation';
import { SoloTrail } from './solo-trail';
import { StreetCop } from './street-cop';
import { StreetWallSight } from './street-wall-sight';

describe('solo pilot trajectory', () => {
  const approach = { kind: 'lane', length:30, fx:[1], fz:[0], xs:[-30,0], zs:[0,0], ys:[0,0], succ:[1,2] } as unknown as StreetPath;
  const turn = (angle: number, z: number, y=0) => ({
    kind: 'connector', xs:[0], zs:[z], ys:[y,y], fx:[Math.cos(angle)], fz:[Math.sin(angle)], cum:[0,36]
  } as unknown as StreetPath);

  it('uses the direction at the crossing even after the player has moved beyond it', () => {
    const car = new Vehicle('police','interceptor',0);
    const player = new Vehicle('player','sedan',0);
    const trail = new SoloTrail();
    const paths = [approach, turn(0.25,0), turn(0,4)];
    player.vel.set(20,0);
    for (let x=-10;x<62;x+=2) {
      player.pos.set(x, x < 30 ? 0 : 0.6*(x-30));
      trail.record(player);
      if (x === 10) expect(trail.choose(approach,paths,car)).toBe(2);
    }
    expect(trail.choose(approach,paths,car)).toBe(2);
    player.pos.x += 100;
    trail.record(player);
    expect(trail.choose(approach,paths,car)).toBe(-1);
  });

  it('lets team units far behind read an exit the player took up to the team reach', () => {
    const car = new Vehicle('police','interceptor',0);
    const player = new Vehicle('player','sedan',0);
    const solo = new SoloTrail(), team = new SoloTrail(180);
    const paths = [approach, turn(0.25,0), turn(0,4)];
    player.vel.set(20,0);
    for (let x=-10;x<150;x+=2) {
      player.pos.set(x, x < 30 ? 0 : 0.6*(x-30));
      solo.record(player);
      team.record(player);
    }
    expect(solo.choose(approach,paths,car)).toBe(-1);
    expect(team.choose(approach,paths,car)).toBe(2);
    expect(team.behind(100)!.x).toBe(62);
    expect(team.behind(900)).toBeUndefined();
  });

  it('rejects another deck and a connector below the turning radius', () => {
    const car = new Vehicle('police','interceptor',0);
    const trail = new SoloTrail();
    car.pos.set(10,0);
    car.vel.set(16,0);
    trail.record(car);
    const paths = [approach, turn(0,0,8), {...turn(0,0),turnRadius:1}];
    expect(trail.choose(approach,paths,car)).toBe(-1);
    trail.clear();
    expect(trail.choose(approach,[approach,turn(0,0),turn(0,0)],car)).toBe(-1);
  });

  it('returns the next exit to navigation on lost sight before the junction', () => {
    const trail = new SoloTrail();
    const sc = new StreetCop();
    sc.car = new Vehicle('police','interceptor',0);
    sc.mode = 'chase';
    sc.onRail = true;
    sc.seenAge = 0;
    const player = new Vehicle('player','sedan',0);
    player.pos.set(10,0);
    player.vel.set(20,0);
    player.speed = 20;
    const city = { isOnRoad: () => true, collideBuildings: () => null };
    const ctx = { player, heat:5, playerBaseTop:40, time:0 };
    const walls = new StreetWallSight(city);
    const nav = {
      paths: [approach, turn(0.25,0), turn(0,4)],
      field: { valid:true },
      chooseNext: () => { sc.next = trail.exit(approach) < 0 ? 1 : trail.exit(approach); }
    } as unknown as StreetNavigation;
    trail.update(sc, nav, ctx, walls, city);
    expect(sc.next).toBe(2);
    sc.seenAge = 0.01;
    const record = spyOn(trail, 'record').and.callThrough();
    trail.update(sc, nav, ctx, walls, city);
    expect(record).not.toHaveBeenCalled();
    expect(sc.next).toBe(1);
    expect(trail.exit(approach)).toBe(-1);
  });

  it('only suppresses a return for parallel motion on clear pavement', () => {
    const trail = new SoloTrail();
    const sc = new StreetCop();
    sc.car = new Vehicle('police','interceptor',0);
    sc.car.angle = 0;
    sc.mode = 'chase';
    sc.onRail = true;
    sc.seenAge = 0;
    const player = new Vehicle('player','sedan',0);
    player.pos.set(2,-10);
    player.vel.set(0,16);
    player.speed = 16;
    const city = { isOnRoad: () => true, collideBuildings: () => null };
    const ctx = { player, heat:5, playerBaseTop:40, time:0 };
    const walls = new StreetWallSight(city);
    const same = () => trail.alongside(sc, ctx, 10, walls, city);
    expect(same()).toBeTrue();
    sc.seenAge = 0.01;
    expect(same()).toBeFalse();
    sc.seenAge = 0;
    player.vel.y = -16;
    expect(same()).toBeFalse();
    player.vel.y = 16;
    sc.passing = true;
    expect(same()).toBeFalse();
    sc.passing = false;
    city.isOnRoad = () => false;
    expect(same()).toBeFalse();
  });
});
