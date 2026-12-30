import { Vector2 } from 'three';
import type { Vehicle } from '../../../models/vehicle';
import { blowGrass, grassWindUniforms } from './grass-wind';

describe('Air over the grass', () => {
  const car = (x: number, speed: number) => ({ pos: new Vector2(x, 0), vel: new Vector2(0, speed), roadY: 3 }) as Vehicle;
  const run = () => grassWindUniforms.carsRun.value.map(v => v.w);

  afterEach(() => blowGrass(null));

  it('follows the player and the moving cars around them, and lets go of the ones that left', () => {
    const player = car(0, 30);
    blowGrass(player, [player, car(10, 20), car(20, 0), car(500, 40)], undefined, [car(-15, 25)]);
    expect(run()).toEqual([1, 1, 1, 0]);
    expect(grassWindUniforms.carsRun.value[0].z).toBe(30);
    expect(grassWindUniforms.carsAt.value[0].w).toBeGreaterThan(.8);
    blowGrass(player, Array.from({ length: 9 }, (_, k) => car(k + 1, 20)));
    expect(run()).toEqual([1, 1, 1, 1]);
    blowGrass(car(0, 0));
    expect(run()).toEqual([1, 0, 0, 0]);
    expect(grassWindUniforms.carsAt.value[0].w).toBe(0);
    blowGrass(null);
    expect(run()).toEqual([0, 0, 0, 0]);
  });
});
