import { townForest } from './town-forest';
import { TownDeck } from './town-deck';
import { roadLandscape } from '../real-road/road-landscape';
import { plantingArea } from './town-vegetation';
import * as THREE from 'three';
import { CAMPOS_TOP as TOP, TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { markStaticShadowDirty, STATIC_SHADOW } from '../../graphics/shadow-cache';
import { disposeRoadTile, pavement, roadTileSteps } from '../real-road/road-mesh';
import { townTexture } from './town-surface';
import { townGround, townGroundMaterial } from './town-ground';
import { townRoad } from './town-road';
import { townPavement } from './town-pavement';
import { TownBarriers } from './town-walls';
import { loadTown } from './town-loader';
import { halfKey, TownWorld } from './town-world';

type Entry = { i: number; j: number; group: THREE.Group };

export class TownStream {
  private readonly mounted = new Map<string, Entry>();
  private job?: Generator<void, Entry, void>;
  private dirty = false;
  private preparing = false;

  static async create(scene: THREE.Scene, materials: Record<string, THREE.Material>) {
    return new TownStream(await loadTown(), scene, materials);
  }

  constructor(readonly world: TownWorld, private readonly scene: THREE.Scene, private readonly materials: Record<string, THREE.Material>) {}

  covered(i: number, j: number) {
    return this.mounted.has(halfKey(i - TOP.x/W, j - TOP.z/D));
  }

  holds(x: number, z: number) {
    return this.world.covers(x,z) && !this.covered(Math.round(x/W), Math.round(z/D));
  }

  private *build(i: number, j: number): Generator<void, Entry, void> {
    const group = new THREE.Group();
    const { pack, route, chunks } = this.world;
    const tile = pack.tile(i,j);
    const forest = tile && townForest(tile, pack.manifest.transform.altitudeOffsetM, this.world.blend);
    let canPlant: ReturnType<typeof plantingArea> | undefined;
    let floor: ((x: number, z: number) => number) | undefined;
    if (tile) {
      const overlay = townTexture(pack, tile, 1, undefined, true);
      const material = townGroundMaterial(this.materials, overlay, tile);
      const ground = yield* townGround(this.world, tile, material);
      floor = ground.floor;
      canPlant = plantingArea(pack, tile, overlay);
      const edges = new TownBarriers();
      const streets = yield* townRoad(pack, tile, edges, route.sections[1]);
      const deck = new TownDeck();
      for (const index of streets.spans) deck.add(streets.sections[index], streets.sections[index+1]);
      this.world.decks.set(tile, deck);
      this.world.barriers.set(tile, edges);
      group.add(ground.mesh);
      townPavement(group, streets);
      yield;
      group.userData['terrain'] = material;
      group.userData['overlay'] = overlay;
    }
    for (const ix of [2*i-1,2*i]) for (const iz of [2*j-1,2*j]) {
      const key = halfKey(ix,iz);
      if (tile) {
        const spans = chunks.spans.get(key);
        if (spans?.length) group.add(pavement(route, spans));
        if (canPlant && floor) {
          group.add(roadLandscape(route, { ix, iz, sizeX: W/2, sizeZ: D/2 }, floor, spans ?? [], this.materials, undefined, canPlant, forest));
          yield;
        }
      } else {
        const part = yield* roadTileSteps(route, { ix, iz, sizeX: W/2, sizeZ: D/2 }, key, chunks, this.materials, 'SP-123');
        group.add(part);
      }
    }
    return { i, j, group };
  }

  private pump(i: number, j: number) {
    const stop = performance.now() + 5;
    do {
      this.job ??= this.build(i,j);
      const result = this.job.next();
      if (result.done) {
        const entry = result.value;
        this.mounted.set(halfKey(entry.i,entry.j), entry);
        // Visibility bounds are cached per scene root, so each streamed tile needs its own.
        entry.group.position.set(TOP.x, TOP.y, TOP.z);
        entry.group.userData[STATIC_SHADOW] = true;
        this.scene.add(entry.group);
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
      const reach = 180;
      for (let i = Math.round((localX-reach)/W); i <= Math.round((localX+reach)/W); i++) {
        for (let j = Math.round((localZ-reach)/D); j <= Math.round((localZ+reach)/D); j++) {
          if (!this.world.has(i,j)) continue;
          while (!this.mounted.has(halfKey(i,j))) {
            this.pump(i,j);
            if (this.job) await new Promise<void>(resolve => setTimeout(resolve, 0));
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
    const x = (px-TOP.x)/W, z = (pz-TOP.z)/D;
    const i = Math.round(x), j = Math.round(z);
    for (const [key, entry] of this.mounted) {
      if (Math.max(Math.abs(entry.i-i), Math.abs(entry.j-j)) <= 2) continue;
      this.mounted.delete(key);
      this.scene.remove(entry.group);
      const material: THREE.MeshStandardMaterial | undefined = entry.group.userData['terrain'];
      if (material) {
        this.world.decks.delete(this.world.pack.tile(entry.i,entry.j)!);
        this.world.barriers.delete(this.world.pack.tile(entry.i,entry.j)!);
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
    if (this.job || best < Infinity) this.pump(a,b);
    if (!this.dirty) return false;
    this.dirty = false;
    markStaticShadowDirty();
    return true;
  }
}
