import type { DistrictBounds, DistrictPoint } from '../../models/organic-district-geometry';
import type { StreetZone } from '../../models/organic-street-landuse';
import type { DistrictSurface } from '../../models/organic-district-surfaces';
import type { StreetPlacement } from '../../models/organic-street-parcels';
import type { StreetTileView, DriveWorld } from '../city/drive-world';
import { nearestOnPaths, type PathHit, type StreetLaneGraph } from '../traffic/street/lane-graph';
import { riverBedRing } from '../../models/world-rivers';

export const STREET_MAP_RADIUS = 1000;
export const STREET_MAP_GROUND = '#253138';
export const STREET_MAP_WIDTH = 1040;
export const STREET_MAP_HEIGHT = 620;
const PADDING = 40;
const SURFACE_BATCH_SIZE = 2048;
const ZONE_COLORS: Readonly<Record<StreetZone, string>> = {
  downtown: '#b3a78e', commercial: '#9c9482', residential: '#7a8992', suburb: '#6f8f7e', industrial: '#85796f', civic: '#8d7f9e',
};
const SURFACE_COLORS = { parcel: '#2a353c', paving: '#37434b', grass: '#234a42', asphalt: '#5c6872' };
const WATER_COLOR = '#2b6280';

export interface StreetMapView extends DistrictPoint { readonly scale: number }
export interface StreetMapLayer { readonly canvas: HTMLCanvasElement; readonly bounds: DistrictBounds }
const layers = new WeakMap<DriveWorld, StreetMapLayer>();
const tileLayers = new WeakMap<StreetTileView, StreetMapLayer | null>();

const roadLayers = new WeakMap<StreetLaneGraph, { version?: number; view: StreetMapView; roads: Path2D }>();

export function streetMapRoads(graph: StreetLaneGraph, view: StreetMapView): Path2D {
  const cached = roadLayers.get(graph);
  if (cached && cached.version === graph.version && cached.view === view) return cached.roads;
  const roads = new Path2D();
  const dx = STREET_MAP_WIDTH / (2 * view.scale) + 3, dz = STREET_MAP_HEIGHT / (2 * view.scale) + 3;
  for (const { kind, xs, zs } of graph.paths) {
    if (kind !== 'lane') continue;
    let drawing = false;
    for (let i = 1; i < xs.length; i++) {
      if (Math.max(xs[i - 1], xs[i]) < view.x - dx || Math.min(xs[i - 1], xs[i]) > view.x + dx ||
          Math.max(zs[i - 1], zs[i]) < view.z - dz || Math.min(zs[i - 1], zs[i]) > view.z + dz) {
        drawing = false;
        continue;
      }
      if (!drawing) roads.moveTo(xs[i - 1], zs[i - 1]);
      roads.lineTo(xs[i], zs[i]);
      drawing = true;
    }
  }
  roadLayers.set(graph, { version: graph.version, view, roads });
  return roads;
}

export function streetMapBounds(world: DriveWorld): DistrictBounds {
  return world.tiles ? world.extent : world.source?.physical.coverage[0] ?? world.extent;
}

export function streetMapTileLayers(world: DriveWorld, document: Document): readonly StreetMapLayer[] {
  const found: StreetMapLayer[] = [];
  let built = 0;
  for (const view of world.tiles?.values() ?? []) {
    if (!tileLayers.has(view)) {
      if (built++ > 0) continue;
      tileLayers.set(view, renderLayer(view.extent, view.surfaces, view.buildings, document, world.seed, world.river === true, false));
    }
    const layer = tileLayers.get(view);
    if (layer) found.push(layer);
  }
  return found;
}

export function streetMapContains(origin: DistrictPoint, x: number, z: number): boolean {
  return (x - origin.x) ** 2 + (z - origin.z) ** 2 <= STREET_MAP_RADIUS ** 2;
}

