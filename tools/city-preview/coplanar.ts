import * as THREE from 'three';

type P2 = [number, number];
interface Tri { key: string; pts: P2[]; src: string; d: number; }
export interface Overlap { pair: string; area: number; point: THREE.Vector3; sources: string; gap: number; }

const GAP = 0.004;
const REACH = 4;
const SKY = 60;
const CELL = 2;
const SKIP = new Set(['windowGlow']);

function area(poly: readonly P2[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
}

function clip(subject: P2[], clipper: readonly P2[]): P2[] {
  let out = subject;
  const sign = Math.sign(area(clipper)) || 1;
  for (let i = 0; i < clipper.length && out.length; i++) {
    const [ax, ay] = clipper[i], [bx, by] = clipper[(i + 1) % clipper.length];
    const side = (p: P2): number => sign * ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax));
    const next: P2[] = [];
    for (let j = 0; j < out.length; j++) {
      const cur = out[j], prev = out[(j + out.length - 1) % out.length];
      const sc = side(cur), sp = side(prev);
      if ((sc >= 0) !== (sp >= 0)) {
        const t = sp / (sp - sc);
        next.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
      }
      if (sc >= 0) next.push(cur);
    }
    out = next;
  }
  return out;
}

/** Finds faces of different keys sharing one plane and left uncovered: what the depth buffer shows as z-fighting. */
export class Coplanar {
  private readonly buckets = new Map<string, Tri[]>();
  private readonly soup: number[] = [];
  private readonly grid = new Map<string, number[]>();
  private readonly hits: (Overlap & { normal: THREE.Vector3 })[] = [];
  private readonly v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  private readonly pos = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly scl = new THREE.Vector3();

  add(key: string, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): void {
    const position = geometry.attributes['position'];
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const v = this.v;
    matrix.decompose(this.pos, this.quat, this.scl);
    const mirror = matrix.determinant() < 0 ? -1 : 1;
    const f = (n: number): string => n.toFixed(2);
    const src = `${key}@(${f(this.pos.x)},${f(this.pos.y)},${f(this.pos.z)}) s(${f(this.scl.x)},${f(this.scl.y)},${f(this.scl.z)}) tris=${count / 3}`;
    for (let i = 0; i < count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrix);
      const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
      if (n.length() < 1e-6) continue;
      n.normalize().multiplyScalar(mirror);
      this.index(v);
      if (n.y < -0.5 || SKIP.has(key)) continue;
      const d = n.dot(v[0]);
      const axis = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const e1 = new THREE.Vector3().crossVectors(axis, n).normalize();
      const e2 = new THREE.Vector3().crossVectors(n, e1);
      const normalKey = `${Math.round(n.x * 50)},${Math.round(n.y * 50)},${Math.round(n.z * 50)}`;
      const slot = Math.round(d / GAP);
      const tri: Tri = { key, src, d, pts: v.map(p => [p.dot(e1), p.dot(e2)] as P2) };
      for (const s of [slot - 1, slot, slot + 1]) {
        for (const o of this.buckets.get(`${normalKey}|${s}`) ?? []) {
          if (o.key === key) continue;
          const shared = clip(tri.pts, o.pts);
          const size = Math.abs(area(shared));
          if (size < 1e-4) continue;
          let cx = 0, cy = 0;
          for (const [x, y] of shared) { cx += x / shared.length; cy += y / shared.length; }
          const point = e1.clone().multiplyScalar(cx).addScaledVector(e2, cy).addScaledVector(n, Math.max(d, o.d) + 0.015);
          this.hits.push({ pair: `${[key, o.key].sort().join(' x ')} | n=${normalKey}`, area: size, point, normal: n.clone(), sources: `${src}  <>  ${o.src}`, gap: Math.abs(d - o.d) });
        }
      }
      const slotKey = `${normalKey}|${slot}`;
      const list = this.buckets.get(slotKey);
      if (list) list.push(tri);
      else this.buckets.set(slotKey, [tri]);
    }
  }

  /** Exposed overlaps; a hit whose normal runs into other geometry within `REACH` is hidden and dropped. */
  overlaps(): Overlap[] {
    const out: Overlap[] = [];
    for (const hit of this.hits) if (!this.blocked(hit.point, hit.normal)) out.push({ pair: hit.pair, area: hit.area, point: hit.point, sources: hit.sources, gap: hit.gap });
    return out;
  }

  private cell(x: number, y: number, z: number): string {
    return `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
  }

  private index(v: readonly THREE.Vector3[]): void {
    const id = this.soup.length;
    for (const p of v) this.soup.push(p.x, p.y, p.z);
    const lo = new THREE.Vector3().copy(v[0]).min(v[1]).min(v[2]);
    const hi = new THREE.Vector3().copy(v[0]).max(v[1]).max(v[2]);
    for (let x = Math.floor(lo.x / CELL); x <= Math.floor(hi.x / CELL); x++)
      for (let y = Math.floor(lo.y / CELL); y <= Math.floor(hi.y / CELL); y++)
        for (let z = Math.floor(lo.z / CELL); z <= Math.floor(hi.z / CELL); z++) {
          const key = `${x},${y},${z}`;
          const list = this.grid.get(key);
          if (list) list.push(id);
          else this.grid.set(key, [id]);
        }
  }

  private blocked(origin: THREE.Vector3, dir: THREE.Vector3): boolean {
    const seen = new Set<number>();
    const ray = new THREE.Ray(origin, dir);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), target = new THREE.Vector3();
    const s = this.soup;
    const reach = dir.y > 0.5 ? SKY : REACH;
    for (let t = 0; t <= reach; t += CELL / 2) {
      const p = origin.clone().addScaledVector(dir, t);
      for (const id of this.grid.get(this.cell(p.x, p.y, p.z)) ?? []) {
        if (seen.has(id)) continue;
        seen.add(id);
        a.set(s[id], s[id + 1], s[id + 2]);
        b.set(s[id + 3], s[id + 4], s[id + 5]);
        c.set(s[id + 6], s[id + 7], s[id + 8]);
        const hit = ray.intersectTriangle(a, b, c, false, target);
        if (hit && hit.distanceTo(origin) < (dir.y > 0.5 ? SKY : REACH)) return true;
      }
    }
    return false;
  }
}
