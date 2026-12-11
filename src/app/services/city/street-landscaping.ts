import { SIDEWALK_H } from '../../models/city-levels';
import { GREENERY } from '../../models/greenery';
import { districtPolygonBounds } from '../../models/organic-junction-layout';
import type { StreetCity } from '../../models/organic-street-city';
import { streetEdgeFrame, type StreetSurface } from '../../models/organic-street-geometry';
import { hashSeed, STREET_HALF_EXTENT_CM, type StreetPointCm } from '../../models/organic-street-network';
import { ringsTouch, strictlyInside } from '../../models/organic-street-parcels';
import { hash2 } from '../../models/utils';
import type { Buckets } from './buckets';
import { CYPRESS, FICUS, OAK } from './flora';
import { LAYER } from './geometry';
import { fountainGeo, fountainWater, statueGeo } from './park-kit';
import { PILOT_REMAP } from './pilot-remap';
import { treeBed } from './tree-bed';

type Plot = Pick<StreetSurface, 'outer' | 'holes'>;
const ROUNDABOUT_FEATURES = ['fountain', 'statue', 'landmarkTree'] as const;
const MEDIAN_PLANTINGS = ['medianTree', 'medianRoundTree', 'medianShrub'] as const;
type RoundaboutFeature = typeof ROUNDABOUT_FEATURES[number];
type PlantingKind = RoundaboutFeature | typeof MEDIAN_PLANTINGS[number] | 'roundaboutTree' | 'shrub';

const SMALL_ISLAND_MAX_AREA_CM2 = 450 * 100 ** 2;
const SMALL_ISLAND_MAX_SPAN_CM = 5500;
const SHRUB_SPACING_CM = 240;
const MEDIAN_TREE_SPACING_CM = 850;
const MEDIAN_SHRUB_GAP_CM = 170;

const CLEARANCE_CM: Readonly<Record<PlantingKind, number>> = {
  fountain: 380,
  statue: 270,
  landmarkTree: 820,
  roundaboutTree: 400,
  medianTree: 140,
  medianRoundTree: 183,
  medianShrub: 135,
  shrub: 135,
};

export interface StreetPlanting {
  readonly at: StreetPointCm;
  readonly kind: PlantingKind;
  readonly clearanceCm: number;
}

function tileVariant<T>(choices: readonly T[], { x, z }: StreetPointCm, phase: number): T {
  const column = Math.round(x / (2 * STREET_HALF_EXTENT_CM.x));
  const row = Math.round(z / (2 * STREET_HALF_EXTENT_CM.z));
  const index = (phase + column + 2 * row) % choices.length;
  return choices[(index + choices.length) % choices.length];
}

function square({ x, z }: StreetPointCm, h: number): StreetPointCm[] {
  return [{ x: x - h, z: z - h }, { x: x + h, z: z - h }, { x: x + h, z: z + h }, { x: x - h, z: z + h }];
}

function fits(plot: Plot, at: StreetPointCm, clearance: number, round = false): boolean {
  const footprint = round ? Array.from({ length: 8 }, (_, i) => {
    const angle = i * Math.PI / 4;
    const vertexRadius = clearance / Math.cos(Math.PI / 8);
    return { x: at.x + Math.cos(angle) * vertexRadius, z: at.z + Math.sin(angle) * vertexRadius };
  }) : square(at, clearance);
  return strictlyInside(footprint, plot.outer) && !plot.holes.some(hole => ringsTouch(footprint, hole));
}

function plant(out: StreetPlanting[], plot: Plot, at: StreetPointCm, kind: PlantingKind): void {
  const clearanceCm = CLEARANCE_CM[kind];
  if (fits(plot, at, clearanceCm, kind === 'medianRoundTree')) out.push({ at, kind, clearanceCm });
}

