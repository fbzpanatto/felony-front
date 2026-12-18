import { MeshStandardMaterial } from 'three';
import { CAMPOS_TOP } from '../../../models/world-descriptor';
import { nearestOnPaths } from '../../traffic/street/lane-graph';
import { StreetGps } from '../../game/street-gps';
import { runToEnd } from '../sp070/sp070-road';
import { BUS_STOPS, CAPIVARI_LINE } from './bus-line';
import { furniturePlan } from './furniture-plan';
import { minimumRadius } from './town-clearance';
import { townGround } from './town-ground';
import { loadTown } from './town-loader';
import { planLot } from './town-lots';
import { pursuitSteps } from './town-pursuit';

describe('Campos bus circuits', () => {
  it('connects each shelter with a bus-compatible route including the return', async () => {
    const world = await loadTown();
    const { pack } = world;
    const graph = runToEnd(pursuitSteps(world)).traffic;
    const gps = new StreetGps(graph);
    const material = new MeshStandardMaterial();

    const shelters: { x: number; z: number }[] = [];
    for (const { i, j } of pack.manifest.tiles) {
      const tile = pack.tile(i, j)!;
      if (!tile.terraces?.length && !furniturePlan(pack, tile, []).some(site => site.item === 'abrigo-de-onibus')) continue;
      const { floor } = runToEnd(townGround(world, tile, material));
      const lots = (tile.terraces ?? []).map(site => planLot(pack, tile, site, floor));
      const grouped = [...new Set(lots.map(lot => lot.type))].flatMap(type => lots.filter(lot => lot.type === type));
      for (const { item, x, z, yaw } of furniturePlan(pack, tile, grouped)) {
        if (item !== 'abrigo-de-onibus') continue;
        const s = Math.sin(yaw), c = Math.cos(yaw);
        const levels = [-1.81, 1.81].flatMap(u => [-.86, .86].map(v => floor(x+u*c+v*s, z-u*s+v*c)));
        const slope = Math.max(...levels) - Math.min(...levels);
        if (slope > .24 && (slope > .34 || !CAPIVARI_LINE.some(stop =>
          Math.hypot(stop.x - CAMPOS_TOP.x - x, stop.z - CAMPOS_TOP.z - z) < 8))) continue;
        shelters.push({ x: x + CAMPOS_TOP.x, z: z + CAMPOS_TOP.z });
      }
    }
    expect(shelters.length).toBe(BUS_STOPS.length);
    for (const [i, stop] of BUS_STOPS.entries()) {
      expect(shelters.filter(site => Math.hypot(site.x - stop.shelterX, site.z - stop.shelterZ) < .1).length)
        .withContext(stop.name).toBe(1);
      expect(world.groundY(stop.x, stop.z)!).toBeCloseTo(stop.y, 0);
      const start = BUS_STOPS[i === stop.first ? stop.first + stop.size - 1 : i - 1];
      const hit = { path: -1, seg: 0, s: 0, dist: 0 };
      expect(nearestOnPaths(graph, start.x, start.z, true, 4, 0, 0, hit)).toBeTrue();
      gps.update(1, { ...stop, minimumTurnRadius: stop.wide ? minimumRadius('bus') : undefined }, start.x, start.z, graph.paths[hit.path].angle[hit.seg]);
      expect(gps.hasRoute).withContext(stop.name).toBeTrue();
    }
    material.dispose();
  }, 90000);
});
