import type { Group } from 'three';

export interface WalkPoint { x: number; y: number; z: number }
export interface WalkPath {
  readonly points: readonly WalkPoint[];
  readonly distances: readonly number[];
  readonly length: number;
  readonly tile: WalkTile;
}
export interface WalkSite extends WalkPoint {
  path: WalkPath;
  distance: number;
  segment: number;
}

const CELL = 40;
const key = (i: number, j: number) => i * 65536 + j;

export class WalkTile {
  active = false;
  readonly sites = new Map<number, WalkSite[]>();
  readonly shops: { x: number; z: number }[] = [];

  add(points: readonly WalkPoint[]): void {
    if (points.length < 2) return;
    const distances = [0];
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      const step = Math.hypot(b.x - a.x, b.z - a.z);
      if (!(step > .001) || !Number.isFinite(step) || Math.abs(b.y - a.y) > step * .28) return;
      length += step;
      distances.push(length);
    }
    if (length < 8) return;
    const path = { points, distances, length, tile: this };
    const count = Math.ceil(length / 5);
    let segment = 0;
    for (let i = 0; i < count; i++) {
      const distance = length * (i + .5) / count;
      while (distances[segment + 1] < distance) segment++;
      const a = points[segment], b = points[segment + 1];
      const t = (distance - distances[segment]) / (distances[segment + 1] - distances[segment]);
      const x = a.x + t * (b.x - a.x), z = a.z + t * (b.z - a.z);
      const cell = key(Math.floor(x / CELL), Math.floor(z / CELL));
      let bucket = this.sites.get(cell);
      if (!bucket) this.sites.set(cell, bucket = []);
      bucket.push({ path, segment, distance, x, y: a.y + t * (b.y - a.y), z });
    }
  }
}

export class Sidewalks {
  private readonly tiles = new Set<WalkTile>();

  add(tile: WalkTile): void {
    tile.active = true;
    this.tiles.add(tile);
  }

  mount(group: Group, tile: WalkTile): void {
    group.addEventListener('added', () => this.add(tile));
    group.addEventListener('removed', () => {
      tile.active = false;
      this.tiles.delete(tile);
    });
  }

  commercial(x: number, z: number): boolean {
    let shops = 0;
    for (const tile of this.tiles) {
      for (const shop of tile.shops) {
        if ((shop.x - x) ** 2 + (shop.z - z) ** 2 < 42 ** 2 && ++shops >= 2) return true;
      }
    }
    return false;
  }

  nearby(x: number, z: number, reach: number, out: WalkSite[]): void {
    out.length = 0;
    for (const tile of this.tiles) {
      for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
        for (let j = Math.floor((z - reach) / CELL); j <= Math.floor((z + reach) / CELL); j++) {
          const bucket = tile.sites.get(key(i, j));
          if (!bucket) continue;
          for (const site of bucket) {
            if ((site.x - x) ** 2 + (site.z - z) ** 2 <= reach * reach) out.push(site);
          }
        }
      }
    }
  }
}
