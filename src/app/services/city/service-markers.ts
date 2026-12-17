import { SERVICE_ZONE_R } from './street-service-zone';
import { GraphicsService } from '../graphics.service';
import { GameStateService } from '../game-state.service';
import type { ServiceZone } from '../city.service';
import { CONFIG } from '../../models/constants';
import { hash2 } from '../../models/utils';
import { hasArm, nearestStreetPoint2D, ROAD_LINE, type StreetPoint2D } from '../../models/road-grid';
import { gridServiceAt, nearestGridService, SERVICE_SPACING_CHUNKS } from '../../models/service-grid';
import { Buckets } from './buckets';
import { LAYER } from './geometry';

export interface MarkerSpot { gx: number; gz: number; isXRoad: boolean; side: number; }
export interface VaultBranchSpot extends MarkerSpot { brand: number }

interface ChunkMarker { isHome: boolean; isSafe: boolean; isRepair: boolean; }

const MARK: ChunkMarker = { isHome: false, isSafe: false, isRepair: false };
const SPOT: MarkerSpot = { gx: 0, gz: 0, isXRoad: false, side: 1 };
const SNAP2: StreetPoint2D = { x: 0, z: 0, alongX: false, i: 0, j: 0, dist: 0 };
const GZ_MULT = 0.85;
const HOME_SPOT: MarkerSpot = { gx: 0, gz: 0, isXRoad: false, side: 1 };

export const MARKER_SIZE = 9;
const MARKER_HALF = MARKER_SIZE / 2;

interface HomeCacheEntry { cx: number; cy: number; gx: number; gz: number; isXRoad: boolean; side: number; }
let homeCache: HomeCacheEntry | null = null;

function resolveMarker(gameState: GameStateService, cx: number, cy: number, m: ChunkMarker): ChunkMarker {
  const hx = gameState.homeChunkX();
  const hy = gameState.homeChunkY();
  const svc = gridServiceAt(cx, cy, hx, hy);
  m.isHome = cx === hx && cy === hy;
  m.isSafe = svc === 'safe';
  m.isRepair = svc === 'repair';
  return m;
}

function setSpot(out: MarkerSpot, gx: number, gz: number, isXRoad: boolean, side: number): MarkerSpot {
  out.gx = gx;
  out.gz = gz;
  out.isXRoad = isXRoad;
  out.side = side;
  return out;
}

function armSpot(cx: number, cy: number, vertical: boolean, along: number, s: number, rw: number, out: MarkerSpot): MarkerSpot | null {
  if (vertical) return hasArm(cx, cy, 0, along) ? setSpot(out, s * (rw - 3.5), along, false, s) : null;
  return hasArm(cx, cy, along, 0) ? setSpot(out, along, s * (rw - 3.5), true, s) : null;
}

function clampAlong(v: number, lo: number, edge: number): number {
  return Math.min(Math.max(v, lo + edge), lo + ROAD_LINE - edge);
}

function snapSpotCells(cx: number, cy: number, px: number, pz: number, side: number, rw: number, edge: number, out: MarkerSpot): MarkerSpot {
  const p = nearestStreetPoint2D(px, pz, SNAP2);
  const ox = cx * CONFIG.CHUNK;
  const oz = cy * CONFIG.CHUNK;
  if (p.alongX) {
    const gx = clampAlong(p.x, p.i * ROAD_LINE, edge);
    const sd = Math.sign(pz - p.z) || side;
    return setSpot(out, gx - ox, p.z - oz + sd * (rw - 3.5), true, sd);
  }
  const gz = clampAlong(p.z, p.j * ROAD_LINE, edge);
  const sd = Math.sign(px - p.x) || side;
  return setSpot(out, p.x - ox + sd * (rw - 3.5), gz - oz, false, sd);
}

function defaultSpotCells(cx: number, cy: number, s: number, along: number, rw: number, half: number, out: MarkerSpot): MarkerSpot {
  return armSpot(cx, cy, true, along, s, rw, out)
    ?? armSpot(cx, cy, false, along, s, rw, out)
    ?? armSpot(cx, cy, true, -along, s, rw, out)
    ?? armSpot(cx, cy, false, -along, s, rw, out)
    ?? snapSpotCells(cx, cy, cx * CONFIG.CHUNK + s * (rw - 3.5), cy * CONFIG.CHUNK + along, s, rw, half * GZ_MULT, out);
}

