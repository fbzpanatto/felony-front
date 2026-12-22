import { windFarm } from './fafe-wind';
import { buildJumpBanks, rallyTile } from './fafe-event';
import type { ForestAssets } from '../../places/campos-town/forest-assets';
import { onChunkView, refreshTileViews } from '../../graphics/chunk-view-cull';
import { reliefMaterial, RELIEF_RANGE } from '../../places/campos-town/valley-haze';
import * as THREE from 'three';
import { mountainOrigin, type SerraDirection } from './campos-data';
import { mountainRoute } from './campos-route';
import { STATIC_SHADOW, markStaticShadowDirty } from '../../graphics/shadow-cache';
import { roadChunks } from '../../places/real-road/real-road';
import { disposeRoadTile, roadTile } from '../../places/real-road/road-mesh';
import { tracks, type DriftTrack } from './mountain-tracks';

const TILE = 160;
export const HORIZON_RING = 'horizon-ring';
const CELL = 20, GROWTH = 1.12, OUTER = 47, SKIRT = 150_000;
const SEGMENTS = 88 + 2 * OUTER, ROW = SEGMENTS + 1, HOLE0 = 32 + OUTER, HOLE1 = 56 + OUTER;
const RING = (() => {
  const ring = Array.from({ length: ROW }, (_, k) => (k - OUTER - 44) * CELL);
  for (let n = 1; n <= OUTER; n++) {
    ring[OUTER + 88 + n] = ring[OUTER + 87 + n] + CELL * GROWTH ** n;
    ring[OUTER - n] = -ring[OUTER + 88 + n];
  }
  // The last row runs on at the outer ground height so the sky never shows below the real horizon.
  ring[0] = -SKIRT;
  ring[ROW - 1] = SKIRT;
  return ring;
})();

