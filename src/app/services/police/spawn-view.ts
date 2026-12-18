import { MountainCamera } from '../graphics/mountain-camera';
import { renderOrigin } from '../graphics/render-origin';
import * as THREE from 'three';

export type SpawnHidden = (x: number, z: number, radius: number, y?: number) => boolean;

/** Conservative visibility: the entire padded volume must be offscreen or behind one solid. */
export class SpawnView {
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly bounds = new THREE.Box3();
  private readonly corner = new THREE.Vector3();
  private readonly origin = new THREE.Vector3();
  private readonly hit = new THREE.Vector3();
  private readonly ray = new THREE.Ray();

  constructor(
    private readonly camera: () => THREE.Camera | null,
    private readonly chunks: () => Iterable<{ spawnOccluders?: readonly THREE.Box3[] }>,
  ) {}

  readonly hidden: SpawnHidden = (x, z, radius, y = 0) => {
    const camera = this.camera();
    // Wait for a rendered camera after initialization, switching, orbiting or resizing.
    if (!camera) return false;
    camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    // Covers the whole vehicle (including the SWAT roof), plus camera/fixed-step motion.
    const r = radius + 6;
    x -= renderOrigin.x;
    z -= renderOrigin.z;
    this.bounds.min.set(x - r, y - 1, z - r);
    this.bounds.max.set(x + r, y + 6, z + r);
    if (!this.frustum.intersectsBox(this.bounds)) return true;

    if (camera instanceof MountainCamera) return false;
    for (const chunk of this.chunks()) {
      for (const box of chunk.spawnOccluders ?? []) {
        if (this.coveredBy(camera, box)) return true;
      }
    }
    return false;
  };

  private coveredBy(camera: THREE.Camera, box: THREE.Box3): boolean {
    for (let i = 0; i < 8; i++) {
      this.corner.set(
        i & 1 ? this.bounds.max.x : this.bounds.min.x,
        i & 2 ? this.bounds.max.y : this.bounds.min.y,
        i & 4 ? this.bounds.max.z : this.bounds.min.z,
      );
      if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
        // Parallel sightlines: an orthographic camera has no single eye position.
        this.origin.copy(this.corner).project(camera);
        this.origin.z = -1;
        this.origin.unproject(camera);
      } else {
        this.origin.setFromMatrixPosition(camera.matrixWorld);
      }
      if (box.containsPoint(this.origin)) return false;
      this.ray.origin.copy(this.origin);
      this.ray.direction.subVectors(this.corner, this.origin).normalize();
      if (!this.ray.intersectBox(box, this.hit)
        || this.hit.distanceToSquared(this.origin) >= this.corner.distanceToSquared(this.origin) - 1) return false;
    }
    return true;
  }
}
