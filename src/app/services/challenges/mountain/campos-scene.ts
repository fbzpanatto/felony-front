import { windFarm } from './fafe-wind';
import { buildJumpBanks, rallyTile } from './fafe-event';
import { sectorTile } from '../sector-boards';
import type { ForestAssets } from '../../places/campos-town/forest-assets';
import { onChunkView, refreshTileViews } from '../../graphics/chunk-view-cull';
import { reliefMaterial, RELIEF_RANGE } from '../../places/campos-town/valley-haze';
import * as THREE from 'three';
import { dressPlace } from '../../graphics/serra-place';
import { farGround, farSlopes, farTrees, REACH, TILE, watcher } from './far-view';
import { CANOPY_REACH, canopyTile } from './canopy-trees';
import { serraLeaves } from './serra-leaves';
import { roadsideProps } from './roadside-props';
import { mountainOrigin, type SerraDirection } from './campos-data';
import { mountainRoute } from './campos-route';
import { switchbackTerrain } from './switchback-terrain';
import { STATIC_SHADOW, markStaticShadowDirty } from '../../graphics/shadow-cache';
import { roadChunks } from '../../places/real-road/real-road';
import { disposeRoadTile, roadTileSteps } from '../../places/real-road/road-mesh';
import { surfaceNormals } from '../../places/real-road/surface-normals';
import { drain, pacer } from '../../city/street-pacer';
import { tracks, type DriftTrack } from './mountain-tracks';

const LOOKAHEAD_GATES = 32;
/** A mountain run has no traffic or police, so the scenery ahead gets their share of the frame. */
const PREPARE_MS = 2;
interface Preview {
  cx: number;
  cz: number;
  gate: number;
  surface: THREE.BufferGeometry;
  steps: Generator<void, void>;
  done: boolean;
}

