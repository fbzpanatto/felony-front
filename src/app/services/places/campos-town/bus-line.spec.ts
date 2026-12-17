import { MeshStandardMaterial } from 'three';
import { CAMPOS_TOP, TILE_DEPTH_M, TILE_WIDTH_M } from '../../../models/world-descriptor';
import { nearestOnPaths } from '../../traffic/street/lane-graph';
import { StreetGps } from '../../game/street-gps';
import { runToEnd } from '../sp070/sp070-road';
import { CAPIVARI_LINE } from './bus-line';
import { furniturePlan } from './furniture-plan';
import { minimumRadius } from './town-clearance';
import { townGround } from './town-ground';
import { loadTown } from './town-loader';
import { planLot } from './town-lots';
import { pursuitSteps } from './town-pursuit';

describe('Capivari bus line', () => {
  it('connects each shelter with a bus-compatible route including the return', async () => {
    const world = await loadTown();
    const { pack } = world;
    const graph = runToEnd(pursuitSteps(world)).traffic;
    const gps = new StreetGps(graph);
    const material = new MeshStandardMaterial();
    const checked = new Set<string>();
    const shelters: { x: number; z: number }[] = [];
    for (const [i, stop] of CAPIVARI_LINE.entries()) {
      const x = stop.x - CAMPOS_TOP.x, z = stop.z - CAMPOS_TOP.z;
      const tile = pack.tile(Math.round(x / TILE_WIDTH_M), Math.round(z / TILE_DEPTH_M))!;
      const key = tile.i + ',' + tile.j;
      if (!checked.has(key)) {
        checked.add(key);
        const { floor } = runToEnd(townGround(world, tile, material));
        const lots = (tile.terraces ?? []).map(site => planLot(pack, tile, site, floor));
        const grouped = [...new Set(lots.map(lot => lot.type))].flatMap(type => lots.filter(lot => lot.type === type));
        shelters.push(...furniturePlan(pack, tile, grouped).filter(site => site.item === 'abrigo-de-onibus'));
      }
      expect(shelters.some(site => Math.hypot(site.x - x, site.z - z) < 8)).withContext(stop.name).toBeTrue();
      expect(world.groundY(stop.x, stop.z)!).toBeCloseTo(stop.y, 0);
      const start = CAPIVARI_LINE.at(i - 1)!;
      const hit = { path: -1, seg: 0, s: 0, dist: 0 };
      expect(nearestOnPaths(graph, start.x, start.z, true, 4, 0, 0, hit)).toBeTrue();
      gps.update(1, { ...stop, minimumTurnRadius: minimumRadius('bus') }, start.x, start.z, graph.paths[hit.path].angle[hit.seg]);
      expect(gps.hasRoute).withContext(stop.name).toBeTrue();
    }
    material.dispose();
  }, 30000);
});
