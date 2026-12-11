import { CONFIG } from '../../models/constants';
import type { GameStateService } from '../game-state.service';
import type { GraphicsService } from '../graphics.service';
import { chunkMarkerWorld, ServiceMarkers } from './service-markers';

describe('vault bank placement', () => {
  it('uses four distinct brands and follows a vault marker snapped into another chunk', () => {
    const hx = -7, hz = -4;
    const state = { homeChunkX: () => hx, homeChunkY: () => hz } as GameStateService;
    const markers = new ServiceMarkers({} as GraphicsService, state);
    const chunk = CONFIG.CHUNK;
    const world = { x: 0, z: 0 };
    const brands = new Set<number>();
    let shifted = false;
    for (const dx of [-13, 12]) for (const dz of [-13, 12]) {
      const cx = hx + dx, cz = hz + dz;
      chunkMarkerWorld(state, cx, cz, world);
      const x = Math.round(world.x / chunk), z = Math.round(world.z / chunk);
      const branch = markers.vaultBranchSpot(x, z, CONFIG.ROAD_W / 2, chunk / 2);
      expect(branch).not.toBeNull();
      if (!branch) continue;
      expect(x * chunk + branch.gx).toBeCloseTo(world.x);
      expect(z * chunk + branch.gz).toBeCloseTo(world.z);
      brands.add(branch.brand);
      if (x === cx && z === cz) continue;
      shifted = true;
      expect(markers.vaultBranchSpot(cx, cz, CONFIG.ROAD_W / 2, chunk / 2)).toBeNull();
    }
    expect(brands.size).toBe(4);
    expect(shifted).toBeTrue();
  });
});
