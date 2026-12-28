import { drain } from '../../city/street-pacer';
import { TownDeck } from '../campos-town/town-deck';
import { TownGrade } from '../campos-town/town-grade';
import { joinLevels, TOWN_WIDTHS, TownPack } from '../campos-town/town-pack';
import { townPavementMeshes } from '../campos-town/town-pavement';
import { townRoad } from '../campos-town/town-road';
import { TownBarriers } from '../campos-town/town-walls';
import { TownWorld } from '../campos-town/town-world';

describe('Wheels on a viaduct', () => {
  it('stay on the asphalt beside a ramp that climbs to it', () => {
    const deck = { highway: 'primary', oneWay: true, lanes: 2, bridge: 'yes', level: 1 };
    const tile = { i: 0, j: 0, minX: -240, minZ: -180, h: new Array(49 * 37).fill(0), roads: [
      [1, 1, 2, -10000, 1000, 0, -1000, 1000, 0], [1, 2, 3, -1000, 1000, 0, 0, 1000, 0], [1, 3, 4, 0, 1000, 0, 10000, 1000, 0],
      [2, 5, 6, -10000, 100, 1800, -2000, 900, 360], [2, 6, 3, -2000, 900, 360, 0, 1000, 0],
    ] as const };
    const manifest = { place: 'sao-paulo', version: 1, transform: { altitudeOffsetM: 0 }, features: [], tiles: [tile], roads: { 1: deck, 2: deck } };
    const ground = new TownPack(manifest, [tile]), viaduct = new TownPack(manifest, [{ ...tile }], TOWN_WIDTHS, 1);
    joinLevels([ground, viaduct]);
    const world = new TownWorld(ground, { x: 0, y: 0, z: 0 }, null, [viaduct]), own = viaduct.tile(0, 0)!, support = new TownDeck();
    const road = drain(townRoad(viaduct, own, new TownBarriers(), undefined, new TownGrade(viaduct)));
    for (const k of road.spans) support.add(road.sections[k], road.sections[k + 1]);
    drain(townPavementMeshes(road, support));
    world.decks.set(own, support);
    for (const x of [-20, -16, -12, -8]) for (let z = -5; z < 7; z += .25) {
      world.atHeight(9.8);
      expect(world.groundY(x, z)).withContext(`${x},${z}`).toBeCloseTo(support.pavementY(x, z), 3);
    }
  });
});
