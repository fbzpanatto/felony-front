import * as THREE from 'three';
import { sharedPlane } from './coplanar';

const tolerance = 0.001;
const identity = new THREE.Matrix4();

export class TriangleScan {
  private readonly faces: { key: string; doubleSided: boolean; box: THREE.Box3; points: THREE.Vector3[]; normal: THREE.Vector3 }[] = [];

  add(key: string, geo: THREE.BufferGeometry, matrix = identity, doubleSided = false): void {
    const pos = geo.getAttribute('position'), index = geo.index;
    for (let i = 0; i < (index?.count ?? pos.count); i += 3) {
      const points = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(pos, index?.getX(i + j) ?? i + j).applyMatrix4(matrix));
      const [a, b, c] = points;
      const normal = THREE.Triangle.getNormal(a, b, c, new THREE.Vector3());
      if (!normal.lengthSq()) continue;
      const box = new THREE.Box3().setFromPoints(points).expandByScalar(tolerance);
      this.faces.push({ key, doubleSided, points, box, normal });
    }
  }

  check(label: string): void {
    const faces = this.faces.sort((a, b) => a.box.min.x - b.box.min.x);
    let count = 0, area = 0;
    for (const [i, a] of faces.entries()) {
      for (let j = i + 1; j < faces.length; j++) {
        const b = faces[j];
        if (b.box.min.x > a.box.max.x) break;
        if (!a.box.intersectsBox(b.box)) continue;
        if (!a.doubleSided && !b.doubleSided && a.normal.dot(b.normal) < 0) continue;
        const hit = sharedPlane(a.points, a.normal, b.points, b.normal, tolerance);
        if (!hit) continue;
        if (++count <= 2) console.log(label, a.key, b.key, hit.size, hit.gap, hit.vertices[0].toArray());
        area += hit.size;
      }
    }
    if (count) {
      console.log(label, 'pairs', count, 'area', area);
      process.exitCode = 1;
    }
  }
}
