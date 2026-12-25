import { Vehicle } from '../../../models/vehicle';
import { ridePlaceRoad, setPlaceRoad } from '../../game/place-support';
import { TownBarriers } from '../../places/campos-town/town-walls';
import { StreetWallSight } from './street-wall-sight';

describe('police obstacle prediction', () => {
  afterEach(() => setPlaceRoad(null));

  it('avoids an unbounded braking horizon when the wheels lose support', () => {
    const car = new Vehicle('police', 'interceptor', 0);
    car.speed = 16;
    const query = jasmine.createSpy().and.returnValue(false);
    const walls = new StreetWallSight({ collideBuildings: query });
    expect(walls.speedLimit(car, { x: 0, z: 20 }, 20, 0)).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });

  for (const side of [-1, 1]) {
    it(`rejects a shortcut across the guardrail on side ${side} and steers back with one probe`, () => {
      const rails = new TownBarriers();
      rails.add(side * 3, -20, side * 3, 30);
      const car = new Vehicle('police', 'swat', 0);
      let calls = 0;
      setPlaceRoad({
        covers: () => true, support: () => undefined, groundY: () => 0,
        collide: (pos, radius, out) => {
          calls++;
          return rails.push(pos.x, pos.y, radius, out) > 0;
        },
      });
      ridePlaceRoad(car);
      const walls = new StreetWallSight({ collideBuildings: () => { throw new Error('unexpected city query'); } });
      expect(walls.clearPath(car, side * 12, 0, car.spec.wid / 2, false, 6)).toBeFalse();
      expect(walls.clearPath(car, 0, 12, car.spec.wid / 2, false, 6)).toBeTrue();
      car.angle = side * 0.4;
      car.speed = 16;
      calls = 0;
      expect(walls.speedLimit(car, { x: 0, z: 20 }, 20, 1)).toBeLessThan(car.speed);
      expect(walls.steering * side).toBeLessThan(0);
      expect(calls).toBe(1);
      car.angle = 0;
      expect(walls.speedLimit(car, { x: 0, z: 20 }, 20, 1)).toBe(Infinity);
      expect(walls.steering).toBe(0);
    });

    it(`steers away from a grazing approach on side ${side} without braking`, () => {
      const car = new Vehicle('police', 'interceptor', 0);
      const rails = new TownBarriers();
      const edge = side * (car.spec.wid / 2 + 0.2);
      rails.add(edge, 2, edge, 4);
      setPlaceRoad({
        covers: () => true, support: () => undefined, groundY: () => 0,
        collide: (pos, radius, out) => rails.push(pos.x, pos.y, radius, out) > 0,
      });
      ridePlaceRoad(car);
      car.angle = 0;
      car.speed = 16;
      const walls = new StreetWallSight({ collideBuildings: () => null });
      expect(walls.speedLimit(car, { x: side, z: 20 }, 16, 1)).toBe(Infinity);
      expect(walls.steering * side).toBeLessThan(0);
      expect(walls.speedLimit(car, { x: -side, z: 20 }, 16, 1)).toBe(Infinity);
      expect(walls.steering).toBe(0);
    });
  }

  it('holds the brake when the front bumper is already against a barrier', () => {
    const car = new Vehicle('police', 'interceptor', 0);
    const rails = new TownBarriers();
    rails.add(-10, car.halfLen + 0.1, 10, car.halfLen + 0.1);
    setPlaceRoad({
      covers: () => true, support: () => undefined, groundY: () => 0,
      collide: (pos, radius, out) => rails.push(pos.x, pos.y, radius, out) > 0,
    });
    ridePlaceRoad(car);
    car.angle = 0;
    car.speed = 0;
    const walls = new StreetWallSight({ collideBuildings: () => null });
    expect(walls.speedLimit(car, { x: 0, z: 10 }, 6, 1)).toBe(0);
    expect(walls.speedLimit(car, { x: 0, z: -5 }, -3, 1)).toBe(Infinity);
  });

  it('brakes for a wall beyond the near probe and releases on a clear exit', () => {
    const rails = new TownBarriers();
    rails.add(-30, 24, 30, 24);
    setPlaceRoad({
      covers: () => true, support: () => undefined, groundY: () => 0,
      collide: (pos, radius, out) => rails.push(pos.x, pos.y, radius, out) > 0,
    });
    const car = new Vehicle('police', 'interceptor', 0);
    ridePlaceRoad(car);
    car.speed = 32;
    car.angle = 0;
    const walls = new StreetWallSight({ collideBuildings: () => null });
    const exit = { x: 40, z: 12 };
    expect(walls.speedLimit(car, exit, 36, 1)).toBeLessThan(car.speed);
    expect(walls.speedLimit(car, { x: 0, z: 8 }, 36, 1, true)).toBeLessThan(car.speed);
    car.angle = Math.PI / 2;
    car.pos.set(0, 12);
    expect(walls.speedLimit(car, exit, 36, 1)).toBe(Infinity);
  });

  it('leaves a wall beyond the aim to the next aim', () => {
    const rails = new TownBarriers();
    rails.add(-30, 40, 30, 40);
    rails.add(8, -10, 8, 40);
    rails.add(-8, -10, -8, 40);
    setPlaceRoad({
      covers: () => true, support: () => undefined, groundY: () => 0,
      collide: (pos, radius, out) => rails.push(pos.x, pos.y, radius, out) > 0,
    });
    const car = new Vehicle('police', 'swat', 0);
    ridePlaceRoad(car);
    car.angle = 0;
    car.speed = 24;
    const walls = new StreetWallSight({ collideBuildings: () => null });
    expect(walls.speedLimit(car, { x: 0.5, z: 16 }, 36, 1)).toBe(Infinity);
    expect(walls.speedLimit(car, { x: 0, z: 60 }, 36, 1)).toBeLessThan(car.speed);
  });

  it('uses the existing impact normal to steer away from a facade', () => {
    const car = new Vehicle('police', 'interceptor', 0);
    car.speed = 12;
    car.angle = 0.4;
    const walls = new StreetWallSight({
      collideBuildings: (pos, radius, normal) => pos.x + radius > 4 ? normal.set(-1, 0) : null,
    });
    expect(walls.speedLimit(car, { x: 10, z: 20 }, 15, 1)).toBeLessThan(car.speed);
    expect(walls.steering).toBeLessThan(0);
  });
});
