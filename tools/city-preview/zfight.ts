import * as THREE from 'three';
import { BuildingType, buildUnit, type ShopSink } from '../../src/app/services/city/shophouse';
import { cornerHouse } from '../../src/app/services/city/corner-house';
import { CITY_STYLES } from '../../src/app/services/city/styles/catalog';

interface Tri { key: string; pts: [number, number][]; d: number; }

const TYPES: [BuildingType | 'cornerHouse', number, number, number?, number?, boolean?][] = [
  ['shop', 11, 3], ['pencil', 7, 5], ['apartment', 18, 4], ['office', 20, 5], ['warehouse', 22, 1], ['parking', 18, 3], ['pitched', 10, 2], ['civic', 28, 3],
  ['tower', 18, 6], ['hotel', 18, 5], ['mall', 34, 3], ['market', 26, 1], ['school', 26, 2], ['museum', 26, 3], ['stadium', 36, 3], ['factory', 26, 1],
  ['silos', 16, 4], ['containers', 22, 1], ['temple', 22, 3], ['clockTower', 10, 5], ['walkup', 14, 4], ['mainStreet', 11, 2], ['artDeco', 20, 6], ['diner', 12, 1],
  ['haussmann', 20, 5], ['palazzo', 16, 4], ['gabled', 8, 4], ['freightDepot', 22, 1], ['terraceFlats', 16, 4], ['observatory', 20, 2], ['memorial', 16, 3],
  ['rowHomes', 20, 2], ['gardenVilla', 14, 2], ['slabBlock', 24, 4], ['setbackTower', 20, 6], ['supermarket', 24, 1], ['cinema', 18, 2], ['bank', 18, 3],
  ['cornerRestaurant', 12, 1], ['shoppingParade', 24, 1], ['workshop', 18, 1], ['logisticsCenter', 30, 1], ['hospital', 28, 4], ['library', 22, 2], ['theater', 24, 3],
  ['policeStation', 18, 2], ['busTerminal', 28, 1], ['waterTower', 16, 4], ['fachwerk', 12, 3], ['rathaus', 24, 3], ['russianBlock', 22, 5], ['orthodoxHall', 24, 3],
  ['haveli', 18, 3], ['chhatriHall', 24, 3], ['chineseShop', 14, 3], ['guildHall', 24, 3], ['hanok', 18, 1], ['hanokHall', 24, 2], ['frenchCafe', 14, 3],
  ['chateau', 24, 3], ['pombaline', 14, 4], ['azulejoHall', 24, 3], ['colonial', 14, 2], ['casario', 8, 3], ['modernist', 20, 5],
  ['cornerRestaurant', 14, 1, -1, 4],
  ['cornerHouse', 10, 1, 60], ['cornerHouse', 10, 2, 90], ['cornerHouse', 10, 2, 120],
  ['cornerHouse', 10, 1, 60, undefined, true], ['cornerHouse', 10, 2, 90, undefined, true], ['cornerHouse', 10, 2, 120, undefined, true],
];
const GAP = 0.004;
const REACH = 4;
const MIN_AREA = Number(process.env['MIN_AREA'] ?? 0.08);
const only = process.env['TYPE'];
const MAX_GAP = Number(process.env['MAX_GAP'] ?? Infinity);
const unitBox = new THREE.BoxGeometry(1, 1, 1);

function area(poly: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    sum += x0 * y1 - x1 * y0;
  }
  return sum / 2;
}