export function fitStreetMap(bounds: DistrictBounds, origin: DistrictPoint): StreetMapView {
  const minX = Math.min(origin.x, Math.max(bounds.minX, origin.x - STREET_MAP_RADIUS));
  const minZ = Math.min(origin.z, Math.max(bounds.minZ, origin.z - STREET_MAP_RADIUS));
  const maxX = Math.max(origin.x, Math.min(bounds.maxX, origin.x + STREET_MAP_RADIUS));
  const maxZ = Math.max(origin.z, Math.min(bounds.maxZ, origin.z + STREET_MAP_RADIUS));
  return {
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
    scale: Math.min((STREET_MAP_WIDTH - 2 * PADDING) / Math.max(1, maxX - minX),
      (STREET_MAP_HEIGHT - 2 * PADDING) / Math.max(1, maxZ - minZ)),
  };
}

export function streetMapTarget(graph: StreetLaneGraph, origin: DistrictPoint, x: number, z: number): DistrictPoint | null {
  if (!streetMapContains(origin, x, z)) return null;
  const hit: PathHit = { path: -1, s: 0, dist: 0, seg: 0 };
  if (!nearestOnPaths(graph, x, z, true, 18, 0, 0, hit)) return null;
  const path = graph.paths[hit.path];
  const i = hit.seg, s = hit.s - path.cum[i];
  const target = { x: path.xs[i] + s * path.fx[i], z: path.zs[i] + s * path.fz[i] };
  return streetMapContains(origin, target.x, target.z) ? target : null;
}

export function streetMapLayer(world: DriveWorld, document: Document): StreetMapLayer | null {
  if (!world.source) return null;
  const cached = layers.get(world);
  if (cached) return cached;
  const layer = renderLayer(streetMapBounds(world), world.source.physical.surfaces, world.buildings, document, world.seed, world.river === true);
  if (layer) layers.set(world, layer);
  return layer;
}

function renderLayer(bounds: DistrictBounds, surfaces: readonly DistrictSurface[], buildings: readonly StreetPlacement[], document: Document, seed: string, river: boolean, opaque = true): StreetMapLayer | null {
  const width = bounds.maxX - bounds.minX, height = bounds.maxZ - bounds.minZ;
  const density = Math.min(2, 3072 / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * density);
  canvas.height = Math.ceil(height * density);
  const g = canvas.getContext('2d');
  if (!g) return null;

  g.setTransform(canvas.width / width, 0, 0, canvas.height / height,
    -bounds.minX * canvas.width / width, -bounds.minZ * canvas.height / height);
  g.fillStyle = STREET_MAP_GROUND;
  if (opaque) g.fillRect(bounds.minX, bounds.minZ, width, height);
  if (river) {
    g.fillStyle = WATER_COLOR;
    g.beginPath();
    riverBedRing(seed).forEach((p, k) => {
      if (k === 0) g.moveTo(p.x / 100, p.z / 100);
      else g.lineTo(p.x / 100, p.z / 100);
    });
    g.closePath();
    g.fill();
  }
  for (const color of ['parcel', 'paving', 'grass', 'asphalt'] as const) {
    g.fillStyle = SURFACE_COLORS[color];
    let path = new Path2D(), count = 0;
    for (const { kind, finish, points, bounds: patch } of surfaces) {
      const surfaceColor = finish !== 'paving' ? finish : kind === 'parcel' ? 'parcel' : 'paving';
      if (surfaceColor !== color) continue;
      if (points?.length) {
        path.moveTo(points[0].x, points[0].z);
        for (let i = 1; i < points.length; i++) path.lineTo(points[i].x, points[i].z);
        path.closePath();
      } else {
        path.rect(patch.minX, patch.minZ, patch.maxX - patch.minX, patch.maxZ - patch.minZ);
      }
      if (++count < SURFACE_BATCH_SIZE) continue;
      g.fill(path);
      path = new Path2D();
      count = 0;
    }
    if (count) g.fill(path);
  }
  g.strokeStyle = '#1b242b';
  g.lineWidth = 0.8;
  for (const building of buildings) {
    const w = building.halfWidthCm / 100, d = building.halfDepthCm / 100;
    g.save();
    g.translate(building.xCm / 100, building.zCm / 100);
    g.rotate(-building.yaw);
    g.fillStyle = ZONE_COLORS[building.zone];
    g.fillRect(-w, -d, 2 * w, 2 * d);
    g.strokeRect(-w, -d, 2 * w, 2 * d);
    g.restore();
  }
  // Canvas can defer rasterization until the first blit.
  g.getImageData(0, 0, 1, 1);
  return { canvas, bounds };
}
