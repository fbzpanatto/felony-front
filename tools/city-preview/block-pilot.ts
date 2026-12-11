import { SIDEWALK_H } from '../../src/app/models/city-levels';
import { Faces, block, cached, merged } from '../../src/app/services/city/building-kit';
import { crownGeo, shrubGeo, trunkGeo } from '../../src/app/services/city/flora';
import { buildUnit, type ShopPlan, type ShopSink } from '../../src/app/services/city/shophouse';
import { LATIN } from '../../src/app/services/city/styles/latin';
import type { BuildingStyle } from '../../src/app/services/city/styles/style';

const west = { x: -15, z: 1, sx: 8, sz: 12 };
const frontage = { x: -6.5, z: 1, sx: 9, sz: 12 };
const corner = { x: 2, z: 1, sx: 8, sz: 12 };
const east = { x: 1, z: -11, sx: 10, sz: 12 };

export function buildBlockPilot(sink: ShopSink, baseline: boolean): void {
  const shop = (plan: ShopPlan, seed: number, wall: BuildingStyle['walls'][number], onZ = true): void => {
    buildUnit(sink, plan, onZ, 1, seed, true, true, true, { ...LATIN, walls: [wall] });
  };
  shop({ type: baseline ? 'shop' : 'colonial', rect: west, floors: baseline ? 2 : 1 }, 11, ['laWhite', 'laBlue']);
  shop({ type: 'shop', rect: corner, floors: baseline ? 2 : 4 }, 9, ['laBrick', 'laTrimConcrete']);
  shop({ type: 'shop', storefrontPilot: 'bookshop', rect: east, floors: 2 }, 19, ['laWallOchre', 'laTrimOchre'], false);
  if (baseline) {
    shop({ type: 'shop', rect: frontage, floors: 2 }, 24, ['laWallGreen', 'laTrimGreen']);
    return;
  }

  const paving = cached('block-pilot-paving', () => {
    const f = new Faces();
    f.poly([[-3.85, 0, 8.8], [3.85, 0, 8.8], [3.85, 0, -3], [-3.85, 0, -3]]);
    f.poly([[-4.2, 0, -3], [4.2, 0, -3], [4.2, 0, -10.5], [-4.2, 0, -10.5]]);
    return f.build();
  });
  sink.geo('parkTile', paving, -6.5, SIDEWALK_H + 0.006, 0, 1, 1, 1, 0);
  const bench = cached('block-pilot-bench', () => merged([
    block(0, 0.46, 0, 1.9, 0.08, 0.46), block(0, 0.79, -0.19, 1.9, 0.34, 0.08),
    block(-0.71, 0.22, 0, 0.1, 0.44, 0.4), block(0.71, 0.22, 0, 0.1, 0.44, 0.4),
  ]));
  sink.geo('shopWood', bench, -6.55, SIDEWALK_H, 5.5, 1, 1, 1, Math.PI / 2);
  const treeX = -8.4, treeZ = 3.7;
  sink.box('parkSoil', treeX, SIDEWALK_H + 0.06, treeZ, 1.85, 0.12, 1.85);
  sink.geo('treeBark', trunkGeo('round'), treeX, SIDEWALK_H + 0.12, treeZ, 1.3, 2.35, 1.3, 0);
  sink.geo('treeGreen', crownGeo('round', 0), treeX, SIDEWALK_H + 2.75, treeZ, 2.2, 2, 2.2, 0);
  for (const [x, z] of [[-9.55, -5.7], [-3.45, 1.8]]) {
    sink.box('parkSoil', x, SIDEWALK_H + 0.07, z, 1.45, 0.14, 5.2);
    for (const dz of [-1.65, 0, 1.65]) sink.geo('shrubGreen', shrubGeo(0), x, SIDEWALK_H + 0.14, z + dz, 0.83, 0.78, 0.83, 0);
  }
}

export function checkBlockPilotBudget(): void {
  const measure = (baseline: boolean) => {
    let triangles = 0;
    let instances = 0;
    buildBlockPilot({
      proceduralOnly: true,
      box: () => { triangles += 12; instances++; },
      geo: (_key, geometry) => {
        triangles += geometry.getIndex()!.count / 3;
        instances++;
      },
    }, baseline);
    return { triangles, instances };
  };
  const before = measure(true);
  const after = measure(false);
  if (after.triangles > before.triangles || after.instances > before.instances) {
    throw new Error(`Block pilot exceeded the original budget: ${JSON.stringify({ before, after })}`);
  }
}
