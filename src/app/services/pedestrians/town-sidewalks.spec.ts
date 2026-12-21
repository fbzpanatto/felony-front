import { Group, Scene } from 'three';
import { drain } from '../city/street-pacer';
import { TownDeck } from '../places/campos-town/town-deck';
import { loadTown } from '../places/campos-town/town-loader';
import { townPavementMeshes } from '../places/campos-town/town-pavement';
import { townRoad } from '../places/campos-town/town-road';
import { TownBarriers } from '../places/campos-town/town-walls';
import { Sidewalks, type WalkSite } from './sidewalks';
import { townSidewalks } from './town-sidewalks';

describe('Streamed pedestrian paths', () => {
  it('keeps routes on the actual Campos sidewalks and removes them with the tile', async () => {
    const world = await loadTown(), paths = new Sidewalks(), group = new Group();
    const tile = world.pack.tile(5, -7)!, walls = new TownBarriers(), deck = new TownDeck();
    const road = drain(townRoad(world.pack, tile, walls, world.route!.sections[1], world.grade));
    const meshes = drain(townPavementMeshes(road, deck));
    drain(townSidewalks(paths, group, meshes[0].geometry, world, deck, walls));
    const sites: WalkSite[] = [], x = world.origin.x + tile.minX, z = world.origin.z + tile.minZ;
    new Scene().add(group);
    paths.nearby(x, z, 650, sites);
    expect(sites.length).toBeGreaterThan(10);
    let roads = 0;
    for (const { points } of new Set(sites.map(site => site.path))) {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        for (const t of [0, .25, .5, .75, 1]) {
          const px = a.x + t * (b.x - a.x), pz = a.z + t * (b.z - a.z);
          if (world.onRoad(px, pz) || Number.isFinite(deck.pavementY(px - world.origin.x, pz - world.origin.z))) roads++;
        }
      }
    }
    expect(roads).toBe(0);
    group.removeFromParent();
    paths.nearby(x, z, 650, sites);
    expect(sites.length).toBe(0);
    for (const mesh of meshes) mesh.geometry.dispose();
  });
});
