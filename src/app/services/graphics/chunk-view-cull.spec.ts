import * as THREE from 'three';
import { ChunkViewCull } from './chunk-view-cull';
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
