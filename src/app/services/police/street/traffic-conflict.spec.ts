import { Vehicle } from '../../../models/vehicle';
import { finish } from '../../traffic/street/lane-graph';
import { TrafficForecast } from '../../traffic/street/traffic-forecast';
import type { PoliceContext } from '../model';
import { TrafficConflict } from './traffic-conflict';

describe('police traffic forecast', () => {
  const line = (id: number, x: number, z: number, dx: number, dz: number) => finish({
    kind: 'lane', edgeId: 'test', junction: -1, rank: 1, speedCap: 30, ring: null,
    xs: [x, x + dx], zs: [z, z + dz], tx: [dx, dx], tz: [dz, dz],
  }, id, [])!;
  const paths = [line(0, -20, 12, 14, 0), line(1, -6, 12, 20, 0), line(2, -6, 12, 0, 20)];

  function setup() {
    const cop = new Vehicle('police', 'interceptor', 0);
    cop.speed = 12;
    const car = new Vehicle('traffic', 'sedan', 0);
    car.pos.set(-12, 12);
    car.speed = 12;
    const route = { path: 0, seg: 0, s: 8, next: 1, red: false };
    const forecast = new TrafficForecast();
    const ctx: PoliceContext = {
      player: new Vehicle('player', 'sedan', 0), playerBaseTop: 40, time: 0, heat: 2,
      traffic: {
        list: () => [car], extractCar: () => undefined,
        forecast: (vehicle, time) => {
          forecast.update(vehicle, route, paths, time);
          return forecast;
        },
      },
    };
    const conflict = new TrafficConflict();
    const limit = () => conflict.speedLimit(cop, [car], ctx, 24);
    return { ctx, car, cop, route, forecast, limit };
  }

  it('slows for a crossing but releases when the next exit turns away', () => {
    const { ctx, route, limit } = setup();
    expect(limit()).toBeLessThan(12);
    route.next = 2;
    ctx.time = 0.1;
    expect(limit()).toBe(Infinity);
  });

  it('ignores a car that crosses the line ahead after the cruiser lane bends away from it', () => {
    const { cop, ctx, car, forecast } = setup();
    car.pos.set(-14, 16);
    const other = [line(0, -18, 16, 50, 0)];
    ctx.traffic!.forecast = (vehicle, time) => {
      forecast.update(vehicle, { path: 0, seg: 0, s: 4, next: -1, red: false }, other, time);
      return forecast;
    };
    const view = (dx: number, lo = 0, hi = 0, passing = false) => ({
      path: finish({
        kind: 'lane', edgeId: 'test', junction: -1, rank: 1, speedCap: 30, ring: null,
        xs: [0, 0, dx], zs: [0, 6, 26], tx: [0, 0, dx], tz: [6, 6, 20],
      }, 3, [])!, s: 0, seg: 0, lo, hi, passing,
    });
    const limit = (rail: ReturnType<typeof view>) => new TrafficConflict().speedLimit(cop, [car], ctx, 24, undefined, rail);
    expect(new TrafficConflict().speedLimit(cop, [car], ctx, 24)).toBeLessThan(12);
    expect(limit(view(0))).toBeLessThan(12);
    expect(limit(view(60))).toBe(Infinity);
    expect(limit(view(60, -20, 20))).withContext('the strip of a wide move reaches the car').toBeLessThan(12);
  });

  it('keeps braking for an oncoming car while it passes, though it lets go of one going its way', () => {
    const { cop, ctx, car, forecast } = setup();
    const rail = {
      path: finish({
        kind: 'lane', edgeId: 'test', junction: -1, rank: 1, speedCap: 30, ring: null,
        xs: [0, 0, 60], zs: [0, 6, 26], tx: [0, 0, 60], tz: [6, 6, 20],
      }, 3, [])!, s: 0, seg: 0, lo: 0, hi: 0, passing: true,
    };
    const limit = (z: number, dz: number) => {
      car.pos.set(-14, z);
      car.angle = Math.atan2(50, dz);
      const other = [line(0, -18, z - dz * 4 / 50, 50, dz)];
      ctx.traffic!.forecast = (vehicle, time) => {
        forecast.update(vehicle, { path: 0, seg: 0, s: 4, next: -1, red: false }, other, time);
        return forecast;
      };
      return new TrafficConflict().speedLimit(cop, [car], ctx, 24, undefined, rail);
    };
    expect(limit(18, -8)).toBeLessThan(12);
    expect(limit(14, 8)).toBe(Infinity);
  });

  it('does not brake for a red light on the crossing road or a separate deck', () => {
    const { ctx, route, car, limit } = setup();
    route.red = true;
    expect(limit()).toBe(Infinity);
    route.red = false;
    car.roadY = 7;
    ctx.time = 0.2;
    expect(limit()).toBe(Infinity);
  });

  it('shares relative motion for 100 ms and stops at the last known exit', () => {
    const { car, route, forecast } = setup();
    forecast.update(car, route, paths, 0);
    expect(forecast.dx(1.5)).toBeCloseTo(18);
    car.speed = 8;
    forecast.update(car, route, paths, 0.05);
    expect(forecast.dx(1.5)).toBeCloseTo(18);
    forecast.update(car, route, paths, 0.1);
    expect(forecast.dx(1.5)).toBeCloseTo(12);
    route.next = 2;
    forecast.update(car, route, paths, 0.11);
    expect(forecast.dx(1.5)).toBeCloseTo(6);
    expect(forecast.dz(1.5)).toBeCloseTo(6);
    route.next = -1;
    forecast.update(car, route, paths, 0.12);
    expect(forecast.dx(1.5)).toBeCloseTo(6);
    expect(forecast.dz(1.5)).toBe(0);
  });
});