export function markerSpot(cx: number, cy: number, homeLike: boolean, isSafe: boolean, isRepair: boolean,
                           rw: number, half: number, out: MarkerSpot): MarkerSpot {
  const hs = hash2(cx + 811, cy - 97);
  const hg = hash2(cx - 431, cy + 613);
  const s = homeLike ? (hash2(cx, cy) > 0.5 ? 1 : -1) : (isSafe ? (hs > 0.5 ? 1 : -1) : (isRepair ? (hg > 0.5 ? 1 : -1) : (hs > 0.5 ? 1 : -1)));

  const gzRand = homeLike ? hash2(cx * 2, cy * 2) : (isSafe ? hash2(cx, cy) : hash2(cy, cx));
  const along = half * GZ_MULT * (gzRand > 0.5 ? 1 : -1);

  return defaultSpotCells(cx, cy, s, along, rw, half, out);
}

const WORLD_SPOT: MarkerSpot = { gx: 0, gz: 0, isXRoad: false, side: 1 };
const VAULT_CHUNK = { cx: 0, cy: 0 };

/** Posição no mundo do holograma pintado na rua do chunk — a mesma conta de `ServiceMarkers.place`. */
export function chunkMarkerWorld(gameState: GameStateService, cx: number, cy: number, out: { x: number; z: number }): void {
  const m = resolveMarker(gameState, cx, cy, MARK);
  const spot = markerSpot(cx, cy, m.isHome, m.isSafe, m.isRepair,
    CONFIG.ROAD_W / 2, CONFIG.CHUNK / 2, WORLD_SPOT);
  out.x = cx * CONFIG.CHUNK + spot.gx;
  out.z = cy * CONFIG.CHUNK + spot.gz;
}

export function homeMarkerSpot(gameState: GameStateService, rw: number, half: number, out: MarkerSpot): MarkerSpot {
  const cx = gameState.homeChunkX();
  const cy = gameState.homeChunkY();
  if (!homeCache || homeCache.cx !== cx || homeCache.cy !== cy) {
    const spot = markerSpot(cx, cy, true, false, false, rw, half, out);
    homeCache = { cx, cy, gx: spot.gx, gz: spot.gz, isXRoad: spot.isXRoad, side: spot.side };
  }
  out.gx = homeCache.gx;
  out.gz = homeCache.gz;
  out.isXRoad = homeCache.isXRoad;
  out.side = homeCache.side;
  return out;
}

export function isInsideHomeFootprint(gameState: GameStateService, wx: number, wz: number): boolean {
  const spot = homeMarkerSpot(gameState, CONFIG.ROAD_W / 2, CONFIG.CHUNK / 2, HOME_SPOT);
  const dx = wx - (gameState.homeChunkX() * CONFIG.CHUNK + spot.gx);
  const dz = wz - (gameState.homeChunkY() * CONFIG.CHUNK + spot.gz);
  return Math.abs(dx) <= MARKER_HALF && Math.abs(dz) <= MARKER_HALF;
}

export class ServiceMarkers {
  constructor(private graphics: GraphicsService, private gameState: GameStateService) {}

  vaultBranchSpot(cx: number, cy: number, rw: number, half: number): VaultBranchSpot | null {
    const hx = this.gameState.homeChunkX(), hy = this.gameState.homeChunkY();
    const size = CONFIG.CHUNK;
    nearestGridService('safe', cx * size, cy * size, hx, hy, size, VAULT_CHUNK);
    const dx = VAULT_CHUNK.cx - cx, dz = VAULT_CHUNK.cy - cy;
    if (Math.abs(dx) > 2 || Math.abs(dz) > 2) return null;
    const spot = markerSpot(VAULT_CHUNK.cx, VAULT_CHUNK.cy, false, true, false, rw, half, WORLD_SPOT);
    const gx = dx * size + spot.gx, gz = dz * size + spot.gz;
    if (Math.abs(gx) >= half || Math.abs(gz) >= half) return null;

    const col = Math.floor((VAULT_CHUNK.cx - hx) / SERVICE_SPACING_CHUNKS) & 1;
    const row = Math.floor((VAULT_CHUNK.cy - hy) / SERVICE_SPACING_CHUNKS) & 1;
    return { ...spot, gx, gz, brand: col + row * 2 };
  }

  place(bk: Buckets, cx: number, cy: number, rw: number, half: number, chunkServices: ServiceZone[]): void {
    const m = resolveMarker(this.gameState, cx, cy, MARK);
    const { isHome, isSafe, isRepair } = m;

    if (isHome || isSafe || isRepair) {
      const type = isHome ? 'home' : (isSafe ? 'safe' : 'repair');
      const spot = markerSpot(cx, cy, isHome, isSafe, isRepair, rw, half, SPOT);
      drawServiceMarker(bk, this.graphics, type, spot.gx, spot.gz, spot.isXRoad);
      chunkServices.push({ type, x: cx * CONFIG.CHUNK + spot.gx, z: cy * CONFIG.CHUNK + spot.gz, r: SERVICE_ZONE_R });
    }
  }
}