function plantRoundabout(out: StreetPlanting[], plot: Plot, center: StreetPointCm, preferred: RoundaboutFeature): void {
  const candidates: readonly RoundaboutFeature[] = [preferred, 'fountain', 'statue'];
  const feature = candidates.find(kind => (GREENERY || kind !== 'landmarkTree') && fits(plot, center, CLEARANCE_CM[kind]));
  if (feature) out.push({ at: center, kind: feature, clearanceCm: CLEARANCE_CM[feature] });
  if (!GREENERY) return;
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const at = (r: number): StreetPointCm => ({ x: center.x + Math.cos(angle) * r, z: center.z + Math.sin(angle) * r });
    plant(out, plot, at(feature === 'landmarkTree' ? 1100 : 610), 'shrub');
    if (feature !== 'landmarkTree' && i % 2 === 1) plant(out, plot, at(1120), 'roundaboutTree');
  }
}

function plantSmallIsland(out: StreetPlanting[], plot: Plot): void {
  let a = plot.outer[0], b = a, length = 0;
  for (const [i, p] of plot.outer.entries()) {
    for (let j = i + 1; j < plot.outer.length; j++) {
      const q = plot.outer[j], distance = Math.hypot(q.x - p.x, q.z - p.z);
      if (distance <= length) continue;
      a = p;
      b = q;
      length = distance;
    }
  }
  if (length < 2 * CLEARANCE_CM.shrub) return;
  const count = Math.floor(length / (2 * SHRUB_SPACING_CM));
  for (let i = -count; i <= count; i++) {
    const t = 0.5 + i * SHRUB_SPACING_CM / length;
    const offset = (i % 2) * 65 / length;
    plant(out, plot, { x: a.x + (b.x - a.x) * t - (b.z - a.z) * offset,
      z: a.z + (b.z - a.z) * t + (b.x - a.x) * offset }, 'shrub');
  }
}

export function streetLandscaping(city: StreetCity, medians: readonly StreetSurface[]): StreetPlanting[] {
  const { network, geometry, parcels } = city;
  const islands = geometry.surfaces.filter(surface => surface.kind === 'island');
  const roundabouts = network.features.roundabouts ?? [network.features.roundabout];
  const squareFaces = new Set(city.pockets.map(pocket => pocket.faceId));
  const grass = new Map(parcels.openSpaces.map(space => [space.faceId, space]));
  const roundaboutLawns = new Set<Plot>();
  const phase = hashSeed(network.seed);
  const out: StreetPlanting[] = [];
  for (const { center, nodeIds } of roundabouts) {
    if (nodeIds.length === 0) continue;
    const plot = islands.find(island => fits(island, center, 1)) ??
      parcels.openSpaces.find(space => !squareFaces.has(space.faceId) && fits(space, center, 1));
    if (!plot) continue;
    roundaboutLawns.add(plot);
    plantRoundabout(out, plot, center, tileVariant(ROUNDABOUT_FEATURES, center, phase));
  }
  if (!GREENERY) return out;
  for (const island of islands) {
    if (!roundaboutLawns.has(island)) plantSmallIsland(out, island);
  }
  for (const face of geometry.faces) {
    const space = grass.get(face.id);
    if (!space || space.holes.length || roundaboutLawns.has(space) || squareFaces.has(face.id)) continue;
    if (Math.abs(face.area2) / 2 > SMALL_ISLAND_MAX_AREA_CM2 || face.runs.some(run => run.source.kind === 'frame')) continue;
    const { minX, maxX, minZ, maxZ } = districtPolygonBounds(space.outer);
    if (Math.max(maxX - minX, maxZ - minZ) <= SMALL_ISLAND_MAX_SPAN_CM) plantSmallIsland(out, space);
  }

  const edges = new Map(network.edges.map(edge => [edge.id, edge]));
  const nodes = new Map(network.nodes.map(node => [node.id, node]));
  const mouths = new Map(geometry.junctions.flatMap(junction => junction.mouths)
    .map(mouth => [`${mouth.edgeId}/${mouth.end}`, mouth.trimCm]));
  for (const median of medians) {
    const edge = edges.get(median.ownerId)!;
    const start = nodes.get(edge.from)!, end = nodes.get(edge.to)!;
    const midpoint = { x: (start.x + end.x) / 2, z: (start.z + end.z) / 2 };
    const stroke = edge.strokeId.slice(edge.strokeId.lastIndexOf('/') + 1);
    const kind = tileVariant(MEDIAN_PLANTINGS, midpoint, hashSeed(`${network.seed}/${stroke}/median`));
    const frame = streetEdgeFrame(start, end, edge.sagittaCm);
    const from = mouths.get(`${edge.id}/from`) ?? 0;
    const to = frame.lengthCm - (mouths.get(`${edge.id}/to`) ?? 0);
    const count = Math.max(1, Math.floor((to - from) / MEDIAN_TREE_SPACING_CM));
    const spacing = (to - from) / count;
    for (let i = 0; i < count; i++) {
      const center = from + (i + 0.5) * spacing;
      plant(out, median, frame.at(center, 0), kind);
      if (kind === 'medianShrub') {
        plant(out, median, frame.at(center - MEDIAN_SHRUB_GAP_CM, 0), kind);
        plant(out, median, frame.at(center + MEDIAN_SHRUB_GAP_CM, 0), kind);
        continue;
      }
      if (i > 0) plant(out, median, frame.at(from + i * spacing, 0), 'shrub');
    }
  }
  return out;
}

