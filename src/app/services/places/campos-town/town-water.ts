import { creekBank, girardiCreek } from './girardi-creek';
import { MathUtils } from 'three';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownPack } from './town-pack';

interface Point { x: number; z: number }
interface Station extends Point { level: number; distance: number }
interface Reach { a: Station; b: Station; inv: number; radius: number; narrow: boolean; park?: boolean }
interface Lake { ring: Point[]; level: number; flows?: boolean }
interface Cell { reaches: Reach[]; lakes: Lake[]; stream?: boolean }

export const CELL = 32;
const STREAM_MARGIN = 2.6;
const BANK = 22;
export const key = (i: number, j: number) => i * 65536 + j;

function joinedLines(pack: TownPack, kind: string) {
  const lines = pack.manifest.features.filter(f => f.kind === kind).map(({ p }) =>
    Array.from({ length: p.length / 2 }, (_, i) => ({ x: p[2*i] / 100, z: p[2*i+1] / 100 })));
  if (kind === 'water') return lines;
  const same = (a: Point, b: Point) => a.x === b.x && a.z === b.z;
  for (const line of lines) {
    if (!line.length) continue;
    for (let side = 0; side < 2; side++) {
      line.reverse();
      for (;;) {
        const end = line.at(-1)!;
        const other = lines.find(l => l !== line && l.length && (same(end,l[0]) || same(end,l.at(-1)!)));
        if (!other) break;
        if (!same(end,other[0])) other.reverse();
        line.push(...other.splice(0).slice(1));
      }
    }
  }
  return lines.filter(line => line.length > 1);
}

export function lakeDistance(ring: Point[], x: number, z: number): number {
  let inside = false, best = Infinity;
  for (let i = 0, j = ring.length-1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], dx = b.x-a.x, dz = b.z-a.z;
    const square = dx*dx + dz*dz;
    if (!square) continue;
    if ((a.z > z) !== (b.z > z) && x < a.x + (z-a.z)*dx/dz) inside = !inside;
    const t = MathUtils.clamp(((x-a.x)*dx + (z-a.z)*dz)/square, 0, 1);
    best = Math.min(best, (x-a.x-t*dx)**2 + (z-a.z-t*dz)**2);
  }
  return (inside ? -1 : 1) * Math.sqrt(best);
}

export class TownWater {
  readonly cells = new Map<number, Cell>();

  constructor(private readonly pack: TownPack) {
    const named = (kind: string) => pack.manifest.features.filter(f => f.kind === kind).map(f => f.name);
    const rivers = new Set(pack.campos ? [] : named('river')), names = named('water');
    for (const [n, ring] of joinedLines(pack, 'water').entries()) {
      const level = Math.min(...ring.map(p => this.elevation(p.x,p.z))) - 1.3;
      if (!Number.isFinite(level)) continue;
      // The outline of a river runs downhill with its line: one level for all of it leaves the upper reaches dry.
      const lake: Lake = { ring, level, flows: !!names[n] && rivers.has(names[n]) };
      this.index(ring, BANK, cell => cell.lakes.push(lake));
    }
    for (const kind of ['river', 'stream']) {
      for (const line of joinedLines(pack,kind)) this.channel(line, kind === 'river' ? 6 : 1);
    }
  }

  private elevation(x: number, z: number) {
    const tile = this.pack.tile(Math.round(x/W), Math.round(z/D));
    return tile ? this.pack.naturalHeight(tile,x,z) : Infinity;
  }

  private index(points: Point[], pad: number, add: (cell: Cell) => void) {
    const xs = points.map(p => p.x), zs = points.map(p => p.z);
    for (let i = Math.floor((Math.min(...xs)-pad)/CELL); i <= (Math.max(...xs)+pad)/CELL; i++) {
      for (let j = Math.floor((Math.min(...zs)-pad)/CELL); j <= (Math.max(...zs)+pad)/CELL; j++) {
        const id = key(i,j);
        let cell = this.cells.get(id);
        if (!cell) this.cells.set(id, cell = { reaches: [], lakes: [] });
        add(cell);
      }
    }
  }

