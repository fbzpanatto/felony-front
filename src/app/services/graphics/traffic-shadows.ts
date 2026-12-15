import * as THREE from 'three';
import type { Vehicle } from '../../models/vehicle';

const hull = new THREE.BoxGeometry(0.9, 0.8, 0.91).translate(0, 0.52, 0);
hull.computeBoundingSphere();
const material = new THREE.MeshBasicMaterial();

export class TrafficShadows {
  private readonly pool: THREE.Mesh[] = [];
  private readonly bounds = new THREE.Sphere();
  private readonly scale = new THREE.Vector3();
  private readonly transform = new THREE.Matrix4();
  private traffic?: readonly Vehicle[];
  private police?: readonly Vehicle[];
  count = 0;

  setSources(traffic?: readonly Vehicle[], police?: readonly Vehicle[]): void {
    this.traffic = traffic;
    this.police = police;
  }

  update(scene: THREE.Scene, player: THREE.Group | null, frustum: THREE.Frustum): boolean {
    const previous = this.count;
    this.count = 0;
    const trafficMoved = this.updateList(this.traffic, scene, player, frustum);
    const policeMoved = this.updateList(this.police, scene, player, frustum);
    return trafficMoved || policeMoved || previous !== this.count;
  }

  private updateList(cars: readonly Vehicle[] | undefined, scene: THREE.Scene, player: THREE.Group | null, frustum: THREE.Frustum): boolean {
    if (!cars) return false;
    let changed = false;
    for (const { mesh, spec } of cars) {
      if (!mesh.visible || mesh.parent !== scene || mesh === player) continue;
      this.transform.copy(mesh.matrixWorld).scale(this.scale.set(spec.wid, spec.hgt, spec.len));
      this.bounds.copy(hull.boundingSphere!).applyMatrix4(this.transform);
      if (!frustum.intersectsSphere(this.bounds)) continue;
      if (this.count === this.pool.length) {
        const proxy = new THREE.Mesh(hull, material);
        proxy.castShadow = true;
        this.pool.push(proxy);
      }
      const proxy = this.pool[this.count++];
      if (proxy.matrixWorld.equals(this.transform)) continue;
      proxy.matrixWorld.copy(this.transform);
      changed = true;
    }
    return changed;
  }

  appendTo(pass: THREE.Scene): void {
    for (let i = 0; i < this.count; i++) pass.children.push(this.pool[i]);
  }
}
