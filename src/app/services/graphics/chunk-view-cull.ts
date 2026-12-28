import * as THREE from 'three';
import { STATIC_SHADOW } from './shadow-cache';

type ViewUpdate = (camera: THREE.Camera, frustum: THREE.Frustum, offset: THREE.Vector3, focus: THREE.Vector3 | undefined, frame: number, scene: THREE.Scene, view: ChunkViewCull) => void;
type ViewEnd = (camera: THREE.Camera, frustum: Sight, anime: boolean) => void;
const completed = new WeakMap<THREE.Scene, Set<ViewEnd>>();
const tiny = new WeakMap<THREE.Scene, Set<THREE.Object3D>>();

export function afterChunkViews(scene: THREE.Scene, callback: ViewEnd) {
  const callbacks = completed.get(scene) ?? new Set<ViewEnd>();
  callbacks.add(callback);
  completed.set(scene, callbacks);
}

/** For parts too small to tell apart in a mirror. */
export function skipInMirrors(scene: THREE.Scene, part: THREE.Object3D): void {
  const parts = tiny.get(scene) ?? new Set<THREE.Object3D>();
  parts.add(part);
  tiny.set(scene, parts);
}

const updates = new WeakMap<THREE.Object3D, ViewUpdate[]>();
const offset = new THREE.Vector3();
const localFocus = new THREE.Vector3();

export function onChunkView(root: THREE.Object3D, update: ViewUpdate) {
  const callbacks = updates.get(root) ?? [];
  callbacks.push(update);
  updates.set(root, callbacks);
}

function updateTileWorld(this: THREE.Group, force?: boolean): void {
  if (force || this.matrixWorldNeedsUpdate) THREE.Group.prototype.updateMatrixWorld.call(this, true);
}

// Only complete tiles with fixed object transforms. Instance buffers can still change.
export function mountStaticTile(scene: THREE.Scene, tile: THREE.Group): void {
  tile.userData[STATIC_SHADOW] = true;
  scene.add(tile);
  tile.updateWorldMatrix(true, true, true);
  tile.updateMatrixWorld = updateTileWorld;
}

const moved = new WeakSet<THREE.Object3D>();

export function refreshTileViews(root: THREE.Group) {
  // The drift stage swaps tiles in place. Keep only callbacks from the mounted tiles.
  updates.set(root, root.children.flatMap(child => updates.get(child) ?? []));
  moved.add(root);
}

export const VIEW_MARGIN = 8;

const _vp = new THREE.Matrix4();

/** The main view plus what the mirrors see, so one round of updates fills the instance lists for both. */
export class Sight extends THREE.Frustum {
  behind: readonly THREE.Frustum[] = [];

  override intersectsBox(box: THREE.Box3): boolean {
    return super.intersectsBox(box) || this.mirrored(box);
  }

  mirrored(box: THREE.Box3): boolean {
    for (const view of this.behind) if (view.intersectsBox(box)) return true;
    return false;
  }

  override intersectsSphere(sphere: THREE.Sphere): boolean {
    if (super.intersectsSphere(sphere)) return true;
    for (const view of this.behind) if (view.intersectsSphere(sphere)) return true;
    return false;
  }
}

const ALONE: readonly THREE.Frustum[] = [];
const _frustum = new Sight();

/**
 * Hides static roots (city chunks) whose bounds miss the camera, for the main pass only:
 * three still walks and frustum-tests every object under a visible root each frame.
 * The shadow pass sees them again through `reveal`/`conceal`, so shadows are unchanged.
 */
export class ChunkViewCull {
  private frame = 0;
  private bounds = new WeakMap<THREE.Object3D, THREE.Box3>();
  private readonly anchors = new WeakMap<THREE.Box3, { box: THREE.Box3; position: THREE.Vector3 }>();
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

  hide(scene: THREE.Scene, camera: THREE.Camera, focus?: THREE.Vector3, pixelArt = false, anime = false, behind = ALONE): void {
    this.pixelArt = pixelArt;
    this.anime = anime;
    this.frame++;
    camera.updateMatrixWorld();
    _vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_vp, camera.coordinateSystem);
    _frustum.behind = behind;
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

  /** Leaves only what one more camera sees of this frame. `show` brings everything back. */
  narrow(view: THREE.Frustum): void {
    for (const root of this.roots) {
      if (!root.visible) continue;
      const box = this.boundsOf(root);
      if (!box.isEmpty() && !view.intersectsBox(box)) this.hidePart(root);
    }
    if (this.scene) tiny.get(this.scene)?.forEach(part => this.hidePart(part));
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

  rebase(scene: THREE.Scene): void {
    for (const root of this.staticRoots(scene)) {
      const box = this.bounds.get(root);
      if (!box) continue;
      if (root.updateMatrixWorld !== updateTileWorld) {
        this.bounds.delete(root);
        continue;
      }
      // Before updateMatrixWorld, matrixWorld still holds the original box's offset.
      let anchor = this.anchors.get(box);
      if (!anchor) {
        anchor = { box: box.clone(), position: new THREE.Vector3().setFromMatrixPosition(scene.matrixWorld) };
        this.anchors.set(box, anchor);
      }
      box.copy(anchor.box).translate(offset.subVectors(scene.position, anchor.position));
    }
  }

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
