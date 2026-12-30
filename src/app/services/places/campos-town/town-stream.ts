import { pauseBuild } from '../../city/street-pacer';
import { Sidewalks } from '../../pedestrians/sidewalks';
import { townSidewalks } from '../../pedestrians/town-sidewalks';
import { farForest, townRelief } from './town-relief';
import { decodeFarTrees, FAR_TREES_URL, type FarTree } from './far-trees';
import { bankCoverSteps } from '../real-road/understory';
import { squareAt, squarePoint } from './neighborhood-squares';
import type { Lot } from './town-lots';
import { creekTrees, girardiTrees, parkTrees } from './park-gardens';
import { chavesTile, capivariTile, gazeboTile } from './park-surfaces';
import { TownPassengers } from './town-passengers';
import { townParks } from './town-parks';
import { townWaterMesh } from './town-water-mesh';
import { roadView, landscapeView } from '../real-road/road-view';
import { forestTerrain } from './forest-frame';
import { shadeFoundations, TownAccess } from './town-access';
import { frontages } from './town-frontages';
import { houseAssets, townHouseSteps } from './town-houses';
import { forestAssets, type ForestAssets } from './forest-assets';
import { ForestPlanting, type Tree } from './forest-planting';
import { forestSector } from './forest-sector';
import { townVerge } from './town-verge';
import { townForest } from './town-forest';
import { TownDeck } from './town-deck';
import { roadLandscapeSteps } from '../real-road/road-landscape';
import { plantingArea } from './town-vegetation';
import * as THREE from 'three';
import { CAMPOS_TOP as TOP, TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { markStaticShadowDirty } from '../../graphics/shadow-cache';
import { mountStaticTile, refreshTileViews } from '../../graphics/chunk-view-cull';
import { shadersReady } from '../../graphics/tile-shaders';
import { disposeRoadTile, serraPavementSteps, roadTileSteps } from '../real-road/road-mesh';
import { townTexture } from './town-surface';
import { townGround, townGroundMaterial } from './town-ground';
import { summitMeadow } from './summit-meadow';
import { mountFieldGrass } from '../real-road/serra-field';
import { mountSlopeGrass } from '../real-road/serra-slope';
import { townRoad } from './town-road';
import { townPavement } from './town-pavement';
import { TownBarriers } from './town-walls';
import { pursuitSteps, type TownGraph } from './town-pursuit';
import { loadTown } from './town-loader';
import { halfKey, TownWorld } from './town-world';

type Entry = { i: number; j: number; group: THREE.Group; trees: Tree[] };

export class TownStream {
  readonly sidewalks = new Sidewalks();
  readonly passengers: TownPassengers;
  private readonly mounted = new Map<string, Entry>();
  private job?: Generator<void, Entry, void>;
  private dirty = false;
  private preparing = false;
  private pursuitJob?: ReturnType<typeof pursuitSteps>;
  pursuit?: TownGraph;

  private pumpPursuit() {
    if (this.pursuit) return;
    this.pursuitJob ??= pursuitSteps(this.world);
    const stop = performance.now() + 2;
    do {
      const step = this.pursuitJob.next();
      if (step.done) {
        this.pursuit = step.value;
        this.pursuitJob = undefined;
        return;
      }
    } while (performance.now() < stop);
  }

  static async create(scene: THREE.Scene, materials: Record<string, THREE.Material>) {
    const [world, assets, houses, far] = await Promise.all([loadTown(), forestAssets().catch((error: unknown) => {
      console.warn('Campos tree assets unavailable, vegetation disabled', error);
      return null;
    }), houseAssets().catch((error: unknown) => {
      console.warn('Campos buildings unavailable, lots left empty', error);
      return null;
    }), fetch(FAR_TREES_URL).then(r => r.ok ? r.arrayBuffer() : Promise.reject(Error('HTTP ' + r.status))).then(decodeFarTrees).catch((error: unknown) => {
      console.warn('Campos far trees unavailable, distant hills left bare', error);
      return [];
    })]);
    return new TownStream(world, scene, materials, assets, houses, far);
  }

  constructor(readonly world: TownWorld, private readonly scene: THREE.Scene, private readonly materials: Record<string, THREE.Material>,
              private readonly assets: ForestAssets | null | undefined,
              private readonly houses?: Awaited<ReturnType<typeof houseAssets>> | null, far: FarTree[] = []) {
    this.passengers = new TownPassengers(world, scene);
    const relief = townRelief(world.pack, scene);
    if (assets) farForest(relief, assets, far);
  }

  covered(i: number, j: number) {
    return this.mounted.has(halfKey(i - TOP.x/W, j - TOP.z/D));
  }

  holds(x: number, z: number) {
    return this.world.covers(x,z) && !this.covered(Math.round(x/W), Math.round(z/D));
  }

  private *build(i: number, j: number): Generator<void, Entry, void> {
    const group = new THREE.Group();
    const trees: Tree[] = [];
    const { pack, route, chunks } = this.world;
    if (!route || !chunks) throw new Error('Campos stream needs the SP-123 route');
    const tile = pack.tile(i,j);
    let verge: ReturnType<typeof townVerge> | undefined;
    let shadeRoots: ((plants: ForestPlanting) => void) | undefined;
    let canPlant: ReturnType<typeof plantingArea> | undefined;
    let floor: ((x: number, z: number) => number) | undefined;
    if (tile) {
      const overlay = townTexture(pack, tile, 1, undefined, true);
      const material = townGroundMaterial(this.materials, overlay, tile);
      yield;
      const ground = yield* townGround(this.world, tile, material);
      if (j >= 0) yield* summitMeadow(this.world, ground.mesh);
      yield;
      floor = ground.floor;
      shadeRoots = ground.shadeRoots;
      this.world.floors.set(tile, floor);
      const edges = new TownBarriers();
      const access = this.houses ? new TownAccess(tile, floor) : undefined;
      let lots: Lot[] = [];
      if (this.houses) {
        lots = yield* townHouseSteps(group, pack, tile, this.houses, edges, floor, overlay, access);
        const garden = frontages(group, lots, floor, edges, pack);
        if (this.assets) garden?.attach(group,this.assets);
      }
      yield;
      townParks(group, tile, floor, this.world.water, edges, pack, lots, overlay, this.passengers);
      yield;
      canPlant = plantingArea(pack, tile, overlay);
      yield;
      if (lots.length) shadeFoundations((overlay.image as HTMLCanvasElement).getContext('2d')!, tile, lots);
      verge = townVerge(pack, tile, canPlant, floor);
      yield;
      const streets = yield* townRoad(pack, tile, edges, route.sections[1], this.world.grade);
      yield;
      const deck = new TownDeck();
      for (const index of streets.spans) deck.add(streets.sections[index], streets.sections[index+1]);
      group.add(ground.mesh);
      roadView(group, ground.mesh);
      const water = yield* townWaterMesh(this.world.water, tile, ground.mesh.geometry);
      if (water) {
        group.add(water);
        roadView(group, water);
      }
      yield;
      yield* forestTerrain(group, ground.mesh, this.assets);
      yield;
      const surfaces = yield* townPavement(group, streets, deck, route.sections[1], access, this.materials['apron'] as THREE.MeshStandardMaterial);
      yield* townSidewalks(this.sidewalks, group, surfaces[0]?.geometry, this.world, deck, edges, lots);
      for (const mesh of surfaces) {
        if (mesh.geometry.index && mesh.geometry.index.count >= 3072) yield* forestTerrain(group, mesh, this.assets, false);
      }
      this.world.decks.set(tile, deck);
      this.world.barriers.set(tile, edges);
      yield;
      group.userData['terrain'] = material;
      group.userData['overlay'] = overlay;
    }
    for (const ix of [2*i-1,2*i]) for (const iz of [2*j-1,2*j]) {
      const key = halfKey(ix,iz);
      if (tile) {
        const spans = chunks.spans.get(key);
        if (spans?.length) {
          const deck = yield* serraPavementSteps(group, route, spans);
          roadView(group, deck);
          group.add(deck);
        }
        if (canPlant && floor) {
          const rect = { ix, iz, sizeX: W/2, sizeZ: D/2 };
          if (iz >= 0 && this.assets) {
            const available = canPlant;
            const site = {
              road: route, rect, floor,
              allowed: (x: number, z: number, gap: number) => (gap < 12 || this.world.blend.weight(x,z) > .8)
                && available(x,z,4) && !this.world.water.sample(x,z),
            };
            yield* mountSlopeGrass(group, site);
            yield* mountFieldGrass(group, group, site);
          }
          const plants = this.assets === undefined ? undefined : new ForestPlanting(this.assets?.groundCover);
          const forest = townForest(tile, pack.manifest.transform.altitudeOffsetM, this.world.blend, plants);
          const landscape = yield* roadLandscapeSteps(route, rect, floor, spans ?? [], this.materials, undefined, canPlant, forest, verge?.(rect), plants, this.assets?.guardPost, group);
          landscapeView(group, landscape);
          if (spans?.length && this.assets) (yield* bankCoverSteps(route,spans,floor,canPlant)).attach(group,this.assets);
          if (plants && this.assets) {
            plants.thicken(rect,canPlant,floor);
            for (const site of tile?.terraces ?? []) {
              if (!site[6]) continue;
              const x = site[0]/100-site[4]*.016, z = site[2]/100-site[5]*.016;
              if (Math.floor(x/rect.sizeX) !== ix || Math.floor(z/rect.sizeZ) !== iz || !canPlant(x,z,10)) continue;
              if (Math.abs(floor(x+1,z)-floor(x-1,z))+Math.abs(floor(x,z+1)-floor(x,z-1)) > 1.3) continue;
              plants.treeAt(site[0] & 1 ? 1 : 0,x,floor(x,z)-.17,z,x,6);
            }
            const square = tile && squareAt(tile);
            if (square) for (const u of [-8,8]) {
              const { x,z } = squarePoint(square.site,u,1);
              if (Math.floor(x/rect.sizeX) === ix && Math.floor(z/rect.sizeZ) === iz) {
                plants.treeAt(u<0 ? 0 : 1,x,floor(x,z)-.17,z,x,7);
              }
            }
            if (ix === 4 && iz === -13) {
              for (const [x,z,h] of [[1061,-2204,6],[1062,-2209,8],[1067,-2191,7],[1080,-2201,7]]) {
                plants.treeAt(0,x,floor(x,z)-.17,z,x,h);
              }
            }
            if (j === -4 && (i === 3 || i === 4)) creekTrees(plants,rect,floor,pack,this.world.water);
            if (ix === 10 && iz === -13) girardiTrees(plants, floor);
            if (gazeboTile(tile) || capivariTile(tile) || chavesTile(tile)) parkTrees(plants,rect,floor,gazeboTile(tile),chavesTile(tile));
            shadeRoots?.(plants);
            for (const t of plants.trees) if (t.model < 3 && !t.low) trees.push(t);
            forestSector(group, landscape, plants, this.assets, THREE.MathUtils.smoothstep((iz + .5) * D/2, 0, D), false, true);
          }
          group.add(landscape);
          yield;
        }
      } else {
        const part = yield* roadTileSteps(route, { ix, iz, sizeX: W/2, sizeZ: D/2 }, key, chunks, this.materials, 'SP-123',
          undefined, this.assets ? { root: group, assets: this.assets } : undefined);
        group.add(part);
      }
    }
    // Without forest assets the road registers its view callbacks on each child tile.
    if (!tile && !this.assets) refreshTileViews(group);
    yield* shadersReady(this.scene, group, () => this.preparing);
    return { i, j, group, trees };
  }

  private pump(i: number, j: number, budget = 5) {
    const stop = performance.now() + budget;
    do {
      this.job ??= this.build(i,j);
      const result = this.job.next();
      if (result.done) {
        const entry = result.value;
        this.mounted.set(halfKey(entry.i,entry.j), entry);
        // Visibility bounds are cached per scene root, so each streamed tile needs its own.
        entry.group.position.set(TOP.x, TOP.y, TOP.z);
        mountStaticTile(this.scene, entry.group);
        this.job = undefined;
        this.dirty = true;
        return;
      }
    } while (performance.now() < stop);
  }

  async prepare(x: number, z: number) {
    const localX = x - TOP.x, localZ = z - TOP.z;
    if (this.preparing || !this.world.has(Math.round(localX/W), Math.round(localZ/D))) return false;
    this.preparing = true;
    try {
      while (!this.pursuit) {
        this.pumpPursuit();
        if (!this.pursuit) await new Promise<void>(resolve => setTimeout(resolve, 0));
      }
      const reach = 180;
      for (let i = Math.round((localX-reach)/W); i <= Math.round((localX+reach)/W); i++) {
        for (let j = Math.round((localZ-reach)/D); j <= Math.round((localZ+reach)/D); j++) {
          if (!this.world.has(i,j)) continue;
          while (!this.mounted.has(halfKey(i,j))) {
            this.pump(i,j);
            if (this.job) await pauseBuild();
          }
        }
      }
      return true;
    } finally {
      this.preparing = false;
    }
  }

  update(px: number, pz: number) {
    if (this.preparing) return false;
    this.pumpPursuit();
    const x = (px-TOP.x)/W, z = (pz-TOP.z)/D;
    const i = Math.round(x), j = Math.round(z);
    for (const [key, entry] of this.mounted) {
      if (Math.max(Math.abs(entry.i-i), Math.abs(entry.j-j)) <= 2) continue;
      this.mounted.delete(key);
      this.scene.remove(entry.group);
      const material: THREE.MeshStandardMaterial | undefined = entry.group.userData['terrain'];
      if (material) {
        const tile = this.world.pack.tile(entry.i,entry.j)!;
        this.world.floors.delete(tile);
        this.world.decks.delete(tile);
        this.world.barriers.delete(tile);
        entry.group.userData['overlay'].dispose();
        material.dispose();
        disposeRoadTile(entry.group);
      } else {
        for (const child of entry.group.children) disposeRoadTile(child as THREE.Group);
      }
      this.dirty = true;
    }
    let best = Infinity, a = i, b = j;
    for (let u = i-1; u <= i+1; u++) for (let v = j-1; v <= j+1; v++) {
      const distance = (u-x)**2 + (v-z)**2;
      if (distance >= best || !this.world.has(u,v) || this.mounted.has(halfKey(u,v))) continue;
      best = distance;
      a = u;
      b = v;
    }
    if (this.job || best < Infinity) {
      const edgeX = Math.max(0, Math.abs(a-x) - .5) * W;
      const edgeZ = Math.max(0, Math.abs(b-z) - .5) * D;
      this.pump(a, b, Math.hypot(edgeX, edgeZ) < 225 ? 5 : 1.5);
    }
    if (!this.dirty) return false;
    this.dirty = false;
    markStaticShadowDirty();
    return true;
  }
}
