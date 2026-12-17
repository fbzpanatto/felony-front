import { Vehicle } from '../../../models/vehicle';
import type { PoliceContext } from '../model';
import type { FrontScan } from '../../traffic/scan-passes';
import { finish } from '../../traffic/street/lane-graph';
import { TrafficForecast } from '../../traffic/street/traffic-forecast';
import { StreetCop } from './street-cop';
import { releaseDepartingCar } from './traffic-release';

describe('street police traffic clearance', () => {
  const road = (xs: number[], zs: number[]) => finish({
    kind: 'lane', edgeId: 'test', junction: -1, rank: 1, speedCap: 30, ring: null,
    xs, zs, tx: xs.map(() => 0), tz: zs.map(() => 1)
  }, 0, [])!;

  function setup() {
    const sc = new StreetCop(), car = new Vehicle('traffic','sedan',0);
    sc.car = new Vehicle('police','interceptor',0);
    sc.onRail = true;
    sc.mode = 'chase';
    sc.car.angle = 0;
    sc.car.speed = 18;
    car.pos.set(2.7,14);
    car.vel.set(3,8);
    car.speed = car.vel.length();
    car.angle = Math.atan2(3,8);
    const forecast = new TrafficForecast();
    const scan: FrontScan = {blocker:car, gap:8, reach:50};
    const neighbors = [car];
    const ctx: PoliceContext = {
      player:new Vehicle('player','sedan',0), playerBaseTop:40, time:1, heat:5,
      traffic:{list:() => neighbors, extractCar:() => undefined, forecast:() => forecast},
    };
    function check(path = road([0,0],[0,70]), traffic = road([0,15],[0,40])) {
      forecast.invalidate();
      forecast.update(car,{path:0,next:-1,seg:0,s:0,red:false},[traffic],ctx.time);
      releaseDepartingCar(sc,path,{x:0,z:10},scan,neighbors,ctx);
      return scan.blocker;
    }
    return {sc,car,ctx,scan,check,neighbors};
  }

  it('releases a departing driver but retains the next vehicle', () => {
    expect(setup().check()).toBeNull();
    const {neighbors,check,scan} = setup();
    const second = new Vehicle('traffic','sedan',0);
    second.pos.set(0,24);
    neighbors.push(second);
    expect(check()).toBe(second);
    expect(scan.gap).toBeGreaterThan(8);
  });

  it('keeps braking without a forecast or when the other driver cuts back in', () => {
    const {ctx,car,check} = setup();
    expect(check(undefined,road([0,1,-5],[0,2,8]))).toBe(car);
    ctx.traffic = undefined;
    expect(check()).toBe(car);
  });

  it('checks the entire opposing approach against the bend before releasing the brake', () => {
    const {sc,car,check} = setup();
    car.pos.set(0,38);
    car.angle = Math.PI;
    car.speed = 8;
    car.vel.set(0,-8);
    const lane = road([0,0,15],[0,8,53]);
    const opposite = road([0,0],[0,-32]);
    expect(check(undefined,opposite)).toBe(car);
    expect(check(lane,road([0,12],[0,-15]))).toBe(car);
    sc.passing = true;
    expect(check(lane,opposite)).toBe(car);
    sc.passing = false;
    expect(check(lane,opposite)).toBeNull();
  });
});