function clip(subject: [number, number][], clipper: [number, number][]): [number, number][] {
  let out = subject;
  const sign = Math.sign(area(clipper)) || 1;
  for (let i = 0; i < clipper.length && out.length; i++) {
    const [ax, ay] = clipper[i], [bx, by] = clipper[(i + 1) % clipper.length];
    const side = (p: [number, number]): number => sign * ((bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax));
    const next: [number, number][] = [];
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

interface Hit { id: string; area: number; point: THREE.Vector3; normal: THREE.Vector3; }
const findings = new Map<string, { area: number; styles: Set<string>; at: string }>();

function blocked(origin: THREE.Vector3, dir: THREE.Vector3, soup: Float32Array, count: number): boolean {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), target = new THREE.Vector3();
  const ray = new THREE.Ray(origin, dir);
  for (let i = 0; i < count; i += 9) {
    a.set(soup[i], soup[i + 1], soup[i + 2]);
    b.set(soup[i + 3], soup[i + 4], soup[i + 5]);
    c.set(soup[i + 6], soup[i + 7], soup[i + 8]);
    const hit = ray.intersectTriangle(a, b, c, false, target);
    if (hit && hit.distanceTo(origin) < REACH) return true;
  }
  return false;
}

for (const style of CITY_STYLES) {
  for (const [type, width, floors, cornerSide, cornerArc, rounded] of TYPES) {
    if (only && only !== type) continue;
    const buckets = new Map<string, Tri[]>();
    const hits: Hit[] = [];
    const soup: number[] = [];
    const add = (key: string, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): void => {
      const position = geometry.attributes['position'];
      const index = geometry.index;
      const count = index ? index.count : position.count;
      const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < count; i += 3) {
        for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(matrix);
        const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
        if (n.length() < 1e-5) continue;
        n.normalize().multiplyScalar(matrix.determinant() < 0 ? -1 : 1);
        for (const p of v) soup.push(p.x, p.y, p.z);
        if (n.y < -0.5 || key === 'windowGlow') continue;
        const d = n.dot(v[0]);
        const axis = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
        const e1 = new THREE.Vector3().crossVectors(axis, n).normalize();
        const e2 = new THREE.Vector3().crossVectors(n, e1);
        const normalKey = `${Math.round(n.x * 50)},${Math.round(n.y * 50)},${Math.round(n.z * 50)}`;
        const slot = Math.round(d / GAP);
        const tri: Tri = { key, d, pts: v.map(p => [p.dot(e1), p.dot(e2)] as [number, number]) };
        for (const s of [slot - 1, slot, slot + 1]) {
          const other = buckets.get(`${normalKey}|${s}`);
          if (!other) continue;
          for (const o of other) {
            if (o.key === key || Math.abs(o.d - d) > MAX_GAP) continue;
            const shared = clip(tri.pts, o.pts);
            const size = Math.abs(area(shared));
            if (size < 1e-4) continue;
            let cx = 0, cy = 0;
            for (const [x, y] of shared) { cx += x / shared.length; cy += y / shared.length; }
            const point = e1.clone().multiplyScalar(cx).addScaledVector(e2, cy).addScaledVector(n, d + 0.03);
            hits.push({ id: `${type} | ${[key, o.key].sort().join(' x ')} | n=${normalKey}`, area: size, point, normal: n.clone() });
          }
        }
        const mine = `${normalKey}|${slot}`;
        const list = buckets.get(mine) ?? [];
        list.push(tri);
        buckets.set(mine, list);
      }
    };
    const sink: ShopSink = {
      box: (k, x, y, z, sx, sy, sz) => add(k, unitBox, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz))),
      geo: (k, g, x, y, z, sx, sy, sz, ry) => add(k, g, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz))),
    };
    const rect = { x: 0, z: 0, sx: width, sz: 18 };
    if (type === 'cornerHouse') cornerHouse(sink, () => undefined, { ...rect, sz: 9 }, cornerSide ?? 90, floors, 31, style, rounded);
    else buildUnit(sink, { type, rect, floors, cornerSide, cornerArc }, true, 1, 31, true, true, true, style);
    const flat = new Float32Array(soup);
    const byId = new Map<string, Hit[]>();
    for (const hit of hits) byId.set(hit.id, [...(byId.get(hit.id) ?? []), hit]);
    for (const [id, list] of byId) {
      list.sort((a, b) => b.area - a.area);
      const open = list.slice(0, 6).filter(hit => !blocked(hit.point, hit.normal, flat, flat.length));
      if (!open.length) continue;
      const exposed = open.reduce((sum, hit) => sum + hit.area, 0);
      if (process.env['DETAIL']) for (const hit of open.slice(0, 3)) console.log(`   ${style.key} ${id} a=${hit.area.toFixed(2)} at ${hit.point.x.toFixed(2)},${hit.point.y.toFixed(2)},${hit.point.z.toFixed(2)}`);
      const entry = findings.get(id) ?? { area: 0, styles: new Set<string>(), at: '' };
      entry.area = Math.max(entry.area, exposed);
      entry.styles.add(style.key);
      if (!entry.at) entry.at = `at ${open[0].point.x.toFixed(1)},${open[0].point.y.toFixed(2)},${open[0].point.z.toFixed(1)}`;
      findings.set(id, entry);
    }
  }
}

const rows = [...findings.entries()].filter(([, f]) => f.area >= MIN_AREA).sort((a, b) => b[1].area - a[1].area);
for (const [id, f] of rows) console.log(`${f.area.toFixed(2).padStart(8)} m2  ${id}  [${f.styles.size} styles] ${f.at}`);
console.log(`PAIRS ${rows.length}`);
