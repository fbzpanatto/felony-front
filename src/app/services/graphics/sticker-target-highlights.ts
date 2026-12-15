import * as THREE from 'three';
import { CONFIG } from '../../models/constants';
import type { Vehicle } from '../../models/vehicle';
import { truckStickerBrand } from '../../models/collectibles';

const MAX_HIGHLIGHTS = CONFIG.MAX_TRAFFIC + 2;
const GROUND_FRAME = new THREE.Matrix4().makeRotationX(-Math.PI / 2);

export class StickerTargetHighlights {
  private mesh: THREE.InstancedMesh | null = null;
  private readonly matrix = new THREE.Matrix4();
  private readonly position = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();

  update(scene: THREE.Scene, traffic: readonly Vehicle[], eligible: (vehicle: Vehicle) => boolean, collected: ReadonlySet<string>): void {
    let count = 0;
    for (const vehicle of traffic) {
      if (count === MAX_HIGHLIGHTS) break;
      if (eligible(vehicle)) count = this.addTarget(vehicle, collected, count);
    }

    const mesh = this.mesh;
    if (!mesh) return;
    if (mesh.parent !== scene) scene.add(mesh);
    mesh.count = count;
    mesh.visible = count > 0;
    if (count === 0) return;
    mesh.instanceMatrix.needsUpdate = true;
  }

  hide(): void {
    if (this.mesh) this.mesh.visible = false;
  }

  private addTarget(vehicle: Vehicle, collected: ReadonlySet<string>, index: number): number {
    const brand = this.visibleBrand(vehicle);
    if (!brand || collected.has(brand) || this.visibleBrand(vehicle.trailer) === brand) return index;

    const { mesh, spec } = vehicle;
    this.position.set(0, 0.12, 0).applyQuaternion(mesh.quaternion).add(mesh.position);
    this.scale.set(spec.wid + 1.1, 1, spec.len + 1.3);
    this.matrix.compose(this.position, mesh.quaternion, this.scale).multiply(GROUND_FRAME);
    this.mesh ??= makeHighlightMesh(MAX_HIGHLIGHTS, 'Sticker target highlights');
    this.mesh.setMatrixAt(index, this.matrix);
    return index + 1;
  }

  private visibleBrand(vehicle: Vehicle | null): string | undefined {
    if (!vehicle?.alive || !vehicle.mesh?.visible || !vehicle.mesh.parent) return undefined;
    return truckStickerBrand(vehicle.type, vehicle.geoOpt.liveryId ?? -1)?.id;
  }
}

const HIGHLIGHT_MATERIAL = new THREE.MeshBasicMaterial({
  color: 0xffd369, transparent: true, opacity: 0.86, depthWrite: false, toneMapped: false,
});
let highlightGeometry: THREE.ShapeGeometry | undefined;

function makeHighlightGeometry(): THREE.ShapeGeometry {
  const corners: THREE.Shape[] = [];
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      const corner = new THREE.Shape();
      corner.moveTo(x * 0.5, y * 0.5);
      corner.lineTo(x * 0.29, y * 0.5);
      corner.lineTo(x * 0.29, y * 0.48);
      corner.lineTo(x * 0.45, y * 0.48);
      corner.lineTo(x * 0.45, y * 0.34);
      corner.lineTo(x * 0.5, y * 0.34);
      corner.closePath();
      corners.push(corner);
    }
  }
  return new THREE.ShapeGeometry(corners);
}

function makeHighlightMesh(capacity: number, name: string): THREE.InstancedMesh {
  highlightGeometry ??= makeHighlightGeometry();
  const mesh = new THREE.InstancedMesh(highlightGeometry, HIGHLIGHT_MATERIAL, capacity);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  return mesh;
}
