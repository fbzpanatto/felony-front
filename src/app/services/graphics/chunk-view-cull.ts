import * as THREE from 'three';
import { STATIC_SHADOW } from './shadow-cache';

const MARGIN = 8;

const _vp = new THREE.Matrix4();
const _frustum = new THREE.Frustum();

/**
 * Hides static roots (city chunks) whose bounds miss the camera, for the main pass only:
 * three still walks and frustum-tests every object under a visible root each frame.
 * The shadow pass sees them again through `reveal`/`conceal`, so shadows are unchanged.
 */
export class ChunkViewCull {
  private bounds = new WeakMap<THREE.Object3D, THREE.Box3>();
  private readonly hidden: THREE.Object3D[] = [];

  hide(scene: THREE.Scene, camera: THREE.Camera): void {
    camera.updateMatrixWorld();
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp, camera.coordinateSystem);
    for (const root of scene.children) {
      if (!root.visible || root.userData[STATIC_SHADOW] !== true) continue;
      const box = this.boundsOf(root);
      if (box.isEmpty() || _frustum.intersectsBox(box)) continue;
      root.visible = false;
      this.hidden.push(root);
    }
  }

  show(): void {
    this.reveal();
    this.hidden.length = 0;
  }

  reveal(): void {
    for (const root of this.hidden) root.visible = true;
  }

  conceal(): void {
    for (const root of this.hidden) root.visible = false;
  }

  /** World bounds move with the render origin. */
  forget(): void {
    this.bounds = new WeakMap();
  }

  private boundsOf(root: THREE.Object3D): THREE.Box3 {
    let box = this.bounds.get(root);
    if (box) return box;
    box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) box.expandByScalar(MARGIN);
    this.bounds.set(root, box);
    return box;
  }
}
