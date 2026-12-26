import { mountStaticTile } from '../../graphics/chunk-view-cull';
import { pauseBuild } from '../../city/street-pacer';
import { Sidewalks } from '../../pedestrians/sidewalks';
import { townSidewalks } from '../../pedestrians/town-sidewalks';
import * as THREE from 'three';
import { SAO_PAULO_ORIGIN as ORIGIN, TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import { markStaticShadowDirty } from '../../graphics/shadow-cache';
import { disposeRoadTile } from '../real-road/road-mesh';
import { roadView } from '../real-road/road-view';
import type { AsphaltAnchor } from '../campos-town/town-asphalt';
import { TownDeck } from '../campos-town/town-deck';
import { townGround, townGroundMaterial } from '../campos-town/town-ground';
import type { TownPack } from '../campos-town/town-pack';
import { TownGrade } from '../campos-town/town-grade';
import { deckStructure } from './sao-paulo-decks';
import { onOtherLanes, openSeams, SeamBarriers } from './level-seams';
import { deckCeiling, sinkUnderDecks } from './deck-ground';
import { carveTerrain, cuttingWalls, linedBeside, openCuttings, sunken, tunnelLiner } from './tunnel-cuttings';
import { townPavement } from '../campos-town/town-pavement';
import { townRoad } from '../campos-town/town-road';
import { townTexture } from '../campos-town/town-surface';
import { townWaterMesh } from '../campos-town/town-water-mesh';
import { halfKey, type TownWorld } from '../campos-town/town-world';
import type { StreetTileLanes } from '../../traffic/street/lane-graph';
import { loadSaoPaulo, saoPauloTrafficSteps } from './sao-paulo-world';
const KEEP = 2, DECK_REACH = 20, TRAFFIC_BUDGET_MS = 3;

type Entry = { i: number; j: number; group: THREE.Group; overlay: THREE.Texture; material: THREE.Material };

function portalAnchor(world: TownWorld): AsphaltAnchor {
  const tile = world.pack.tile(0,0);
  const span = tile && [...world.pack.spans(tile)].find(s => s.a === 0 || s.b === 0);
  if (!span) throw new Error('São Paulo pack has no portal street');
  const length = Math.hypot(span.dx, span.dz), sign = span.a === 0 ? 1 : -1;
  return { tx: sign * span.dx / length, tz: sign * span.dz / length, radius: span.radius };
}

export class SaoPauloStream {
  readonly sidewalks = new Sidewalks();
  private readonly mounted = new Map<string, Entry>();
  private readonly portal: AsphaltAnchor;
  private job?: Generator<void, Entry, void>;
  private dirty = false;
  private preparing = false;

  private readonly grades = new Map<TownPack, TownGrade>();
  private trafficJob?: Generator<void, StreetTileLanes>;
  /** Street lanes for traffic, police and GPS, ready a few seconds after the pack loads. */
  lanes?: StreetTileLanes;

  static async create(scene: THREE.Scene, materials: Record<string, THREE.Material>) {
    return new SaoPauloStream(await loadSaoPaulo(), scene, materials);
  }

  constructor(readonly world: TownWorld, private readonly scene: THREE.Scene, private readonly materials: Record<string, THREE.Material>) {
    this.portal = portalAnchor(world);
    for (const layer of world.levels) this.grades.set(layer, new TownGrade(layer));
  }

  covered(i: number, j: number) {
    return this.mounted.has(halfKey(i - ORIGIN.x/W, j - ORIGIN.z/D));
  }

  holds(x: number, z: number) {
    return this.world.covers(x,z) && !this.covered(Math.round(x/W), Math.round(z/D));
  }

  private *build(i: number, j: number): Generator<void, Entry, void> {
    const { pack } = this.world;
    const tile = pack.tile(i,j)!;
    const group = new THREE.Group();
    const overlay = townTexture(pack, tile, 1, undefined, true);
    const material = townGroundMaterial(this.materials, overlay, tile);
    yield;
    const ground = yield* townGround(this.world, tile, material);
    this.world.floors.set(tile, ground.floor);
    yield;
    const open = onOtherLanes(pack, this.world.levels);
    const edges = new SeamBarriers(pack, this.world.levels);
    const streets = openSeams(pack, tile, yield* townRoad(pack, tile, edges, undefined, this.world.grade), open);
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
    const nearby = openCuttings(pack, this.world.levels, i, j);
    const shallow = nearby.filter(s => !sunken(s, ground.floor));
    const lined = linedBeside(nearby, this.world.levels, i, j);
    yield* carveTerrain(ground.mesh.geometry, nearby.filter(s => !shallow.includes(s)), pack, ground.floor, lined);
    const decks = this.world.levels.filter(l => l.level > 0).flatMap(l => [...l.spans(l.tile(i,j)!, DECK_REACH)]);
    const ceiling = deckCeiling([...decks, ...shallow]);
    yield* sinkUnderDecks(ground.mesh.geometry, ceiling);
    const walls = cuttingWalls(openCuttings(pack, this.world.levels, i, j, 0), nearby, pack, this.world.levels, ground.floor, edges, ceiling, lined);
    if (walls) group.add(walls);
    const surfaces = yield* townPavement(group, streets, deck, this.portal, { weight: () => 0, floor: ground.floor, footed: true }, this.materials['apron'] as THREE.MeshStandardMaterial);
    yield* townSidewalks(this.sidewalks, group, surfaces[0]?.geometry, this.world, deck, edges);
    this.world.decks.set(tile, deck);
    this.world.barriers.set(tile, edges);
    for (const layer of this.world.levels) {
      const own = layer.tile(i,j)!;
      if (!layer.spans(own).size) continue;
      const others = [pack, ...this.world.levels.filter(l => l !== layer)], open = onOtherLanes(layer, others);
      const rails = new SeamBarriers(layer, others);
      const road = openSeams(layer, own, yield* townRoad(layer, own, rails, undefined, this.grades.get(layer)), open);
      if (!road.spans.length) continue;
      const support = new TownDeck();
      for (const index of road.spans) support.add(road.sections[index], road.sections[index+1]);
      yield* townPavement(group, road, support, this.portal, undefined, this.materials['apron'] as THREE.MeshStandardMaterial);
      const structure = layer.level > 0 ? yield* deckStructure(road, ground.floor, [pack, ...this.world.levels.filter(l => l.level < layer.level)]) : tunnelLiner(layer.spans(own), new Set(nearby), pack, ceiling, this.world.roofed);
      if (structure) group.add(structure);
      this.world.decks.set(own, support);
      this.world.barriers.set(own, rails);
      yield;
    }
    return { i, j, group, overlay, material };
  }

  private pump(i: number, j: number, budget = 5) {
    const stop = performance.now() + budget;
    do {
      this.job ??= this.build(i,j);
      const result = this.job.next();
      if (!result.done) continue;
      const entry = result.value;
      this.mounted.set(halfKey(entry.i,entry.j), entry);
      // Visibility bounds are cached per scene root, so each streamed tile needs its own.
      entry.group.position.set(ORIGIN.x, ORIGIN.y, ORIGIN.z);
      mountStaticTile(this.scene, entry.group);
      this.job = undefined;
      this.dirty = true;
      return;
    } while (performance.now() < stop);
  }

  async prepare(x: number, z: number) {
    const localX = x - ORIGIN.x, localZ = z - ORIGIN.z;
    if (this.preparing || !this.world.has(Math.round(localX/W), Math.round(localZ/D))) return false;
    this.preparing = true;
    try {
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

  private pumpTraffic() {
    if (this.lanes) return;
    this.trafficJob ??= saoPauloTrafficSteps(this.world);
    const stop = performance.now() + TRAFFIC_BUDGET_MS;
    do {
      const step = this.trafficJob.next();
      if (!step.done) continue;
      this.lanes = step.value;
      this.trafficJob = undefined;
      return;
    } while (performance.now() < stop);
  }

  update(px: number, pz: number) {
    this.pumpTraffic();
    if (this.preparing) return false;
    const x = (px-ORIGIN.x)/W, z = (pz-ORIGIN.z)/D;
    const i = Math.round(x), j = Math.round(z);
    for (const [key, entry] of this.mounted) {
      if (Math.max(Math.abs(entry.i-i), Math.abs(entry.j-j)) <= KEEP) continue;
      this.mounted.delete(key);
      this.scene.remove(entry.group);
      const tile = this.world.pack.tile(entry.i,entry.j)!;
      this.world.floors.delete(tile);
      for (const layer of [this.world.pack, ...this.world.levels]) {
        const own = layer.tile(entry.i,entry.j)!;
        this.world.decks.delete(own);
        this.world.barriers.delete(own);
      }
      entry.overlay.dispose();
      entry.material.dispose();
      disposeRoadTile(entry.group);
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
