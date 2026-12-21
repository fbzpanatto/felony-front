import '../../../../src/app/services/challenges/mountain/campos-fixture';
import * as T from 'three';
import { TownPack, type TownManifest, type TownTile } from '../../../../src/app/services/places/campos-town/town-pack';
import { TownWorld } from '../../../../src/app/services/places/campos-town/town-world';
import { TownStream } from '../../../../src/app/services/places/campos-town/town-stream';
import { forestAssets } from '../../../../src/app/services/places/campos-town/forest-assets';
import { houseAssets } from '../../../../src/app/services/places/campos-town/town-houses';
import { registerPilotMaterials } from '../../../../src/app/services/graphics/pilot-art';
import { encodeFarTrees } from '../../../../src/app/services/places/campos-town/far-trees';
import type { Tree } from '../../../../src/app/services/places/campos-town/forest-planting';
import { hash2 } from '../../../../src/app/models/utils';

async function main() {
  const { manifest, tiles } = (await (await fetch('/map')).json()) as { manifest: TownManifest; tiles: TownTile[] };
  const world = new TownWorld(new TownPack(manifest, tiles));
  const materials: Record<string, T.MeshStandardMaterial> = {};
  registerPilotMaterials(materials);
  const [assets, houses] = await Promise.all([forestAssets(), houseAssets()]);
  const stream = new TownStream(world, new T.Scene(), materials, assets, houses);
  const trees: Tree[] = [];
  for (const { i, j } of manifest.tiles) {
    const job = stream['build'](i, j);
    let step = job.next();
    while (!step.done) step = job.next();
    // Beyond the street range half the trees read as the same forest, at half the download and draw.
    for (const t of step.value.trees) if (hash2(Math.round(t.base.x * 7), Math.round(t.base.z * 13)) < .5) trees.push(t);
  }
  await fetch('/far-trees.bin', { method: 'POST', body: encodeFarTrees(trees) });
}

main().catch((e: Error) => fetch('/error', { method: 'POST', body: e.stack ?? String(e) }));
