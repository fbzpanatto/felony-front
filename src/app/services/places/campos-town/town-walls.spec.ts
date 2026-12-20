import '../../challenges/mountain/campos-fixture';
import { Vector2 } from 'three';
import { CAMPOS_TOP as top } from '../../../models/world-descriptor';
import { Vehicle } from '../../../models/vehicle';
import { drain } from '../../city/street-pacer';
import { TownDeck } from './town-deck';
import { loadTown } from './town-loader';
import { townRoad } from './town-road';
import { TownBarriers } from './town-walls';

describe('Campos roadside contacts', () => {
  it('resolves both faces of an inside corner in one step', () => {
    const edges = new TownBarriers();
    edges.add(-5, 0, 0, 0);
    edges.add(0, 0, 0, 5);
    const pos = new Vector2(-.8, .9), normal = new Vector2();
    expect(edges.collide(pos, 1, normal)).toBeTrue();
    expect(pos.x).toBeCloseTo(-1, 6);
    expect(pos.y).toBeCloseTo(1, 6);
    expect(normal.dot(new Vector2(-2, 1).normalize())).toBeCloseTo(1, 6);
    expect(edges.collide(pos, 1, normal)).toBeFalse();
  });

  it('follows the curb on the far side of a tile seam and samples town gutters beyond the portal', async () => {
    const world = await loadTown();
    const left = world.pack.tile(0, 0)!, right = world.pack.tile(1, 0)!;
    const a = new TownBarriers(), b = new TownBarriers();
    a.add(235, -100, 240, -100);
    b.add(240, -100, 245, -100);
    world.barriers.set(left, a);
    world.barriers.set(right, b);
    const pos = new Vector2(top.x + 240.2, top.z - 99.1), normal = new Vector2();
    expect(world.collide(pos, 1, normal)).toBeTrue();
    expect(normal.x).toBeCloseTo(0, 6);
    expect(pos.y - top.z).toBeCloseTo(-99, 6);
    expect(world.collide(pos, 1, normal)).toBeFalse();

    const deck = new TownDeck();
    const streets = drain(townRoad(world.pack, left, new TownBarriers(), world.route!.sections[1]));
    for (const i of streets.spans) deck.add(streets.sections[i], streets.sections[i+1]);
    world.decks.set(left, deck);
    const car = new Vehicle('player', 'sedan', 0);
    car.pos.set(top.x - 124.9796434, top.z + 96.5172605);
    world.support(car);
    const hit = { offset: -Infinity, nx: 0, nz: 0 };
    car.gutterProbe!(car.pos.x, car.pos.y, hit);
    expect(hit.offset).toBeCloseTo(.35, 3);
    expect(Math.hypot(hit.nx, hit.nz)).toBeCloseTo(1, 6);
  });
});
