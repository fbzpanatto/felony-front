import { Vector2 } from 'three';
import { drain } from '../../city/street-pacer';
import { joinLevels, TOWN_WIDTHS, TownPack } from '../campos-town/town-pack';
import { townRoad } from '../campos-town/town-road';
import { TownBarriers } from '../campos-town/town-walls';
import { SeamBarriers } from './level-seams';

const level = (height: number, edge: number) => ({ clearance: () => edge, streetLevel: () => height, drawnLevel: () => height }) as unknown as TownPack;

describe('Walls of a road over or under another level', () => {
  const stops = (road: number, other: number, edge: number, car: number) => {
    const walls = new SeamBarriers(level(road, 0), [level(other, edge)]);
    walls.add(-5, 0, 5, 0, false, road + .15);
    return walls.push(0, .5, .9, new Vector2(), false, undefined, car) > 0;
  };

  it('stops only the cars of its own road inside the other lanes', () => {
    expect(stops(0, 2, -2, 0)).toBeTrue();
    expect(stops(0, 2, -2, 2)).toBeFalse();
    expect(stops(0, -2, -2, -2)).toBeFalse();
  });

  it('still stops a car that drifts off the other road at its edge', () => {
    expect(stops(0, 2, 0, 2)).toBeTrue();
  });

  it('opens where both roads meet at one height', () => {
    expect(stops(0, .5, -2, 0)).toBeFalse();
  });
});

describe('Corner of a street that runs on in another level', () => {
  it('closes the kerb although only a short piece of it lies in this level', () => {
    const street = { highway: 'residential', oneWay: false, lanes: 2 };
    const tile = { i: 0, j: 0, minX: -240, minZ: -180, h: new Array(49 * 37).fill(0), roads: [
      [1, 1, 2, -10000, 0, 0, 0, 0, 0], [1, 2, 3, 0, 0, 0, 1200, 0, 0], [2, 3, 4, 1200, 0, 0, 10000, 0, 0], [3, 2, 5, 0, 0, 0, 0, 0, 10000],
    ] as const };
    const manifest = { place: 'sao-paulo', version: 1, transform: { altitudeOffsetM: 0 }, features: [], tiles: [tile],
      roads: { 1: street, 2: { ...street, bridge: 'yes', level: 1 }, 3: street } };
    const ground = new TownPack(manifest, [tile]);
    joinLevels([ground, new TownPack(manifest, [{ ...tile }], TOWN_WIDTHS, 1)]);
    const walls = new TownBarriers();
    drain(townRoad(ground, tile, walls));
    expect(walls.push(9.5, 7.1, .5, new Vector2())).toBeGreaterThan(0);
  });
});
