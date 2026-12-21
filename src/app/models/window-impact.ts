import { BufferGeometry, Matrix4, Mesh, Triangle, Vector3, Vector4 } from 'three';
import type { Vehicle } from './vehicle';

const panes = new WeakMap<BufferGeometry, { matrix: Matrix4; width: number; height: number; faces: Triangle[][] }>();

export class WindowImpact {
  private readonly triangles: Triangle[][] = [[], [], [], []];
  private readonly target = new Vector3();
  private readonly point = new Vector3();

  constructor(glass: Mesh, local: Matrix4, private readonly car: Vehicle) {
    const cached = panes.get(glass.geometry);
    const { wid, hgt } = car.spec;
    if (cached && cached.width === wid && cached.height === hgt &&
      local.elements.every((value, i) => Math.abs(value - cached.matrix.elements[i]) < 1e-6)) {
      this.triangles = cached.faces;
      return;
    }
    const { index, attributes } = glass.geometry;
    const pos = attributes['position'];
    const vertex = (i: number) => new Vector3().fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(local);
    const normal = new Vector3(), center = new Vector3();
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      const triangle = new Triangle(vertex(i), vertex(i + 1), vertex(i + 2));
      triangle.getNormal(normal);
      triangle.getMidpoint(center);
      if (center.y < car.spec.hgt * .46 || Math.abs(normal.y) > .98) continue;
      const side = Math.abs(normal.x) > Math.abs(normal.z);
      if (side && Math.abs(center.x) < car.spec.wid * .21) continue;
      const pane = side ? (center.x > 0 ? 0 : 1) : (normal.z > 0 ? 2 : 3);
      this.triangles[pane].push(triangle);
    }
    panes.set(glass.geometry, { matrix: local, width: wid, height: hgt, faces: this.triangles });
  }

  place(hit: Vector4, pane: number, x: number, z: number, strength: number): void {
    const { spec, type } = this.car;
    const side = pane < 2;
    const cab = type === 'truck' || type === 'semi';
    if (cab && (pane === 3 || (side && z < spec.len / 2 - 2.6))) return;
    if (type === 'pickup' && side && z < -1) return;
    const y = spec.hgt * (cab || type === 'bus' ? .66 : .78);
    this.target.set(x, y, z);
    let best = Infinity;
    for (const triangle of this.triangles[pane]) {
      triangle.closestPointToPoint(this.target, this.point);
      const dx = x - this.point.x, dy = y - this.point.y, dz = z - this.point.z;
      const score = (side ? .1 : 1) * dx * dx + 4 * dy * dy + (side ? 1 : .1) * dz * dz;
      if (score >= best) continue;
      best = score;
      hit.set(this.point.x, this.point.y, this.point.z, side ? -strength : strength);
    }
  }
}