  private channel(line: Point[], radius: number) {
    const stations: Station[] = [];
    let distance = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i-1], b = line[i], length = Math.hypot(b.x-a.x,b.z-a.z);
      if (!length) continue;
      const count = Math.ceil(length / 10);
      for (let n = i === 1 ? 0 : 1; n <= count; n++) {
        const x = MathUtils.lerp(a.x,b.x,n/count), z = MathUtils.lerp(a.z,b.z,n/count);
        const level = this.elevation(x,z) - (radius > 1 ? 0.95 : 0.7);
        if (Number.isFinite(level)) stations.push({ x,z,level,distance: distance + length*n/count });
      }
      distance += length;
    }
    if (stations.length < 2) return;
    if (stations[0].level < stations.at(-1)!.level) stations.reverse();
    // Smooth DEM spikes before enforcing a downhill profile across survey joins.
    const raw = stations.map(s => s.level);
    const span = radius > 1 ? 12 : 2;
    for (let i = 0; i < stations.length; i++) {
      let sum = 0, weight = 0;
      for (let k = Math.max(0,i-span); k <= Math.min(i+span,stations.length-1); k++) {
        const w = span + 1 - Math.abs(k-i);
        sum += raw[k]*w;
        weight += w;
      }
      const station = stations[i];
      station.level = sum/weight;
      const cell = this.cells.get(key(Math.floor(station.x/CELL),Math.floor(station.z/CELL)));
      for (const lake of cell?.lakes ?? []) {
        if (!lake.flows && lakeDistance(lake.ring,station.x,station.z) < radius + 12) station.level = lake.level;
      }
      // City avenues run along the channel and over culverts: the water stays under the lowest of them.
      if (!this.pack.campos) station.level = Math.min(station.level, this.pack.lowestStreet(station.x,station.z,20) - .5);
    }
    // Constrain the bed from downstream first so a low valley cannot produce a sudden step.
    const grade = radius > 1 ? 0.022 : 0.12;
    for (let i = stations.length-2; i >= 0; i--) {
      const a = stations[i], b = stations[i+1];
      a.level = Math.min(a.level, b.level + grade*Math.abs(b.distance-a.distance));
    }
    const creek = radius === 6 && this.pack.manifest.place === 'campos-town' ? girardiCreek(stations) : undefined;
    for (let i = 1; i < stations.length; i++) {
      const a = stations[i-1], b = stations[i];
      if (creek && b === creek[0]) continue;
      b.level = Math.min(b.level, a.level);
      const inv = 1 / ((b.x-a.x)**2 + (b.z-a.z)**2);
      if (!Number.isFinite(inv)) continue;
      // Parallel streets pinch the river between the two embankments here.
      const park = creek?.includes(a) ?? false;
      const narrow = park || radius === 1 || (a.x > 2590 && a.x < 2810 && a.z < -2620 && a.z > -2760);
      const width = park ? 1.95 + 1.8 * MathUtils.smoothstep(Math.abs(a.x-1750),65,130) : radius;
      const reach = { a,b,inv,radius: width,narrow,park };
      this.index([a,b],radius+BANK+(this.pack.campos ? 0 : 16),cell => cell.reaches.push(reach));
      if (narrow) this.index([a,b],park ? 18 : radius+STREAM_MARGIN,cell => cell.stream = true);
    }
  }

  near(minX: number, minZ: number, streamsOnly = false) {
    for (let i = Math.floor(minX/CELL); i <= (minX+W)/CELL; i++) {
      for (let j = Math.floor(minZ/CELL); j <= (minZ+D)/CELL; j++) {
        const cell = this.cells.get(key(i,j));
        if (!cell) continue;
        if (!streamsOnly) return true;
        if (!cell.stream) continue;
        for (const {a,b,narrow,radius} of cell.reaches) {
          const pad = radius + STREAM_MARGIN;
          if (narrow && Math.max(a.x,b.x) >= minX-pad && Math.min(a.x,b.x) <= minX+W+pad
            && Math.max(a.z,b.z) >= minZ-pad && Math.min(a.z,b.z) <= minZ+D+pad) return true;
        }
      }
    }
    return false;
  }

  refineStream(x: number, z: number) {
    if (!this.cells.get(key(Math.floor(x/CELL),Math.floor(z/CELL)))?.stream) return false;
    const point = this.sample(x,z);
    return !!point?.stream && point.edge < (point.park ? 12 : STREAM_MARGIN);
  }

  sample(x: number, z: number) {
    const cell = this.cells.get(key(Math.floor(x/CELL),Math.floor(z/CELL)));
    if (!cell) return;
    let edge = BANK, level = 0, stream = false, park = false, near = Infinity, flow = 0;
    for (const {a,b,inv,radius,narrow,park: local} of cell.reaches) {
      const dx = b.x-a.x, dz = b.z-a.z;
      const t = MathUtils.clamp(((x-a.x)*dx + (z-a.z)*dz)*inv,0,1);
      const gap = Math.sqrt((x-a.x-t*dx)**2 + (z-a.z-t*dz)**2) - radius;
      if (gap < near) {
        near = gap;
        flow = MathUtils.lerp(a.level,b.level,t);
      }
      if (gap >= edge) continue;
      edge = gap;
      level = flow;
      stream = narrow;
      park = !!local;
    }
    for (const lake of cell.lakes) {
      const gap = lakeDistance(lake.ring,x,z);
      if (gap > edge || lake.flows && near === Infinity) continue;
      edge = gap;
      level = lake.flows ? flow : lake.level;
      stream = false;
      park = false;
    }
    return edge < BANK ? {edge,level,stream,park} : undefined;
  }

  shape(x: number, z: number, ground: number) {
    const point = this.sample(x,z);
    if (!point || this.pack.onTerrace(x,z)) return ground;
    const {edge,level} = point;
    const clearance = this.pack.clearance(x,z,26);
    if (point.park) {
      return creekBank(x,z,level,edge,ground,clearance);
    }
    const room = Math.max(0,clearance-4);
    const shore = MathUtils.smoothstep(x,4088,4100) * (1-MathUtils.smoothstep(x,4210,4215))
      * (1-MathUtils.smoothstep(Math.abs(z+3590),31,39));
    const contour = .56*Math.sin(x*.37+z*.29)+.32*Math.cos(z*.81-x*.58);
    const bank = MathUtils.clamp((edge-.6+shore*contour)*(.42-.13*shore),-1.8,2.8);
    const blend = 1 - MathUtils.smoothstep(edge, 5, BANK);
    const target = level + bank - ground;
    let limit = -0.51*room;
    if (target < limit && room > 0 && edge < 14) {
      // Measure the deeper cut from the road grade, not the already smoothed embankment.
      const floor = MathUtils.clamp(this.pack.bankFloor(x,z)-ground, -12, limit);
      limit = MathUtils.lerp(floor,limit,MathUtils.smoothstep(edge,-2,14));
    }
    if (point.stream && edge < 0) limit = Math.min(limit,Math.max(-5.5,(3-clearance)*1.8));
    const cover = 1 - MathUtils.smoothstep(Math.hypot(x-3390,z+3275), 35, 85);
    const cut = MathUtils.clamp(target,limit,Math.min(7,0.42*room));
    return ground + cut * blend * (1 - cover);
  }
}
