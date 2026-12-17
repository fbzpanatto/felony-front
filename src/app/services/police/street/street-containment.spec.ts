import { Vehicle } from '../../../models/vehicle';
import { boxSpacing, crestClear } from './street-containment';

describe('moving containment', () => {
  it('leaves more room at speed and on a downhill approach', () => {
    const player = new Vehicle('player', 'sedan', 0);
    const idle = boxSpacing(player);
    player.vel.set(0, 16);
    const flat = boxSpacing(player);
    expect(flat).toBeGreaterThan(idle);
    player.roadGrade = -0.12;
    expect(boxSpacing(player)).toBeGreaterThan(flat);
  });

  it('rejects a hidden front unit but accepts a constant grade', () => {
    const player = new Vehicle('player', 'sedan', 0);
    const car = new Vehicle('police', 'interceptor', 0);
    car.onPlaceRoad = player.onPlaceRoad = true;
    car.pos.set(0, 20);
    car.roadY = 2;
    expect(crestClear(player, car, (_, z) => z / 10)).toBeTrue();
    expect(crestClear(player, car, (_, z) => z < 10 ? 3 : 2)).toBeFalse();
  });
});
