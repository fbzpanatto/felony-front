import { loadCampos } from '../../challenges/mountain/campos-data';
import { TownPack, type TownManifest, type TownTile } from './town-pack';
import { TownWorld } from './town-world';

export async function loadPackData(url: string): Promise<{ manifest: TownManifest; tiles: TownTile[] }> {
  const json = async <T>(file: string): Promise<T> => {
    const response = await fetch(url + file);
    if (!response.ok) throw new Error(url + file + ' HTTP ' + response.status);
    return response.json();
  };
  const manifest = await json<TownManifest>('manifest.json');
  const tiles: TownTile[] = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (cursor < manifest.tiles.length) {
      const n = cursor++, { i, j } = manifest.tiles[n];
      tiles[n] = await json<TownTile>(`t_${i}_${j}.json`);
    }
  }));
  return { manifest, tiles };
}

export async function loadTown() {
  const [{ manifest, tiles }] = await Promise.all([loadPackData('/assets/places/campos-town/v1/'), loadCampos()]);
  return new TownWorld(new TownPack(manifest, tiles));
}
