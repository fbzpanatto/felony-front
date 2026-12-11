import type { StreetLandmark, StreetLandmarkKind } from './organic-street-city';
import { LANDMARK_SIZE_CM, rectDistance, type Rect } from './organic-street-density';
import type { StreetGeometry } from './organic-street-geometry';
import type { StreetLandUseAt, StreetZone } from './organic-street-landuse';
import { hashSeed, STREET_HALF_EXTENT_CM, streetEdgeSamples, streetHalfWidthsCm, type StreetEdge, type StreetNetwork, type StreetPointCm } from './organic-street-network';
import { strictlyInside } from './organic-street-parcels';
import type { StreetTile } from './organic-street-region';
import { hash2, mulberry32 } from './utils';

export const STREET_LANDMARKS_VERSION = 'organic-street-landmarks-v1';
export const LANDMARK_SETBACK_CM = { min: 300, ideal: 450, max: 600 };
export const LANDMARK_STREET_REACH_CM = 300 + 1500;

const KINDS: readonly StreetLandmarkKind[] = ['central', 'football', 'ibirapuera', 'formal', 'lake'];
const TILE_SHARE = 0.65;
const SCAN_STEP_CM = 300;
const SAMPLE_CM = 200;
const NEAR_CM = 3000;
const ZONE_RANK: Readonly<Record<StreetZone, number>> = { commercial: 0, residential: 0, suburb: 1, downtown: 2, civic: 2, industrial: 9 };

interface Box { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number }
interface Road { readonly b: number; readonly box: Box; readonly samples: readonly StreetPointCm[] }
interface Fit { readonly x: number; readonly z: number; readonly score: number }