export { SERVICE_ZONE_R } from './street-service-zone';

export function drawServiceMarker(bk: Buckets, graphics: GraphicsService, type: ServiceZone['type'],
                                  gx: number, gz: number, isXRoad: boolean, yaw = 0, zoneHeight = 0.06): void {
  const isHome = type === 'home', isSafe = type === 'safe', isRepair = type === 'repair';
  const color = isHome ? 'neonYellow' : (isSafe ? 'neonGreen' : 'neonCyan');
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const at = (draw: (x: number, z: number) => void, x: number, z: number): void => {
    if (yaw === 0) { draw(x, z); return; }
    const ox = x - gx, oz = z - gz;
    draw(gx + ox * cos + oz * sin, gz - ox * sin + oz * cos);
  };
  const cyl = graphics.geo['cyl'];

  bk.quad(`${type}Zone`, gx, zoneHeight, gz, MARKER_SIZE, MARKER_SIZE, yaw);

  if (isXRoad) {
    bk.box(color, gx, 4.2, gz, 0.5, 0.5, 9, yaw);
    at((x, z) => bk.geo('metal', cyl, x, 2.2, z, 0.3, 4.4, 0.3, yaw), gx, gz - 4);
    at((x, z) => bk.geo('metal', cyl, x, 2.2, z, 0.3, 4.4, 0.3, yaw), gx, gz + 4);
  } else {
    bk.box(color, gx, 4.2, gz, 9, 0.5, 0.5, yaw);
    at((x, z) => bk.geo('metal', cyl, x, 2.2, z, 0.3, 4.4, 0.3, yaw), gx - 4, gz);
    at((x, z) => bk.geo('metal', cyl, x, 2.2, z, 0.3, 4.4, 0.3, yaw), gx + 4, gz);
  }

  const hy = 7.0;
  bk.in(LAYER.mobiliario, () => {
    const r_box = (c: string, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
      if (isXRoad) {
        const ox = x - gx;
        const oz = z - gz;
        at((wx, wz) => bk.box(c, wx, y, wz, sz, sy, sx, yaw), gx - oz, gz + ox);
      } else {
        at((wx, wz) => bk.box(c, wx, y, wz, sx, sy, sz, yaw), x, z);
      }
    };

    if (isRepair) {
      r_box('neonCyan', gx, 5.6, gz, 0.5, 2.2, 0.5);
      r_box('neonCyan', gx, 6.9, gz, 1.6, 0.5, 0.5);
      r_box('neonCyan', gx, hy, gz, 0.2, 2.0, 0.1);
      r_box('neonCyan', gx - 0.3, hy + 1.0, gz, 0.2, 0.6, 0.1);
      r_box('neonCyan', gx + 0.3, hy + 1.0, gz, 0.2, 0.6, 0.1);
      r_box('neonCyan', gx, hy + 0.7, gz, 0.8, 0.2, 0.1);
    }
    if (isSafe) {
      r_box('neonGreen', gx, 5.6, gz, 2.2, 0.5, 0.5);
      r_box('neonGreen', gx, hy, gz, 0.1, 2.0, 0.1);
      r_box('neonGreen', gx, hy + 0.7, gz, 1.0, 0.2, 0.1);
      r_box('neonGreen', gx, hy, gz, 1.0, 0.2, 0.1);
      r_box('neonGreen', gx, hy - 0.7, gz, 1.0, 0.2, 0.1);
      r_box('neonGreen', gx - 0.4, hy + 0.35, gz, 0.2, 0.5, 0.1);
      r_box('neonGreen', gx + 0.4, hy - 0.35, gz, 0.2, 0.5, 0.1);
    }
    if (isHome) {
      r_box(color, gx, 6.9, gz, 2.2, 0.5, 0.5);
      r_box(color, gx, 5.6, gz, 0.5, 2.2, 0.5);
      r_box(color, gx, hy, gz, 1.4, 1.2, 0.1);
      r_box(color, gx, hy + 0.7, gz, 1.8, 0.2, 0.1);
      r_box(color, gx, hy + 0.9, gz, 1.4, 0.2, 0.1);
      r_box(color, gx, hy + 1.1, gz, 1.0, 0.2, 0.1);
      r_box(color, gx, hy + 1.3, gz, 0.6, 0.2, 0.1);
    }
  });
}
