import { loadCampos } from '../../challenges/mountain/campos-data';
import { TownPack, type TownManifest, type TownTile } from './town-pack';
import { TownWorld } from './town-world';

const URL = '/assets/places/campos-town/v1/';

async function json<T>(file: string): Promise<T> {
  const response = await fetch(URL + file);
  if (!response.ok) throw new Error('Campos: ' + file + ' HTTP ' + response.status);
  return response.json();
}

export async function loadTown() {
  const [manifest] = await Promise.all([json<TownManifest>('manifest.json'), loadCampos()]);
  const tiles: TownTile[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (cursor < manifest.tiles.length) {
      const n = cursor++, { i, j } = manifest.tiles[n];
      tiles[n] = await json<TownTile>(`t_${i}_${j}.json`);
    }
  }));
  return new TownWorld(new TownPack(manifest, tiles));
}