function build(track: DriftTrack, direction: SerraDirection, short: boolean, materials: Record<string, THREE.Material>, assets?: ForestAssets) {
  const route = mountainRoute(track, direction, short), mesh = new THREE.Group();
  mesh.userData[STATIC_SHADOW] = true;
  if (route.stage) buildJumpBanks(route);
  const wind = route.stage ? windFarm(route) : undefined;
  const tiles = new Map<string, THREE.Group>();
  const chunks = roadChunks(route, (x, z) => Math.floor(x / TILE) + ',' + Math.floor(z / TILE));
  // Coarse surrounding ridges extend the view beyond the detailed roadside tiles; cells widen outward to ~40 km.
  const hills = new THREE.PlaneGeometry(1, 1, SEGMENTS, SEGMENTS).rotateX(-Math.PI / 2);
  const grid = hills.getAttribute('position');
  for (let k = 0; k < grid.count; k++) grid.setXYZ(k, RING[k % ROW], 0, RING[Math.floor(k / ROW)]);
  const farIndices: number[] = [];
  for (let j = 0; j < SEGMENTS; j++) for (let i = 0; i < SEGMENTS; i++) {
    if (i >= HOLE0 && i < HOLE1 && j >= HOLE0 && j < HOLE1) continue;
    const a = j * ROW + i;
    if (!(j === HOLE1 && i >= HOLE0 && i < HOLE1) && !(i === HOLE1 && j >= HOLE0 && j < HOLE1)) farIndices.push(a, a + ROW, a + 1);
    if (!(j === HOLE0 - 1 && i >= HOLE0 && i < HOLE1) && !(i === HOLE0 - 1 && j >= HOLE0 && j < HOLE1)) farIndices.push(a + 1, a + ROW, a + ROW + 1);
  }
  // Stitch the coarse ring to every vertex of the four-metre foreground mesh.
  const positions = Array.from(grid.array);
  function stitch(a: number, b: number, outer: number) {
    let previous = a;
    for (let j = 1; j <= 5; j++) {
      const next = j === 5 ? b : positions.length / 3;
      if (next !== b) {
        for (let axis = 0; axis < 3; axis++) positions.push(THREE.MathUtils.lerp(positions[a * 3 + axis], positions[b * 3 + axis], j / 5));
      }
      farIndices.push(previous, next, outer);
      previous = next;
    }
  }
  for (let k = HOLE0; k < HOLE1; k++) {
    const north = HOLE0 * ROW + k, south = HOLE1 * ROW + k;
    const west = k * ROW + HOLE0, east = k * ROW + HOLE1;
    stitch(north, north + 1, north - ROW + 1);
    stitch(south + 1, south, south + ROW);
    stitch(west + ROW, west, west + ROW - 1);
    stitch(east, east + ROW, east + 1);
  }
  hills.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  hills.deleteAttribute('normal');
  hills.setIndex(farIndices);
  const original = new THREE.MeshStandardMaterial({ color: 0x586e5a, roughness: 1 });
  const ridges = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(hills, original);
  ridges.name = HORIZON_RING;
  const stageOffset = new THREE.Vector3();
  let painted: THREE.ShaderMaterial | undefined;
  onChunkView(ridges, (_, __, ___, ____, _____, scene, view) => {
    const fog = scene.fog;
    if (!view.anime || !(fog instanceof THREE.FogExp2)) {
      ridges.material = original;
      return;
    }
    painted ??= reliefMaterial(RELIEF_RANGE, stageOffset);
    painted.uniforms['horizon'].value.copy(fog.color);
    painted.uniforms['stageDensity'].value = route.stage ? -1 : fog.density;
    ridges.material = painted;
  });
  let lastX = Infinity, lastZ = Infinity;
  function update(x: number, z: number) {
    const cx = Math.floor(x / TILE), cz = Math.floor(z / TILE);
    if (cx === lastX && cz === lastZ) return;
    lastX = cx;
    lastZ = cz;
    mesh.clear();
    ridges.position.set((cx + 0.5) * TILE, 0, (cz + 0.5) * TILE);
    stageOffset.copy(ridges.position).sub(mountainOrigin);
    const heights = hills.getAttribute('position');
    for (let k = 0; k < heights.count; k++) {
      const localX = heights.getX(k), localZ = heights.getZ(k);
      const x = localX + ridges.position.x, z = localZ + ridges.position.z;
      const seam = Math.max(Math.abs(localX), Math.abs(localZ)) === TILE * 1.5;
      heights.setY(k, seam ? route.terrainHeight(x, z) : route.horizonAt(x, z));
    }
    heights.needsUpdate = true;
    hills.computeVertexNormals();
    hills.computeBoundingSphere();
    markStaticShadowDirty();
    mesh.add(ridges);
    if (wind) mesh.add(wind.root);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const key = i + ',' + j;
      let tile = tiles.get(key);
      if (!tile) {
        tile = roadTile(route, { ix: i, iz: j, sizeX: TILE, sizeZ: TILE }, key, chunks, materials, tracks[track].label,
          assets ? { assets, origin: mountainOrigin } : undefined, mountainOrigin);
        const spans = chunks.spans.get(key);
        if (route.stage && spans?.length) rallyTile(tile, route, spans);
      }
      tiles.delete(key);
      tiles.set(key, tile);
      mesh.add(tile);
    }
    refreshTileViews(mesh);
    while (tiles.size > 25) {
      const [key, tile] = tiles.entries().next().value!;
      tiles.delete(key);
      disposeRoadTile(tile);
    }
  }
  return { route, mesh, update, advanceWind: wind?.advance };
}

const stageCaches = new WeakMap<Record<string, THREE.Material>, Map<string, ReturnType<typeof build>>>();
export function camposStage(direction: SerraDirection, short: boolean, materials: Record<string, THREE.Material>, assets?: ForestAssets) {
  return mountainStage('sp123', direction, materials, assets, short);
}

export function mountainStage(track: DriftTrack, direction: SerraDirection, materials: Record<string, THREE.Material>, assets?: ForestAssets, short = false) {
  let cache = stageCaches.get(materials);
  if (!cache) {
    cache = new Map();
    stageCaches.set(materials, cache);
  }
  const key = track + direction + short + Boolean(assets);
  const existing = cache.get(key);
  if (existing) return existing;
  const stage = build(track, direction, short, materials, assets);
  cache.set(key, stage);
  return stage;
}
