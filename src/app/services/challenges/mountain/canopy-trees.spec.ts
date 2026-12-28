import * as T from 'three';
import { mountainRoute } from './campos-route';
import { canopyTile } from './canopy-trees';
import { TILE } from './far-view';
import { loadTrack, tracks } from './mountain-tracks';

describe('Forest on the far slopes', () => {
  for (const track of ['haruna', 'rastro'] as const) it(`stands on the ${track} relief and keeps clear of the road`, async () => {
    await loadTrack(track);
    const route = mountainRoute(track, 'down'), [x, z] = route.points[Math.floor(route.points.length / 2)];
    const matrix = new T.Matrix4(), ix = Math.floor(x / TILE), iz = Math.floor(z / TILE);
    let total = 0;
    for (let i = ix - 1; i <= ix + 1; i++) for (let j = iz - 1; j <= iz + 1; j++) {
      const tile = canopyTile(route, tracks[track].label, i, j, route.horizonAt);
      for (let n = 0; n < (tile?.count ?? 0); n++) {
        tile!.getMatrixAt(n, matrix);
        const [, , , , , height, , , , , , , cx, cy, cz] = matrix.elements;
        const near = route.sample(cx, cz), foot = cy - height / 2;
        expect(near.offset - near.radius).toBeGreaterThanOrEqual(42);
        expect(Math.abs(foot - route.horizonAt(cx, cz))).toBeLessThan(1.5);
        total++;
      }
      tile?.dispose();
    }
    expect(total).toBeGreaterThan(200);
  });
});
