import type { TerrainPhysics } from '../../terrain-physics';
import type { WheelFinish } from '../../../models/vehicle-physics';
import { walkHeight } from './girardi-walk';
import { TownWater } from './town-water';
import { SummitBlend } from './summit-blend';
import { TownGrade } from './town-grade';
import { TownDeck } from './town-deck';
import { MathUtils, Vector2 } from 'three';
import { CAMPOS_TOP, TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { GutterHit, GutterProbe } from '../../../models/gutter';
import type { Vehicle } from '../../../models/vehicle';
import { mountain } from './town-mountain';
import type { PlaceRoad } from '../../game/place-support';
import { supportAxles } from '../real-road/axle-support';
import { roadChunks, RAIL_OFFSET, ROAD_BED_M, type RealRoad } from '../real-road/real-road';
import { TownPack, type NearestSpan, type TownSpan, type TownTile } from './town-pack';
import { resolveBarrier, TownBarriers } from './town-walls';

// The tile that owns a corner can be across the seam from the far end of its arc.
const REACH = 26;
// A deck counts as under the wheels up to CLIMB above the last road height; one more than DROP below gives way to the terrain.
const CLIMB = 2;
const DROP = 3;
const key = (i: number, j: number) => i * 4096 + j;
export const halfKey = (i: number, j: number) => i + ',' + j;

export type TownOrigin = { readonly x: number; readonly y: number; readonly z: number };

export class TownWorld implements PlaceRoad {
  readonly blend: SummitBlend;
  readonly water: TownWater;
  readonly grade: TownGrade;
  readonly chunks: ReturnType<typeof roadChunks> | null;
  readonly floors = new Map<TownTile, (x: number, z: number) => number>();
  readonly decks = new Map<TownTile, TownDeck>();
  readonly barriers = new Map<TownTile, TownBarriers>();
  private readonly rails: TownBarriers;
  private readonly townEnd: number;
  private readonly corridor = new Set<number>();
  private readonly packs: readonly TownPack[];
  /** Streets with a tunnel roof built over them. */
  readonly roofed = new WeakSet<TownSpan>();
  private reference = NaN;

  constructor(readonly pack: TownPack, readonly origin: TownOrigin = CAMPOS_TOP, readonly route: RealRoad | null = mountain(),
              readonly levels: readonly TownPack[] = []) {
    this.packs = [pack, ...levels];
    this.chunks = route ? roadChunks(route, (x, z) => halfKey(Math.floor(x / (W/2)), Math.floor(z / (D/2)))) : null;
    this.rails = route ? TownBarriers.fromRoad(route, 1) : new TownBarriers();
    if (route && this.chunks) {
      // The first section is a seven-metre challenge runout beyond km 46.
      const { p } = route.sections[0];
      this.chunks.spans.get(halfKey(Math.floor(p.x / (W/2)), Math.floor(p.z / (D/2))))?.shift();
      for (const [x, z] of route.points) {
        const i = Math.round(x/W), j = Math.round(z/D);
        for (let a = i-1; a <= i+1; a++) for (let b = j-1; b <= j+1 && b < 37; b++) this.corridor.add(key(a,b));
      }
    }
    this.townEnd = (Math.max(...pack.manifest.tiles.map(tile => tile.j)) + .5) * D + REACH;
    this.grade = new TownGrade(pack);
    this.water = new TownWater(pack);
    this.blend = new SummitBlend(pack, (i,j) => this.has(i,j));
  }

  has(i: number, j: number) {
    return !!this.pack.tile(i,j) || this.corridor.has(key(i,j));
  }

  covers(x: number, z: number) {
    return this.has(Math.round((x - this.origin.x)/W), Math.round((z - this.origin.z)/D));
  }

  onRoad(worldX: number, worldZ: number) {
    const x = worldX - this.origin.x, z = worldZ - this.origin.z;
    if (this.pack.clearance(x,z) <= 0 || Number.isFinite(this.deckHeight(x,z,RAIL_OFFSET))) return true;
    if (!this.route) return false;
    const s = this.route.sample(x,z);
    return s.offset <= s.radius + RAIL_OFFSET;
  }

  terrain(tile: TownTile, x: number, z: number) {
    const urban = this.pack.height(tile,x,z,ROAD_BED_M);
    if (z <= 0 || !this.route) return urban;
    const near = this.route.sample(x,z);
    const clearance = near.offset - near.radius;
    const shoulder = (1 - MathUtils.smoothstep(clearance, 2, 19)) * MathUtils.smoothstep(z, 0, 2.5);
    const carve = Math.max(shoulder, this.blend.weight(x,z));
    if (carve === 0) return urban;
    const mountain = this.route.terrainHeight(x,z,near);
    return carve === 1 ? mountain : MathUtils.lerp(urban, mountain, carve);
  }

  private readonly contact = { asphalt: false };

  /** Road height the next queries are taken from, so a car under a viaduct keeps to its own street. */
  private readonly nearest: NearestSpan = { span: null, score: Infinity };

  /** Street under or nearest a world point, on the level closest to its height. */
  streetAt(worldX: number, worldY: number, worldZ: number): TownSpan | null {
    const best = this.nearest, { x, y, z } = this.origin;
    best.span = null;
    best.score = Infinity;
    for (const pack of this.packs) pack.nearestSpan(worldX - x, worldY - y, worldZ - z, best);
    return best.span;
  }

  /** A world point under a tunnel roof, not on the ground above it. */
  inTunnel(worldX: number, worldY: number, worldZ: number): boolean {
    const x = worldX - this.origin.x, y = worldY - this.origin.y, z = worldZ - this.origin.z;
    const s = this.streetAt(worldX,worldY,worldZ);
    if (s && this.roofed.has(s)) {
      const t = MathUtils.clamp(((x-s.x)*s.dx + (z-s.z)*s.dz) * s.invLengthSq, 0, 1);
      return Math.abs(y - s.y - t*s.dy) < DROP;
    }
    const near = this.route?.sample(x,z);
    return near?.structure === 'tunnel' && near.offset <= near.radius + RAIL_OFFSET && Math.abs(y - near.height) < DROP;
  }

  atHeight(worldY: number) {
    this.reference = this.levels.length ? worldY - this.origin.y : NaN;
  }

  private deckHeight(x: number, z: number, shoulder: number, hit?: GutterHit, walk = false) {
    this.contact.asphalt = false;
    const ceiling = Number.isNaN(this.reference) ? Infinity : this.reference + CLIMB;
    let y = -Infinity, verge = -Infinity;
    for (const pack of this.packs) {
      let paved = -Infinity, shoulderY = -Infinity;
      for (let u = Math.round((x-REACH)/W); u <= Math.round((x+REACH)/W); u++) {
        for (let v = Math.round((z-REACH)/D); v <= Math.round((z+REACH)/D); v++) {
          const owner = pack.tile(u,v);
          if (!owner) continue;
          const deck = this.decks.get(owner);
          if (!deck) continue;
          if (hit) {
            const level = deck.height(x,z,shoulder,hit,this.contact,ceiling);
            if (this.contact.asphalt) return level;
            continue;
          }
          paved = Math.max(paved,deck.pavementY(x,z,ceiling,walk));
          if (!walk) shoulderY = Math.max(shoulderY,deck.height(x,z,shoulder,undefined,undefined,ceiling));
        }
      }
      // Strips know one height across: beside a merging ramp only the asphalt itself has the right one.
      if (Number.isFinite(paved)) y = Math.max(y,paved);
      // A deck has no verge to fall back on: its shoulder stays at deck height up to the rail.
      else if (pack.level) y = Math.max(y,shoulderY);
      else verge = shoulderY;
    }
    return !Number.isFinite(y) && Number.isFinite(verge) ? this.grade.at(x,z,verge) : y;
  }

  private pastSummit(x: number, z: number) {
    if (!this.route) return false;
    const summit = this.route.sections[1];
    return z > 1 || (z >= -1 && x*summit.tx + z*summit.tz >= 0);
  }

  wheelSurface(worldX: number, worldZ: number, terrain: TerrainPhysics, previousY?: number): { y: number; finish: WheelFinish } {
    if (previousY !== undefined) this.atHeight(previousY);
    const x = worldX - this.origin.x, z = worldZ - this.origin.z;
    const y = this.groundY(worldX,worldZ) ?? 0;
    if (this.route && this.pastSummit(x,z)) {
      const near = this.route.surfaceSample(x,z);
      if (near.offset <= near.radius + RAIL_OFFSET || z >= this.townEnd || this.pack.clearance(x,z) > RAIL_OFFSET)
        return { y, finish: terrain.roadside(this.route,near,x,z) };
    }
    const clearance = this.pack.clearance(x,z);
    if (clearance <= 0 || Number.isFinite(this.deckHeight(x,z,0))) return { y, finish: 'asphalt' };
    if (clearance <= RAIL_OFFSET) return { y, finish: 'paving' };
    const walk = this.deckHeight(x,z,0,undefined,true);
    if (Number.isFinite(walk) && !(this.reference - walk > DROP)) return { y: this.origin.y + walk, finish: 'paving' };
    const pedestrian = this.pack.manifest.place === 'campos-town' && walkHeight(x,z) !== undefined;
    return { y, finish: pedestrian ? 'paving' : 'grass' };
  }

  groundY(worldX: number, worldZ: number): number | null {
    const TOP = this.origin;
    const x = worldX - TOP.x, z = worldZ - TOP.z;
    const i = Math.round(x/W), j = Math.round(z/D);
    if (!this.has(i,j)) return null;
    const tile = this.pack.tile(i,j);
    if (this.route) {
      const mountainSide = this.pastSummit(x,z);
      const near = mountainSide ? this.route.surfaceSample(x,z) : this.route.sample(x,z);
      if (mountainSide && near.offset <= near.radius + RAIL_OFFSET) return TOP.y + near.height;
      if (!tile) return TOP.y + this.route.terrainHeight(x,z,near);
    }
    if (!tile) return null;
    const deck = this.deckHeight(x,z,RAIL_OFFSET);
    if (Number.isFinite(deck) && !(this.reference - deck > DROP)) return TOP.y + deck;
    if (this.pack.clearance(x,z) <= RAIL_OFFSET) return TOP.y + this.grade.at(x,z);
    const walk = this.pack.manifest.place === 'campos-town' ? walkHeight(x,z) : undefined;
    if (walk !== undefined) return TOP.y + walk;
    return TOP.y + (this.floors.get(tile)?.(x,z) ?? this.water.shape(x,z,this.terrain(tile,x,z)));
  }

  private readonly gutterProbe: GutterProbe = (worldX, worldZ, hit) => {
    const x = worldX - this.origin.x, z = worldZ - this.origin.z;
    if (this.pastSummit(x,z)) this.route!.gutterProbe(x,z,hit);
    if (hit.offset > RAIL_OFFSET) hit.offset = -Infinity;
    if (z < this.townEnd) this.deckHeight(x,z,RAIL_OFFSET,hit);
  };

  support(v: Vehicle) {
    this.atHeight(v.roadY);
    v.gutterProbe = this.gutterProbe;
    supportAxles(this, v, v.wheelbase);
    v.roadCurv = 0;
  }

  private readonly wallNormal = new Vector2();
  private readonly wallHit = { top: NaN };

  vaultHeight(worldX: number, worldZ: number): number | null {
    const TOP = this.origin;
    const x = worldX - TOP.x, z = worldZ - TOP.z;
    if ((this.water.sample(x,z)?.edge ?? Infinity) < 1.5) return null;
    const near = this.route?.sample(x,z);
    if (near && z >= 0 && Math.abs(near.offset-near.radius-RAIL_OFFSET) < .4) {
      return near.structure === 'road' ? TOP.y + near.height + .954 : null;
    }
    this.wallHit.top = NaN;
    this.footObstacle(worldX,worldZ,.02,this.wallNormal,false,this.wallHit);
    if (!Number.isFinite(this.wallHit.top)) return null;
    return TOP.y + this.wallHit.top + this.pack.parapet(x,z);
  }

  footObstacle(worldX: number, worldZ: number, radius: number, out: Vector2, solidOnly: boolean, hit?: { top: number }): number {
    return this.obstacle(worldX,worldZ,radius,out,solidOnly ? true : 'foot',hit);
  }

  private readonly candidate = new Vector2();

  private obstacle(worldX: number, worldZ: number, radius: number, out: Vector2, filter: boolean | 'foot', hit?: { top: number }) {
    const x = worldX - this.origin.x, z = worldZ - this.origin.z;
    let depth = this.rails.push(x,z,radius,out,filter);
    if (filter && depth) return depth;
    for (const pack of this.packs) {
      for (let i = Math.round((x-radius-REACH)/W); i <= Math.round((x+radius+REACH)/W); i++) {
        for (let j = Math.round((z-radius-REACH)/D); j <= Math.round((z+radius+REACH)/D); j++) {
          const tile = pack.tile(i,j);
          if (!tile) continue;
          const next = this.barriers.get(tile)?.push(x,z,radius,this.candidate,filter,hit,this.reference) ?? 0;
          if (next <= depth) continue;
          depth = next;
          out.copy(this.candidate);
          if (filter) return depth;
        }
      }
    }
    return depth;
  }

  push(x: number, z: number, radius: number, out: Vector2): number {
    return this.obstacle(x, z, radius, out, false);
  }

  collide(pos: { x: number; y: number }, radius: number, out: Vector2) {
    return resolveBarrier(this, pos, radius, out);
  }
}
