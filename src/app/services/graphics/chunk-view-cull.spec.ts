import * as THREE from 'three';
import { ChunkViewCull, mountStaticTile, skipInMirrors } from './chunk-view-cull';
import { STATIC_SHADOW } from './shadow-cache';

function chunkAt(x: number): THREE.Group {
  const group = new THREE.Group();
  group.userData[STATIC_SHADOW] = true;
  group.position.set(x, 0, 0);
  group.add(new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10)));
  return group;
}

describe('ChunkViewCull', () => {
  const camera = new THREE.OrthographicCamera(-50, 50, 50, -50, -100, 2000);
  camera.position.set(0, 100, 0);
  camera.lookAt(0, 0, 0);

  function setup(): { scene: THREE.Scene; near: THREE.Group; far: THREE.Group; dynamic: THREE.Group } {
    const scene = new THREE.Scene();
    const near = chunkAt(0);
    const far = chunkAt(500);
    const dynamic = new THREE.Group();
    dynamic.position.set(800, 0, 0);
    scene.add(near, far, dynamic);
    scene.updateMatrixWorld(true);
    return { scene, near, far, dynamic };
  }

  it('keeps what a mirror sees, then leaves only that for its picture', () => {
    const { scene, near, far, dynamic } = setup(), cull = new ChunkViewCull(), back = camera.clone();
    back.position.x = 500;
    back.updateMatrixWorld();
    const mirror = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(back.projectionMatrix, back.matrixWorldInverse));
    const shown = () => [near, far, dynamic].map(part => part.visible);
    skipInMirrors(scene, dynamic);
    cull.hide(scene, camera, undefined, false, false, [mirror]);
    expect(shown()).toEqual([true, true, true]);
    cull.narrow(mirror);
    expect(shown()).toEqual([false, true, false]);
    cull.show();
    expect(shown()).toEqual([true, true, true]);
    cull.hide(scene, camera);
    expect(shown()).toEqual([true, false, true]);
    cull.show();
  });

  it('updates fixed tiles on mount and forced rebases, including hidden shadow casters and raycasts', () => {
    const scene = new THREE.Scene();
    scene.matrixAutoUpdate = false;
    scene.position.x = -4800;
    scene.updateMatrix();
    const tile = new THREE.Group();
    tile.position.x = 5300;
    const child = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2));
    child.castShadow = true;
    child.position.x = 2;
    tile.add(child);
    const cull = new ChunkViewCull();
    cull.staticRoots(scene);
    mountStaticTile(scene, tile);
    expect(cull.staticRoots(scene).has(tile)).toBeTrue();
    expect(child.matrixWorld.elements[12]).toBe(502);
    const visit = spyOn(child, 'updateMatrixWorld').and.callThrough();
    cull.hide(scene, camera);
    expect(tile.visible).toBeFalse();
    scene.updateMatrixWorld();
    expect(visit).not.toHaveBeenCalled();
    scene.position.x = -5300;
    scene.updateMatrix();
    scene.updateMatrixWorld(true);
    expect(visit).toHaveBeenCalledTimes(1);
    cull.reveal();
    expect(tile.visible).toBeTrue();
    const ray = new THREE.Raycaster(new THREE.Vector3(2, 10, 0), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObject(tile)[0].distance).toBe(9);
    cull.show();
    cull.forget();
    cull.hide(scene, camera);
    expect(tile.visible).toBeTrue();
    scene.updateMatrixWorld();
    expect(visit).toHaveBeenCalledTimes(1);
    cull.show();
  });

  it('translates mounted bounds without accumulating drift or caching ordinary roots across rebases', () => {
    const { scene, near } = setup();
    scene.matrixAutoUpdate = false;
    const fixed = chunkAt(15.1);
    mountStaticTile(scene, fixed);
    const view = new ChunkViewCull();
    view.staticRoots(scene);
    const box = view.boundsOf(fixed);
    const initial = box.clone();
    const live = view.boundsOf(near);
    for (const x of [4800, -48000, 9600, 0]) {
      scene.position.set(x, 0, -x);
      scene.updateMatrix();
      view.rebase(scene);
      scene.updateMatrixWorld(true);
      expect(view.boundsOf(fixed)).toBe(box);
      expect(box.equals(initial.clone().translate(scene.position))).toBeTrue();
      expect(view.boundsOf(near)).not.toBe(live);
    }
    expect(box.equals(initial)).toBeTrue();
    scene.remove(fixed);
    mountStaticTile(scene, fixed);
    expect(view.boundsOf(fixed)).not.toBe(box);
  });

  it('keeps moving children of ordinary shadow roots live next to fixed tiles', () => {
    const { scene, near } = setup();
    scene.matrixAutoUpdate = false;
    mountStaticTile(scene, chunkAt(12));
    near.children[0].position.z = 15;
    scene.updateMatrixWorld();
    expect(near.children[0].matrixWorld.elements[14]).toBe(15);
  });

  it('hides only static roots outside the view and restores them', () => {
    const { scene, near, far, dynamic } = setup();
    const cull = new ChunkViewCull();
    cull.hide(scene, camera);
    expect(near.visible).toBeTrue();
    expect(far.visible).toBeFalse();
    expect(dynamic.visible).toBeTrue();
    cull.show();
    expect(far.visible).toBeTrue();
  });

  it('lets the shadow pass see hidden roots', () => {
    const { scene, far } = setup();
    const cull = new ChunkViewCull();
    cull.hide(scene, camera);
    cull.reveal();
    expect(far.visible).toBeTrue();
    cull.conceal();
    expect(far.visible).toBeFalse();
    cull.show();
    expect(far.visible).toBeTrue();
  });

  it('recomputes bounds after the origin moves', () => {
    const { scene, far } = setup();
    const cull = new ChunkViewCull();
    cull.hide(scene, camera);
    cull.show();
    scene.position.set(-500, 0, 0);
    scene.updateMatrix();
    scene.updateMatrixWorld(true);
    cull.forget();
    cull.hide(scene, camera);
    expect(far.visible).toBeTrue();
    cull.show();
  });

  it('keeps roots hidden by the game hidden', () => {
    const { scene, far } = setup();
    far.visible = false;
    const cull = new ChunkViewCull();
    cull.hide(scene, camera);
    cull.show();
    expect(far.visible).toBeFalse();
  });
});