function boxOf(points: readonly StreetPointCm[]): Box {
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

function meets(a: Box, b: Box, pad: number): boolean {
  return a.minX <= b.maxX + pad && b.minX <= a.maxX + pad && a.minZ <= b.maxZ + pad && b.minZ <= a.maxZ + pad;
}

function squareAt(x: number, z: number): { readonly rect: Rect; readonly ring: readonly StreetPointCm[] } {
  const h = LANDMARK_SIZE_CM / 2;
  return { rect: { minX: x - h, maxX: x + h, minZ: z - h, maxZ: z + h }, ring: [{ x: x - h, z: z - h }, { x: x + h, z: z - h }, { x: x + h, z: z + h }, { x: x - h, z: z + h }] };
}

function roadOf(network: StreetNetwork, edge: StreetEdge): Road {
  const samples = streetEdgeSamples(network, edge, SAMPLE_CM);
  return { b: streetHalfWidthsCm(edge.class).b, box: boxOf(samples), samples };
}

export function isIsland(face: StreetGeometry['faces'][number], edges: ReadonlyMap<string, StreetEdge>): boolean {
  const sides = face.runs.map(run => run.source.kind === 'edge' && run.source.side && run.source.edgeId ? edges.get(run.source.edgeId) : undefined);
  return sides.some(edge => edge) && sides.every(edge => !edge || edge.role === 'roundabout');
}

/** Gap between the square and the nearest street's outer kerb, or null when it crowds a street or none runs close enough. */
function frontGap(rect: Rect, roads: readonly Road[]): number | null {
  let nearest = Infinity;
  for (const road of roads) {
    if (!meets(road.box, { minX: rect.minX, maxX: rect.maxX, minZ: rect.minZ, maxZ: rect.maxZ }, road.b + LANDMARK_STREET_REACH_CM)) continue;
    for (const p of road.samples) nearest = Math.min(nearest, rectDistance(p, rect) - road.b);
  }
  return nearest >= LANDMARK_SETBACK_CM.min && nearest <= LANDMARK_STREET_REACH_CM ? nearest : null;
}

function bestFit(face: readonly StreetPointCm[], roads: readonly Road[]): Fit | null {
  const box = boxOf(face), half = LANDMARK_SIZE_CM / 2;
  const fits: Fit[] = [];
  for (let z = Math.ceil((box.minZ + half) / SCAN_STEP_CM) * SCAN_STEP_CM; z <= box.maxZ - half; z += SCAN_STEP_CM) {
    for (let x = Math.ceil((box.minX + half) / SCAN_STEP_CM) * SCAN_STEP_CM; x <= box.maxX - half; x += SCAN_STEP_CM) {
      const { rect, ring } = squareAt(x, z);
      if (!strictlyInside(ring, face)) continue;
      const gap = frontGap(rect, roads);
      if (gap !== null) fits.push({ x, z, score: Math.abs(gap - LANDMARK_SETBACK_CM.ideal) });
    }
  }
  if (!fits.length) return null;
  const best = Math.min(...fits.map(fit => fit.score));
  const near = fits.filter(fit => fit.score <= best + SCAN_STEP_CM / 2);
  return near[Math.floor(hash2(near[0]!.x, near[0]!.z) * near.length)]!;
}

function landmarkIn(worldSeed: string, tile: StreetTile, network: StreetNetwork, geometry: StreetGeometry, roads: readonly Road[], landUse: StreetLandUseAt): StreetLandmark | null {
  const seed = hashSeed(`${STREET_LANDMARKS_VERSION}/${worldSeed}`);
  if (hash2(seed + tile.i * 131, tile.j * 197 + 11) >= TILE_SHARE) return null;
  const { x: hx, z: hz } = STREET_HALF_EXTENT_CM;
  const bounds: Box = { minX: tile.i * 2 * hx - hx, maxX: tile.i * 2 * hx + hx, minZ: tile.j * 2 * hz - hz, maxZ: tile.j * 2 * hz + hz };
  const edges = new Map(network.edges.map(edge => [edge.id, edge]));
  const room = LANDMARK_SIZE_CM + 2 * LANDMARK_SETBACK_CM.min;
  const options = geometry.faces.flatMap(face => {
    const box = boxOf(face.outer);
    const inside = box.minX >= bounds.minX && box.maxX <= bounds.maxX && box.minZ >= bounds.minZ && box.maxZ <= bounds.maxZ;
    if (!inside || box.maxX - box.minX < room || box.maxZ - box.minZ < room || Math.abs(face.area2) / 2 < room * room || isIsland(face, edges)) return [];
    const fit = bestFit(face.outer, roads.filter(road => meets(road.box, box, NEAR_CM)));
    const centre = { x: (box.minX + box.maxX) / 2, z: (box.minZ + box.maxZ) / 2 };
    return fit ? [{ fit, rank: ZONE_RANK[landUse(centre).zone], order: hash2(Math.round(centre.x), Math.round(centre.z)) }] : [];
  }).sort((a, b) => a.rank - b.rank || a.order - b.order);
  const chosen = options[0];
  if (!chosen) return null;
  const kind = KINDS[Math.floor(mulberry32(hashSeed(`${STREET_LANDMARKS_VERSION}/${worldSeed}/kind/${tile.i}/${tile.j}`))() * KINDS.length)]!;
  return { id: `lm${tile.i}_${tile.j}`, kind, xCm: chosen.fit.x, zCm: chosen.fit.z, sizeCm: LANDMARK_SIZE_CM, ci: tile.i, cj: tile.j, qi: 0 };
}

/** Each tile owns at most one landmark and reads only faces that lie wholly inside it, so loading more tiles never moves it. */
export function planStreetLandmarks(worldSeed: string, tiles: readonly StreetTile[], network: StreetNetwork, geometry: StreetGeometry, landUse: StreetLandUseAt): readonly StreetLandmark[] {
  const roads = network.edges.map(edge => roadOf(network, edge));
  return tiles.flatMap(tile => landmarkIn(worldSeed, tile, network, geometry, roads, landUse) ?? []);
}
