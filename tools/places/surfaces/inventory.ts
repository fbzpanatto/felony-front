import { CITY_TILE_RADIUS } from '../../../src/app/models/world-descriptor';
import { buildStreetStreamTile, type StreetTile } from '../../../src/app/models/organic-street-region';
import { streetEdgeSamples } from '../../../src/app/models/organic-street-network';
import { buildStreetTileCity, newStreetTileCityMemo } from '../../../src/app/models/organic-street-tile-city';
import { riverSpans } from '../../../src/app/models/world-bridges';
import { riverBankOfRow } from '../../../src/app/models/world-rivers';
import { measure } from '../../../src/app/services/city/street-measure';

export function organic(seed: string) {
  const cache = new Map<string, StreetTile>();
  const memo = newStreetTileCityMemo();
  function nets(i: number, j: number) {
    const key = i+','+j;
    const existing = cache.get(key);
    if (existing) return existing;
    const tile = buildStreetStreamTile(seed,i,j);
    if ('status' in tile) throw Error(JSON.stringify(tile));
    cache.set(key,tile);
    return tile;
  }
  const tiles = [];
  for (let j = -CITY_TILE_RADIUS; j <= CITY_TILE_RADIUS; j++) for (let i = -CITY_TILE_RADIUS; i <= CITY_TILE_RADIUS; i++) {
    const tile = nets(i,j);
    const edges = tile.network.edges.map(edge => ({ id: edge.id, role: edge.role,
      spans: streetEdgeSamples(tile.network,edge).length-1 }));
    const bridges = [];
    if (riverBankOfRow(seed,j)) {
      const city = buildStreetTileCity(seed,i,j,nets,measure,memo);
      if ('status' in city) throw Error(JSON.stringify(city));
      for (const { chain, s0, s1 } of riverSpans(seed,city.network,city.geometry)) bridges.push({ chain, s0, s1 });
    }
    tiles.push({ i,j, edges, bridges, flyover: tile.flyover });
  }
  return tiles;
}
