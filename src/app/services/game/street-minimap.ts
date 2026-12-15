import { CAMPOS_TOP, TAUBATE } from '../../models/world-descriptor';
import type { DriveWorld } from '../city/drive-world';
import type { DistrictBounds } from '../../models/organic-district-geometry';
import { LaneAtlas } from '../traffic/street/lane-atlas';
import { GHOST, type StreetLaneGraph, type StreetTileLanes } from '../traffic/street/lane-graph';
import { drawMinimapMarkers, MINIMAP_PX, MINIMAP_ZOOM, type MinimapSnapshot, type WorldPointLike } from './hud';
import type { StreetGps } from './street-gps';
import { riverBedRing } from '../../models/world-rivers';
import { flyoverToeM, type StreetFlyover } from '../../models/world-overpasses';

const HALF = MINIMAP_PX / 2;
const ZOOM = MINIMAP_ZOOM;
const PAD = 4;
const ROAD_LAYERS = new Map<string, { canvas: HTMLCanvasElement; x: number; z: number }>();
const TILE_LAYERS = new WeakMap<StreetTileLanes, { canvas: HTMLCanvasElement; x: number; z: number } | null>();

const RIVER_PATHS = new Map<string, Path2D>();

function riverPath(seed: string): Path2D {
  const known = RIVER_PATHS.get(seed);
  if (known) return known;
  const path = new Path2D();
  riverBedRing(seed).forEach((p, k) => {
    if (k === 0) path.moveTo(p.x / 100, p.z / 100);
    else path.lineTo(p.x / 100, p.z / 100);
  });
  path.closePath();
  RIVER_PATHS.set(seed, path);
  return path;
}

function fillRiver(g: CanvasRenderingContext2D, seed: string, ox: number, oz: number): void {
  g.save();
  g.translate(ox, oz);
  g.scale(ZOOM, ZOOM);
  g.fillStyle = '#1d4a63';
  g.fill(riverPath(seed));
  g.restore();
}

export function streetRoadLayer(seed: string, lanes: StreetLaneGraph, bounds: DistrictBounds, document: Document, river = false) {
  const cached = ROAD_LAYERS.get(seed);
  if (cached) return cached;

  const { minX, minZ, maxX, maxZ } = bounds;
  const canvas = document.createElement('canvas');
  const width = (maxX - minX) * ZOOM, height = (maxZ - minZ) * ZOOM;
  canvas.width = Math.ceil(width) + PAD * 2;
  canvas.height = Math.ceil(height) + PAD * 2;
  const g = canvas.getContext('2d');
  if (!g) return null;
  const layer = { canvas, x: minX * ZOOM - PAD, z: minZ * ZOOM - PAD };
  g.fillStyle = '#161e29';
  g.fillRect(PAD, PAD, width, height);
  if (river) fillRiver(g, seed, -layer.x, -layer.z);
  g.strokeStyle = '#3c4554';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  for (const path of lanes.paths) {
    g.moveTo(path.xs[0]! * ZOOM - layer.x, path.zs[0]! * ZOOM - layer.z);
    for (let i = 1; i < path.xs.length; i++) g.lineTo(path.xs[i]! * ZOOM - layer.x, path.zs[i]! * ZOOM - layer.z);
  }
  g.stroke();
  g.strokeStyle = '#7d8aa3';
  g.lineWidth = 1;
  g.strokeRect(PAD, PAD, width, height);
  ROAD_LAYERS.set(seed, layer);
  return layer;
}

function tileRoadLayer(lanes: StreetTileLanes, document: Document, seed: string): { canvas: HTMLCanvasElement; x: number; z: number } | null {
  if (TILE_LAYERS.has(lanes)) return TILE_LAYERS.get(lanes)!;
  const paths = lanes.graph.paths.filter(path => !(lanes.flags[path.id]! & GHOST));
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const path of paths) {
    for (let i = 0; i < path.xs.length; i++) {
      minX = Math.min(minX, path.xs[i]!); maxX = Math.max(maxX, path.xs[i]!);
      minZ = Math.min(minZ, path.zs[i]!); maxZ = Math.max(maxZ, path.zs[i]!);
    }
  }
  const canvas = document.createElement('canvas');
  const g = paths.length ? canvas.getContext('2d') : null;
  if (!g) {
    TILE_LAYERS.set(lanes, null);
    return null;
  }
  const layer = { canvas, x: minX * ZOOM - PAD, z: minZ * ZOOM - PAD };
  canvas.width = Math.ceil((maxX - minX) * ZOOM) + PAD * 2;
  canvas.height = Math.ceil((maxZ - minZ) * ZOOM) + PAD * 2;
  g.fillStyle = '#161e29';
  g.fillRect(PAD, PAD, canvas.width - PAD * 2, canvas.height - PAD * 2);
  fillRiver(g, seed, -layer.x, -layer.z);
  g.strokeStyle = '#3c4554';
  g.lineWidth = 3.2;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  for (const path of paths) {
    g.moveTo(path.xs[0]! * ZOOM - layer.x, path.zs[0]! * ZOOM - layer.z);
    for (let i = 1; i < path.xs.length; i++) g.lineTo(path.xs[i]! * ZOOM - layer.x, path.zs[i]! * ZOOM - layer.z);
  }
  g.stroke();
  TILE_LAYERS.set(lanes, layer);
  return layer;
}

