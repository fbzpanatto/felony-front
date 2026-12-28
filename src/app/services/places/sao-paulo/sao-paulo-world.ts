import { SAO_PAULO_ORIGIN } from '../../../models/world-descriptor';
import type { StreetTileLanes } from '../../traffic/street/lane-graph';
import { loadPackData } from '../campos-town/town-loader';
import { townNetwork } from '../campos-town/town-network';
import { joinLevels, TOWN_WIDTHS, TownPack } from '../campos-town/town-pack';
import { pursuitSteps } from '../campos-town/town-pursuit';
import { TownWorld } from '../campos-town/town-world';
import { checkPortal, SAO_PAULO_PORTAL_IN } from './sao-paulo-portal';
import { saoPauloLanes } from './sao-paulo-lanes';

export const SAO_PAULO_URL = '/assets/places/sao-paulo/v1/';

/** Ground pack plus one pack per bridge or tunnel level, as the client and the street authority share it. */
export async function loadSaoPaulo(): Promise<TownWorld> {
  const { manifest, tiles } = await loadPackData(SAO_PAULO_URL);
  const levels = [...new Set(Object.values(manifest.roads).map(road => road.level ?? 0))].filter(level => level).sort((a, b) => a - b);
  // Each layer owns its tile objects: decks and barriers are keyed by tile.
  const layers = levels.map(level => new TownPack(manifest, tiles.map(tile => ({ ...tile })), TOWN_WIDTHS, level));
  const world = new TownWorld(new TownPack(manifest, tiles), SAO_PAULO_ORIGIN, null, layers);
  joinLevels([world.pack, ...layers]);
  checkPortal(world.pack);
  return world;
}

export function* saoPauloTrafficSteps(world: TownWorld): Generator<void, StreetTileLanes> {
  const net = townNetwork(world, new Set([0, SAO_PAULO_PORTAL_IN]));
  yield;
  const graph = yield* pursuitSteps(world, net);
  yield;
  return saoPauloLanes(graph.traffic);
}
