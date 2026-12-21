import { Frustum, Matrix4, type Camera, type Vector3 } from 'three';
import { civilians } from '../game/anime-player/cast';
import type { Sidewalks, WalkPoint, WalkSite } from './sidewalks';
import { Walker } from './walker';

const RANGE = 64;
const MARGIN = 2.6;

function clearance(view: Frustum, point: WalkPoint): number {
  let gap = Infinity;
  for (const plane of view.planes) {
    const n = plane.normal;
    gap = Math.min(gap, n.x * point.x + n.y * (point.y + .94) + n.z * point.z + plane.constant);
  }
  return gap;
}

export class Crowd {
  readonly walkers: Walker[] = [];
  private readonly sites: WalkSite[] = [];
  private readonly view = new Frustum();
  private readonly previous = new Frustum();
  private readonly clip = new Matrix4();
  private next = 0;
  private refresh = 0;
  private lastX = NaN;
  private lastZ = NaN;
  private paths?: Sidewalks;

  clear(): void {
    this.paths = undefined;
    this.sites.length = this.walkers.length = 0;
    this.refresh = 0;
    this.lastX = this.lastZ = NaN;
  }

  visible(point: WalkPoint): boolean {
    return clearance(this.view, point) >= -1.25;
  }

  update(paths: Sidewalks, camera: Camera, offset: Vector3, x: number, z: number, dt: number, initial = false): void {
    if (initial || paths !== this.paths) {
      this.clear();
      this.paths = paths;
    }
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.view.setFromProjectionMatrix(this.clip);
    for (const plane of this.view.planes) plane.constant += plane.normal.dot(offset);
    const people = this.walkers;
    for (let i = people.length - 1; i >= 0; i--) {
      const walker = people[i];
      if (!walker.path.tile.active) {
        people.splice(i, 1);
        continue;
      }
      walker.advance(dt, people);
      walker.unseen = clearance(this.view, walker) < -MARGIN ? walker.unseen + dt : 0;
    }
    this.refresh -= dt;
    if (this.refresh > 0) return;
    this.refresh = .2;
    const target = paths.commercial(x, z) ? 6 : 3;
    const moving = (x - this.lastX) ** 2 + (z - this.lastZ) ** 2 > .25;
    const dx = moving ? x - this.lastX : -camera.matrixWorld.elements[8];
    const dz = moving ? z - this.lastZ : -camera.matrixWorld.elements[10];
    const norm = Math.hypot(dx, dz) || 1;
    const fx = dx / norm, fz = dz / norm;
    for (let i = people.length - 1; i >= 0; i--) {
      const walker = people[i];
      if (!walker.unseen) continue;
      const u = walker.x - x, v = walker.z - z;
      const behind = moving && u * fx + v * fz < -10;
      if (people.length > target || u*u + v*v > RANGE*RANGE || (behind && walker.unseen > .55)) people.splice(i, 1);
    }

    if (people.length < target) {
      paths.nearby(x, z, RANGE, this.sites);
      while (people.length < target) {
        if (!this.spawn(x, z, fx, fz, initial)) break;
      }
      this.sites.length = 0;
    }
    this.lastX = x;
    this.lastZ = z;
    this.previous.copy(this.view);
  }

  private spawn(x: number, z: number, fx: number, fz: number, initial: boolean): boolean {
    let best: WalkSite | undefined, cost = Infinity;
    for (const site of this.sites) {
      const u = site.x - x, v = site.z - z;
      const radius = Math.sqrt(u*u + v*v);
      if (radius < (initial ? 5 : 9)) continue;
      const gap = clearance(this.view, site);
      if (!initial && (gap >= -MARGIN || (Number.isFinite(this.lastX) && clearance(this.previous, site) >= -MARGIN))) continue;
      let score = Math.abs(radius - (initial ? 14 : 24)) + Math.max(0, -gap) * 1.5
        - (u * fx + v * fz) / radius * (initial ? 5 : 16);
      if (initial && gap < 0) score += 45;
      if (score >= cost) continue;
      for (const other of this.walkers) {
        const d = (site.x - other.x) ** 2 + (site.z - other.z) ** 2;
        if (d < 7 ** 2) { score = Infinity; break; }
        if (site.path === other.path) score += 9;
      }
      if (score < cost) { best = site; cost = score; }
    }
    if (!best) return false;
    const a = best.path.points[best.segment], b = best.path.points[best.segment + 1];
    const toward = (x - best.x) * (b.x - a.x) + (z - best.z) * (b.z - a.z);
    const direction = initial ? (this.next % 2 ? -1 : 1) : (toward < 0 ? -1 : 1);
    let id: number;
    do { id = this.next++ * 5 % civilians.length; } while (this.walkers.some(other => other.id === id));
    this.walkers.push(new Walker(best, id, direction));
    return true;
  }
}
