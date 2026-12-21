import { DEFAULT_STREET_SEED } from './world-seed';
import { buildStreetCity, type StreetCity, type StreetCityResult } from '../../models/organic-street-city';
import { buildStreetRegion } from '../../models/organic-street-region';
import { streetEdgeSamples, streetHalfWidthsCm, type StreetEdge, type StreetNetwork } from '../../models/organic-street-network';
import type { GraphicsService } from '../graphics.service';
import { buildStreetLaneGraph } from '../traffic/street/lane-graph';
import { riverSpans } from '../../models/world-bridges';
import { measure } from './street-measure';
import { StreetCityChunkSource } from './organic-street-chunks';
import { StreetSignals } from './street-signals';
import { StreetGround } from './street-ground';
import { streetServices } from './street-services';
import { selectStreetCentralOffice, type StreetCentralOffice } from './street-central-office';
import { selectStreetCommercialReworks, type StreetCommercialRework } from './street-commercial-reworks';
import type { PreviewWorld, StreetSpawn } from './drive-world';
import { streetSidewalks } from '../pedestrians/organic-sidewalks';

export interface StreetWorld extends PreviewWorld {
  readonly source: StreetCityChunkSource;
  readonly centralOffice?: StreetCentralOffice | null;
  readonly commercialReworks?: readonly StreetCommercialRework[];
}

export { DEFAULT_STREET_SEED, measure };

export function streetSpawn(network: StreetNetwork): StreetSpawn {
  const undivided = network.edges.filter(candidate => streetHalfWidthsCm(candidate.class).m === 0);
  const straight = undivided.filter(candidate => candidate.sagittaCm === 0);
  const edge = (straight.length ? straight : undivided)
    .reduce<StreetEdge | null>((best, candidate) => !best || candidate.lengthCm > best.lengthCm ? candidate : best, null);
  if (!edge) throw new Error('Street city has no undivided edge to spawn on');
  const samples = streetEdgeSamples(network, edge);
  const mid = Math.floor(samples.length / 2);
  const before = samples[Math.max(mid - 1, 0)]!, after = samples[Math.min(mid + 1, samples.length - 1)]!;
  const at = samples[mid]!;
  const inward = !edge.oneWay && (after.x - before.x) * -at.x + (after.z - before.z) * -at.z < 0 ? -1 : 1;
  return { x: at.x / 100, z: at.z / 100, angle: Math.atan2(inward * (after.x - before.x), inward * (after.z - before.z)) };
}

function buildCity(seed: string, region: boolean): StreetCityResult {
  if (!region) return buildStreetCity(seed, measure);
  const built = buildStreetRegion(seed, measure);
  return 'status' in built ? built : built.city;
}

export function buildStreetWorld(graphics: GraphicsService, requested: string, region = false): StreetWorld {
  let seed = requested;
  let city = buildCity(seed, region);
  if ('status' in city && seed !== DEFAULT_STREET_SEED) {
    console.warn(`Street city ${seed}: ${city.reason}; falling back to ${DEFAULT_STREET_SEED}`);
    seed = DEFAULT_STREET_SEED;
    city = buildCity(seed, region);
  }
  if ('status' in city) throw new Error(`Street city ${seed}: ${city.reason}`);
  return streetWorldFrom(graphics, seed, city);
}

export function streetWorldFrom(graphics: GraphicsService, seed: string, city: StreetCity): StreetWorld {
  const spawn = streetSpawn(city.network);
  const lanes = buildStreetLaneGraph(city.network, city.geometry, riverSpans(seed, city.network, city.geometry));
  const services = streetServices(city.network, lanes, spawn);
  const centralOffice = selectStreetCentralOffice(city.parcels.placements, spawn, lanes);
  const commercialReworks = selectStreetCommercialReworks(city.parcels.placements, spawn, lanes, centralOffice?.placementId);
  const source = new StreetCityChunkSource(graphics, city, services, centralOffice, commercialReworks);
  const { extent, surfaces } = source.physical;
  return { seed, river: city.network.edges.some(edge => edge.role === 'marginal'), source, spawn, extent, ground: new StreetGround(extent, surfaces), lanes, signals: new StreetSignals(lanes, city.network),
    services, buildings: city.parcels.placements, centralOffice, commercialReworks, sidewalks: streetSidewalks(city, source.physical) };
}
