import { TILE_DEPTH_M, TILE_WIDTH_M, tileKind } from '../../models/world-descriptor';
import { pushOutOfSea } from './tile-boundary';

describe('Edge of the drivable world', () => {
  const drive = (x: number, y: number) => {
    const car = { x, y };
    return { wall: pushOutOfSea(car, .9), car };
  };

  it('leaves the streets of São Paulo open where the old city ended', () => {
    // Rua Miguel Carlos and Avenida Rangel Pestana cross these two lines.
    expect(drive(-2160.3, 620)).toEqual({ wall: null, car: { x: -2160.3, y: 620 } });
    expect(drive(-1500, 1620.4)).toEqual({ wall: null, car: { x: -1500, y: 1620.4 } });
  });

  it('stops a car at the sea', () => {
    let i = 0;
    while (tileKind(i + 1, 0) !== 'sea') i++;
    const shore = (i + .5) * TILE_WIDTH_M, { wall, car } = drive(shore - .2, .1 * TILE_DEPTH_M);
    expect(wall).toEqual(jasmine.objectContaining({ nx: -1 }));
    expect(car.x).toBeCloseTo(shore - .9);
  });
});
