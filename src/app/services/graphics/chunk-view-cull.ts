import * as THREE from 'three';
import { STATIC_SHADOW } from './shadow-cache';

type ViewUpdate = (camera: THREE.Camera, frustum: THREE.Frustum, offset: THREE.Vector3, focus: THREE.Vector3 | undefined, frame: number, scene: THREE.Scene, view: ChunkViewCull) => void;
type ViewEnd = (camera: THREE.Camera, frustum: THREE.Frustum, anime: boolean) => void;
const completed = new WeakMap<THREE.Scene, Set<ViewEnd>>();

export function afterChunkViews(scene: THREE.Scene, callback: ViewEnd) {
  const callbacks = completed.get(scene) ?? new Set<ViewEnd>();
  callbacks.add(callback);
  completed.set(scene, callbacks);
}

const updates = new WeakMap<THREE.Object3D, ViewUpdate[]>();
const offset = new THREE.Vector3();
const localFocus = new THREE.Vector3();

export function onChunkView(root: THREE.Object3D, update: ViewUpdate) {
  const callbacks = updates.get(root) ?? [];
  callbacks.push(update);
  updates.set(root, callbacks);
}

const moved = new WeakSet<THREE.Object3D>();

export function refreshTileViews(root: THREE.Group) {
  // The drift stage swaps tiles in place. Keep only callbacks from the mounted tiles.
  updates.set(root, root.children.flatMap(child => updates.get(child) ?? []));
  moved.add(root);
}

export const VIEW_MARGIN = 8;

const _vp = new THREE.Matrix4();
const _frustum = new THREE.Frustum();

/**
 * Hides static roots (city chunks) whose bounds miss the camera, for the main pass only:
 * three still walks and frustum-tests every object under a visible root each frame.
 * The shadow pass sees them again through `reveal`/`conceal`, so shadows are unchanged.
 */
export class ChunkViewCull {
  private frame = 0;
  private bounds = new WeakMap<THREE.Object3D, THREE.Box3>();
  private readonly hidden: THREE.Object3D[] = [];

  private readonly roots = new Set<THREE.Object3D>();
  private scene?: THREE.Scene;
  private readonly added = ({ child }: { child: THREE.Object3D }): void => {
    if (child.userData[STATIC_SHADOW]) this.roots.add(child);
  };
  private readonly removed = ({ child }: { child: THREE.Object3D }): void => {
    this.roots.delete(child);
    this.bounds.delete(child);
  };

  staticRoots(scene: THREE.Scene): ReadonlySet<THREE.Object3D> {
    if (this.scene === scene) return this.roots;
    this.scene?.removeEventListener('childadded', this.added);
    this.scene?.removeEventListener('childremoved', this.removed);
    this.scene = scene;
    this.roots.clear();
    this.forget();
    for (const child of scene.children) this.added({ child });
    scene.addEventListener('childadded', this.added);
    scene.addEventListener('childremoved', this.removed);
    return this.roots;
  }

  pixelArt = false;
  anime = false;

  hide(scene: THREE.Scene, camera: THREE.Camera, focus?: THREE.Vector3, pixelArt = false, anime = false): void {
    this.pixelArt = pixelArt;
    this.anime = anime;
    this.frame++;
    camera.updateMatrixWorld();
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp, camera.coordinateSystem);
    for (const root of this.staticRoots(scene)) {
      if (!root.visible) continue;
      const box = this.boundsOf(root);
      if (box.isEmpty() || _frustum.intersectsBox(box)) {
        const callbacks = updates.get(root);
        if (callbacks) {
          offset.addVectors(scene.position, root.position);
          if (focus) localFocus.subVectors(focus, root.position);
          for (const update of callbacks) update(camera, _frustum, offset, focus ? localFocus : undefined, this.frame, scene, this);
        }
        continue;
      }
      this.hidePart(root);
    }
    completed.get(scene)?.forEach(finish => finish(camera, _frustum, anime));
  }

  hidePart(part: THREE.Object3D): void {
    if (!part.visible) return;
    part.visible = false;
    this.hidden.push(part);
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

  boundsOf(root: THREE.Object3D): THREE.Box3 {
    let box = this.bounds.get(root);
    if (!moved.delete(root) && box) return box;
    box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty()) box.expandByScalar(VIEW_MARGIN);
    this.bounds.set(root, box);
    return box;
  }
}
