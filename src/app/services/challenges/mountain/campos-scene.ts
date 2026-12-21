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

function build(track: DriftTrack, direction: SerraDirection, short: boolean, materials: Record<string, THREE.Material>, assets?: ForestAssets) {
  const route = mountainRoute(track, direction, short), mesh = new THREE.Group();
  mesh.userData[STATIC_SHADOW] = true;
  const tiles = new Map<string, THREE.Group>();
  const chunks = roadChunks(route, (x, z) => Math.floor(x / TILE) + ',' + Math.floor(z / TILE));
  // Coarse surrounding ridges extend the view beyond the detailed roadside tiles.
  const hills = new THREE.PlaneGeometry(TILE * 11, TILE * 11, 88, 88).rotateX(-Math.PI / 2);
  const farIndices: number[] = [];
  for (let j = 0; j < 88; j++) for (let i = 0; i < 88; i++) {
    if (i >= 32 && i < 56 && j >= 32 && j < 56) continue;
    const a = j * 89 + i;
    if (!(j === 56 && i >= 32 && i < 56) && !(i === 56 && j >= 32 && j < 56)) farIndices.push(a, a + 89, a + 1);
    if (!(j === 31 && i >= 32 && i < 56) && !(i === 31 && j >= 32 && j < 56)) farIndices.push(a + 1, a + 89, a + 90);
  }
  // Stitch the coarse ring to every vertex of the four-metre foreground mesh.
  const positions = Array.from(hills.getAttribute('position').array);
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
  for (let k = 32; k < 56; k++) {
    const north = 32 * 89 + k, south = 56 * 89 + k;
    const west = k * 89 + 32, east = k * 89 + 56;
    stitch(north, north + 1, north - 88);
    stitch(south + 1, south, south + 89);
    stitch(west + 89, west, west + 88);
    stitch(east, east + 89, east + 1);
  }
  hills.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  hills.deleteAttribute('normal');
  hills.setIndex(farIndices);
  const original = new THREE.MeshStandardMaterial({ color: 0x586e5a, roughness: 1 });
  const ridges = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(hills, original);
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
    painted.uniforms['stageDensity'].value = fog.density;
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
      heights.setY(k, seam ? route.terrainHeight(x, z) : route.heightAt(x, z));
    }
    heights.needsUpdate = true;
    hills.computeVertexNormals();
    hills.computeBoundingSphere();
    markStaticShadowDirty();
    mesh.add(ridges);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const key = i + ',' + j;
      let tile = tiles.get(key);
      if (!tile) tile = roadTile(route, { ix: i, iz: j, sizeX: TILE, sizeZ: TILE }, key, chunks, materials, tracks[track].label,
        assets ? { assets, origin: mountainOrigin } : undefined, mountainOrigin);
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
  return { route, mesh, update };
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