export const HORIZON_RING = 'horizon-ring';
const CELL = 20, GROWTH = 1.12, OUTER = 47, SKIRT = 150_000;
const SEGMENTS = 88 + 2 * OUTER, ROW = SEGMENTS + 1, HOLE0 = 40 - 8 * REACH + OUTER, HOLE1 = 48 + 8 * REACH + OUTER;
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
  const terrain = track === 'rastro' ? switchbackTerrain(route) : route;
  mesh.userData[STATIC_SHADOW] = true;
  if (route.stage) buildJumpBanks(route);
  const leaves = route.stage ? undefined : serraLeaves(track, terrain), wind = route.stage ? windFarm(route) : leaves;
  const props = roadsideProps(track, route);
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
  onChunkView(ridges, (camera, _, offset, focus, __, scene, view) => {
    if (focus) watcher.value.addVectors(focus, offset);
    else watcher.value.copy(camera.position);
    const fog = scene.fog;
    if (!view.anime || !(fog instanceof THREE.FogExp2)) {
      ridges.material = original;
      return;
    }
    painted ??= reliefMaterial(RELIEF_RANGE, stageOffset);
    painted.uniforms['horizon'].value.copy(fog.color);
    painted.uniforms['stageDensity'].value = -1;
    ridges.material = painted;
  });
  const grounds = new Map<THREE.Material, THREE.Material>();
  // Campos and Fafe keep their own open hills.
  const wooded = !!assets && (track === 'haruna' || track === 'rastro');
  const canopies = new Map<string, THREE.InstancedMesh | undefined>(), forest = new THREE.Group();
  forest.name = 'Serra · Encostas';
  onChunkView(forest, (_, __, ___, ____, _____, ______, view) => { forest.visible = view.anime; });
  const pending = new Map<string, THREE.Group>();
  const spare: THREE.BufferGeometry[] = [];
  const previews: Preview[] = [];
  let checkedGate = -1;
  let lastX = Infinity, lastZ = Infinity;

  function* tileSteps(i: number, j: number, key: string) {
    const tile = yield* roadTileSteps(terrain, { ix: i, iz: j, sizeX: TILE, sizeZ: TILE }, key, chunks, materials,
      tracks[track].label, undefined, assets ? { assets, origin: mountainOrigin, distant: farTrees } : undefined, undefined, mountainOrigin);
    const [ground, ...rest] = tile.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
    farSlopes(ground.geometry, i, j, route.horizonAt);
    onChunkView(tile, (_, __, ___, ____, _____, ______, view) => {
      for (const part of rest) if (part.name === 'Serra · Mata distante') part.visible = view.anime;
      if (!view.anime || !painted) return;
      const near = ground.material;
      let far = grounds.get(near);
      if (!far) grounds.set(near, far = farGround(near, painted));
      ground.material = far as THREE.MeshStandardMaterial;
    });
    const spans = chunks.spans.get(key);
    if (spans?.length) {
      yield;
      if (route.stage) rallyTile(tile, route, spans);
      else sectorTile(tile, route, spans, 2.6, terrain.terrainHeight);
    }
    return tile;
  }

  function* horizon(cx: number, cz: number, surface: THREE.BufferGeometry) {
    const ox = (cx + .5) * TILE, oz = (cz + .5) * TILE;
    const heights = surface.getAttribute('position');
    const pause = pacer();
    for (let k = 0; k < heights.count; k++) {
      if (!(k % 512) && pause()) yield;
      const localX = heights.getX(k), localZ = heights.getZ(k);
      const x = localX + ox, z = localZ + oz;
      const seam = Math.max(Math.abs(localX), Math.abs(localZ)) === TILE * (REACH + .5);
      heights.setY(k, seam ? terrain.terrainHeight(x, z) : route.horizonAt(x, z));
    }
    if (surface === hills) heights.needsUpdate = true;
    if (surface === hills && (track === 'sp123' || hills.hasAttribute('normal'))) {
      hills.computeVertexNormals();
    } else {
      yield;
      yield* surfaceNormals(surface);
      yield;
    }
    surface.computeBoundingSphere();
  }

  /** Plants the slopes around a tile. The one under the car never shows any. */
  function* canopySteps(cx: number, cz: number) {
    if (!wooded) return;
    for (let i = cx - CANOPY_REACH; i <= cx + CANOPY_REACH; i++) for (let j = cz - CANOPY_REACH; j <= cz + CANOPY_REACH; j++) {
      const key = i + ',' + j;
      if (canopies.has(key) || (i === cx && j === cz)) continue;
      canopies.set(key, canopyTile(terrain, tracks[track].label, i, j, route.horizonAt));
      yield;
    }
  }

  function showCanopy(cx: number, cz: number) {
    drain(canopySteps(cx, cz));
    forest.clear();
    for (const [key, tile] of canopies) {
      const [i, j] = key.split(',').map(Number), away = Math.max(Math.abs(i - cx), Math.abs(j - cz));
      if (away > CANOPY_REACH + 2) {
        tile?.dispose();
        canopies.delete(key);
      } else if (tile && away && away <= CANOPY_REACH) forest.add(tile);
    }
    mesh.add(forest);
  }

  function* prepare(cx: number, cz: number, surface: THREE.BufferGeometry) {
    yield* horizon(cx, cz, surface);
    yield;
    for (let i = cx - REACH; i <= cx + REACH; i++) for (let j = cz - REACH; j <= cz + REACH; j++) {
      const key = i + ',' + j;
      if (tiles.has(key) || pending.has(key)) continue;
      pending.set(key, yield* tileSteps(i, j, key));
      yield;
    }
    yield* canopySteps(cx, cz);
  }

  function cancel() {
    for (const preview of previews) {
      preview.steps.return(undefined);
      spare.push(preview.surface);
    }
    previews.length = 0;
    checkedGate = -1;
    for (const tile of pending.values()) disposeRoadTile(tile);
    pending.clear();
  }
  const openWorld: THREE.Object3D[] = [];
  mesh.addEventListener('added', () => {
    dressPlace(track === 'haruna' || track === 'rastro' ? track : 'campos');
    leaves?.dress(true);
    // The town waits about 48 km away, still within reach of the high cameras.
    for (const root of mesh.parent?.children ?? []) {
      if (root === mesh || !root.visible || !root.userData[STATIC_SHADOW]) continue;
      root.visible = false;
      openWorld.push(root);
    }
  });
  mesh.addEventListener('removed', () => {
    cancel();
    dressPlace('campos');
    leaves?.dress(false);
    for (const root of openWorld.splice(0)) root.visible = true;
  });

  function anticipate(gate: number) {
    if (previews.length && gate > previews[0].gate + 1) cancel();
    let job = previews.at(-1);
    if (!job || job.done) {
      // A corner can cross two tile boundaries on consecutive frames.
      if (previews.length === 2 || gate === checkedGate) return;
      checkedGate = gate;
      const gates = route.course.gates;
      const start = job ? job.gate + 1 : gate;
      const range = track === 'rastro' && gate === 0 ? 2 * LOOKAHEAD_GATES : LOOKAHEAD_GATES;
      for (let i = start; i < Math.min(gates.length, gate + range); i++) {
        const cx = Math.floor(gates[i][0] / TILE), cz = Math.floor(gates[i][1] / TILE);
        if (cx === (job?.cx ?? lastX) && cz === (job?.cz ?? lastZ)) continue;
        const surface = spare.pop() ?? new THREE.BufferGeometry()
          .setIndex(hills.index).setAttribute('position', hills.getAttribute('position').clone());
        job = { cx, cz, gate: i, surface, steps: prepare(cx, cz, surface), done: false };
        previews.push(job);
        checkedGate = -1;
        break;
      }
    }
    if (!job || job.done) return;
    const until = performance.now() + PREPARE_MS;
    do {
      job.done = !!job.steps.next().done;
    } while (!job.done && performance.now() < until);
  }

  function update(x: number, z: number, gate?: number) {
    const cx = Math.floor(x / TILE), cz = Math.floor(z / TILE);
    if (cx === lastX && cz === lastZ) {
      if (gate !== undefined) anticipate(gate);
      return;
    }
    // An unpredicted crossing must still publish the entire destination on this frame.
    if (previews.length && (cx !== previews[0].cx || cz !== previews[0].cz)) cancel();
    checkedGate = -1;
    const next = previews.shift();
    if (next) {
      if (!next.done) drain(next.steps);
      for (const key of ['position', 'normal']) {
        const attribute = hills.getAttribute(key);
        attribute.array.set(next.surface.getAttribute(key).array);
        attribute.needsUpdate = true;
      }
      hills.boundingSphere!.copy(next.surface.boundingSphere!);
      spare.push(next.surface);
    } else {
      drain(horizon(cx, cz, hills));
    }
    lastX = cx;
    lastZ = cz;
    mesh.clear();
    ridges.position.set((cx + .5) * TILE, 0, (cz + .5) * TILE);
    stageOffset.copy(ridges.position).sub(mountainOrigin);
    markStaticShadowDirty();
    mesh.add(ridges);
    if (wind) mesh.add(wind.root);
    if (props) mesh.add(props);
    for (let i = cx - REACH; i <= cx + REACH; i++) for (let j = cz - REACH; j <= cz + REACH; j++) {
      const key = i + ',' + j;
      const tile = tiles.get(key) ?? pending.get(key) ?? drain(tileSteps(i, j, key));
      pending.delete(key);
      tiles.delete(key);
      tiles.set(key, tile);
      mesh.add(tile);
    }
    if (wooded) showCanopy(cx, cz);
    refreshTileViews(mesh);
    while (tiles.size > (2 * REACH + 1) * (2 * REACH + 3)) {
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