const FLYOVER_COLOR = '#d9a441';
const FLYOVER_ICON_EDGE = HALF - 9;

function drawFlyover(g: CanvasRenderingContext2D, f: StreetFlyover, ox: number, oz: number): void {
  const reach = flyoverToeM(f);
  g.strokeStyle = FLYOVER_COLOR;
  g.lineWidth = Math.max(3, f.curbM * 2 * ZOOM);
  g.lineCap = 'butt';
  g.beginPath();
  g.moveTo(ox + (f.cx - f.dx * reach) * ZOOM, oz + (f.cz - f.dz * reach) * ZOOM);
  g.lineTo(ox + (f.cx + f.dx * reach) * ZOOM, oz + (f.cz + f.dz * reach) * ZOOM);
  g.stroke();
  let x = ox + f.cx * ZOOM - HALF, z = oz + f.cz * ZOOM - HALF;
  const out = Math.hypot(x, z);
  if (out > FLYOVER_ICON_EDGE) { x *= FLYOVER_ICON_EDGE / out; z *= FLYOVER_ICON_EDGE / out; }
  g.fillStyle = '#10151e';
  g.strokeStyle = FLYOVER_COLOR;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(HALF + x, HALF + z, 7, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = FLYOVER_COLOR;
  g.fillRect(HALF + x - 4.5, HALF + z - 2.5, 9, 2);
  g.fillRect(HALF + x - 3.5, HALF + z - 0.5, 1.6, 3.5);
  g.fillRect(HALF + x + 1.9, HALF + z - 0.5, 1.6, 3.5);
}

const EXIT_COLOR = '#4fc3f7';
const EXIT_LABEL = 'SP-070';
const EXIT_HALF_W = 19;
const EXIT_HALF_H = 7;

function drawExit(g: CanvasRenderingContext2D, exit: WorldPointLike, ox: number, oz: number, label = EXIT_LABEL): void {
  let x = ox + exit.x * ZOOM - HALF, z = oz + exit.z * ZOOM - HALF;
  const k = Math.min(1, (HALF - EXIT_HALF_W - 2) / Math.abs(x), (HALF - EXIT_HALF_H - 2) / Math.abs(z));
  x *= k;
  z *= k;
  g.fillStyle = '#10151e';
  g.strokeStyle = EXIT_COLOR;
  g.lineWidth = 1.5;
  g.fillRect(HALF + x - EXIT_HALF_W, HALF + z - EXIT_HALF_H, EXIT_HALF_W * 2, EXIT_HALF_H * 2);
  g.strokeRect(HALF + x - EXIT_HALF_W, HALF + z - EXIT_HALF_H, EXIT_HALF_W * 2, EXIT_HALF_H * 2);
  g.fillStyle = EXIT_COLOR;
  g.font = 'bold 9px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, HALF + x, HALF + z + 0.5);
}

function drawAtlasRoads(g: CanvasRenderingContext2D, atlas: LaneAtlas, ox: number, oz: number, seed: string): void {
  let built = 0;
  for (const slab of atlas.slabs) {
    if (!slab.lanes) continue;
    if (!TILE_LAYERS.has(slab.lanes)) {
      if (built++ > 0) continue;
    }
    const layer = tileRoadLayer(slab.lanes, g.canvas.ownerDocument, seed);
    if (!layer) continue;
    const left = ox + layer.x, top = oz + layer.z;
    if (left > MINIMAP_PX || top > MINIMAP_PX || left + layer.canvas.width < 0 || top + layer.canvas.height < 0) continue;
    g.drawImage(layer.canvas, left, top);
  }
}

export function drawStreetMinimap(g: CanvasRenderingContext2D, world: DriveWorld, gps: StreetGps,
  target: WorldPointLike | null, x: number, z: number, cops: MinimapSnapshot['cops'], heli: MinimapSnapshot['heli'], exit: WorldPointLike | null = null): void {
  const ox = HALF - x * ZOOM, oz = HALF - z * ZOOM;
  g.fillStyle = '#10151e';
  g.fillRect(0, 0, MINIMAP_PX, MINIMAP_PX);
  if (world.lanes instanceof LaneAtlas) {
    fillRiver(g, world.seed, ox, oz);
    drawAtlasRoads(g, world.lanes, ox, oz, world.seed);
    for (const flyover of world.source?.loadedFlyovers ?? []) drawFlyover(g, flyover, ox, oz);
  } else {
    const roads = streetRoadLayer(world.seed, world.lanes, world.source?.physical.coverage[0] ?? world.extent, g.canvas.ownerDocument, world.river);
    if (roads) g.drawImage(roads.canvas, ox + roads.x, oz + roads.z);
  }

  if (target) {
    g.save();
    g.translate(ox, oz);
    g.scale(ZOOM, ZOOM);
    g.strokeStyle = '#ffc23d';
    g.lineWidth = 2.25 / ZOOM;
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    gps.trace(g);
    g.stroke();
    g.fillStyle = '#ffc23d';
    g.beginPath();
    g.arc(target.x, target.z, 3.5 / ZOOM, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  if (exit && z < TAUBATE.z + 600) drawExit(g, CAMPOS_TOP, ox, oz, 'SP-123');
  else if (exit && z < -14500) drawExit(g, TAUBATE, ox, oz, 'SP-123');
  else if (exit) drawExit(g, exit, ox, oz);
  drawMinimapMarkers(g, x, z, cops, heli);
}