export function drawStreetPlanting(bk: Buckets, { at, kind }: StreetPlanting, origin: StreetPointCm): void {
  const x = at.x / 100 - origin.x, z = at.z / 100 - origin.z;
  if (kind === 'fountain') {
    bk.in(LAYER.mobiliario, () => {
      bk.geo('marble', fountainGeo(), x, SIDEWALK_H, z, 3.4, 1.7, 3.4);
      bk.geo('parkWater', fountainWater(), x, SIDEWALK_H, z, 3.4, 1.7, 3.4);
    });
    bk.solid(x, z, 2.5, 2.5);
    return;
  }
  if (kind === 'statue') {
    bk.in(LAYER.mobiliario, () => {
      bk.box('parkRock', x, SIDEWALK_H + 0.15, z, 4.4, 0.3, 4.4);
      bk.box('marble', x, SIDEWALK_H + 0.45, z, 3.5, 0.3, 3.5);
      bk.box('marble', x, SIDEWALK_H + 1.13, z, 2.4, 1.06, 2.4);
      bk.box('parkRock', x, SIDEWALK_H + 1.73, z, 2.7, 0.14, 2.7);
      bk.geo('patina', statueGeo(), x, SIDEWALK_H + 1.8, z, 1, 1, 1, Math.PI / 4);
    });
    bk.solid(x, z, 2.2, 2.2);
    return;
  }
  const remap = bk.remap;
  bk.remap = PILOT_REMAP;
  if (kind === 'shrub' || kind === 'medianShrub') {
    const y = kind === 'shrub' ? treeBed(bk, x, z, 1.55, 1.55) : SIDEWALK_H;
    bk.bush(0, x, y, z, 0.72, 1, 0.72, 0);
  } else {
    const look = hash2(Math.round(at.x), Math.round(at.z));
    const turn = look * Math.PI * 2;
    if (kind === 'landmarkTree') bk.plant(OAK, 0, x, SIDEWALK_H, z, 4.6, 6, 5.2, turn);
    else if (kind === 'medianTree') bk.plant(CYPRESS, 0, x, SIDEWALK_H, z, 1.6, 1.65, 3.3, turn);
    else if (kind === 'medianRoundTree') bk.plant(FICUS, 0, x, SIDEWALK_H, z, 2.2, 1.4, 1.7, turn);
    else bk.tree(Math.floor(look * 3), x, SIDEWALK_H, z, 2.7, 3.3, 3.5, turn);
    const trunkRadius = kind === 'landmarkTree' ? 0.33 : 0.2;
    bk.solid(x, z, trunkRadius, trunkRadius);
  }
  bk.remap = remap;
}
