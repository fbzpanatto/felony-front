import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { Vehicle } from '../../models/vehicle';

type Section = [halfWidth: number, height: number, z: number];

function silhouette(...sections: Section[]): THREE.BufferGeometry {
  const hull = new ConvexGeometry(sections.flatMap(([x, y, z]) => [
    new THREE.Vector3(-x, y, z), new THREE.Vector3(x, y, z),
  ]));
  hull.computeBoundingSphere();
  return hull;
}

const car = silhouette(
  [.41, .12, -.46], [.41, .12, .46], [.47, .48, -.36], [.47, .43, .35],
  [.39, .59, -.48], [.39, .48, .48], [.33, .97, -.19], [.32, .95, .1],
);
const van = silhouette(
  [.44, .09, -.47], [.44, .09, .47], [.43, .96, -.46], [.4, .96, .26], [.44, .48, .47],
);
const heavy = silhouette(
  [.46, .1, -.48], [.46, .1, .48], [.45, .97, -.48], [.45, .97, .43], [.44, .68, .48],
);
const bike = silhouette(
  [.12, .05, -.43], [.12, .05, .43], [.36, .5, -.36], [.42, .7, .26], [.22, .97, 0],
);
const material = new THREE.MeshBasicMaterial();

type ShadowCaster = Pick<Vehicle, 'mesh' | 'spec'>;
/** Rivals of an online race: they cast a shadow without being traffic. */
export const rivalCasters = new Set<ShadowCaster>();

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
    const rivalsMoved = this.updateList(rivalCasters, scene, player, frustum);
    return trafficMoved || policeMoved || rivalsMoved || previous !== this.count;
  }

  private updateList(cars: Iterable<ShadowCaster> | undefined, scene: THREE.Scene, player: THREE.Group | null, frustum: THREE.Frustum): boolean {
    if (!cars) return false;
    let changed = false;
    for (const { mesh, spec } of cars) {
      if (!mesh.visible || mesh.parent !== scene || mesh === player) continue;
      const hull = spec.cls === 'heavy' ? heavy : spec.cls === 'van' ? van : spec.cls === 'bike' ? bike : car;
      this.transform.copy(mesh.matrixWorld).scale(this.scale.set(spec.wid, spec.hgt, spec.len));
      this.bounds.copy(hull.boundingSphere!).applyMatrix4(this.transform);
      if (!frustum.intersectsSphere(this.bounds)) continue;
      if (this.count === this.pool.length) {
        const proxy = new THREE.Mesh(hull, material);
        proxy.castShadow = true;
        this.pool.push(proxy);
      }
      const proxy = this.pool[this.count++];
      if (proxy.geometry === hull && proxy.matrixWorld.equals(this.transform)) continue;
      proxy.geometry = hull;
      proxy.matrixWorld.copy(this.transform);
      changed = true;
    }
    return changed;
  }

  appendTo(pass: THREE.Scene): void {
    for (let i = 0; i < this.count; i++) pass.children.push(this.pool[i]);
  }
}
