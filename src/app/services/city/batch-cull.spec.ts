import * as THREE from 'three';
import { BatchCuller } from './batch-cull';
import { LAYER } from './geometry';

const VIEW_HALF = 50;
const SHADOW_HALF = 150;
const HOME = { x: 0, z: 0 };

function makeBatch(xs: readonly number[], castShadow: boolean, height = 2): THREE.BatchedMesh {
  const geo = new THREE.BoxGeometry(1, height, 1);
  const mesh = new THREE.BatchedMesh(xs.length, geo.attributes['position'].count, geo.index!.count, new THREE.MeshBasicMaterial());
  const id = mesh.addGeometry(geo);
  for (const x of xs) {
    const inst = mesh.addInstance(id);
    mesh.setMatrixAt(inst, new THREE.Matrix4().makeTranslation(x, height / 2, 0));
  }
  mesh.castShadow = castShadow;
  mesh.perObjectFrustumCulled = false;
  mesh.sortObjects = false;
  mesh.updateMatrixWorld(true);
  return mesh;
}

function inScene(mesh: THREE.BatchedMesh): THREE.Group {
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  group.add(mesh);
  scene.add(group);
  return group;
}

function ortho(half: number): THREE.OrthographicCamera {
  const cam = new THREE.OrthographicCamera(-half, half, half, -half, -500, 500);
  cam.position.set(0, 100, 0);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  cam.updateProjectionMatrix();
  return cam;
}

function perspective(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(60, 1, 0.5, 2000);
  cam.position.set(0, 10, 30);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();
  return cam;
}

function fakeRenderer(shadows: boolean): { renderer: THREE.WebGLRenderer; uploads: () => number } {
  let uploads = 0;
  const renderer = { shadowMap: { enabled: shadows }, initTexture: () => { uploads++; } } as unknown as THREE.WebGLRenderer;
  return { renderer, uploads: () => uploads };
}

function settle(culler: BatchCuller, renderer: THREE.WebGLRenderer, camera: THREE.Camera, shadowCamera: THREE.Camera): void {
  for (let i = 0; i < 9; i++) culler.tick(renderer, camera, shadowCamera, HOME);
}

function drawCount(mesh: THREE.BatchedMesh, pass: 'main' | 'shadow'): number {
  const m = mesh as unknown as { onBeforeRender: () => void; onBeforeShadow: () => void; onAfterShadow: () => void; _multiDrawCount: number };
  if (pass === 'main') {
    m.onBeforeRender();
    return m._multiDrawCount;
  }
  m.onBeforeShadow();
  const n = m._multiDrawCount;
  m.onAfterShadow();
  return n;
}

function drawnInstances(mesh: THREE.BatchedMesh, count: number): number[] {
  const data = (mesh as unknown as { _indirectTexture: THREE.DataTexture })._indirectTexture.image.data as unknown as Uint32Array;
  return Array.from(data.slice(0, count)).sort((a, b) => a - b);
}

describe('BatchCuller', () => {
  it('restores the stationary margin in every slot after a forced camera move', () => {
    const culler = new BatchCuller();
    const { renderer } = fakeRenderer(false);
    const camera = ortho(VIEW_HALF);
    const shadow = ortho(SHADOW_HALF);
    const batches = Array.from({ length: 8 }, () => makeBatch([0, VIEW_HALF + 10], false));
    for (const mesh of batches) {
      inScene(mesh);
      culler.attach(mesh);
    }
    culler.tick(renderer, camera, shadow, HOME);
    expect(batches.map(mesh => drawCount(mesh, 'main'))).toEqual(Array(8).fill(1));
    camera.position.x = 1;
    culler.tick(renderer, camera, shadow, HOME);
    expect(batches.map(mesh => drawCount(mesh, 'main'))).toEqual(Array(8).fill(2));
    for (let i = 0; i < 8; i++) culler.tick(renderer, camera, shadow, HOME);
    expect(batches.map(mesh => drawCount(mesh, 'main'))).toEqual(Array(8).fill(1));
  });

  it('skips the old drift halo on a jump but keeps the shadow snap allowance', () => {
    const culler = new BatchCuller();
    const { renderer, uploads } = fakeRenderer(true);
    const camera = ortho(VIEW_HALF), shadow = ortho(SHADOW_HALF);
    const far = makeBatch([1080], false);
    const casters = makeBatch([1000, 1157, 1160], true);
    for (const mesh of [far, casters]) {
      inScene(mesh);
      culler.attach(mesh);
    }
    culler.tick(renderer, camera, shadow, HOME);
    camera.position.x = shadow.position.x = 1000;
    shadow.updateMatrixWorld();
    culler.tick(renderer, camera, shadow, HOME, true);
    expect(uploads()).toBe(1);
    expect(drawCount(far, 'main')).toBe(0);
    expect(drawnInstances(casters, drawCount(casters, 'main'))).toEqual([0]);
    expect(drawnInstances(casters, drawCount(casters, 'shadow'))).toEqual([0, 1]);
  });

  it('refreshes every slot after a rebase with identical local camera coordinates', () => {
    const culler = new BatchCuller();
    const { renderer, uploads } = fakeRenderer(false);
    const camera = ortho(VIEW_HALF), shadow = ortho(SHADOW_HALF);
    const origin = { x: 0, z: 0 };
    const mesh = makeBatch([4800, 4870], false);
    inScene(mesh);
    culler.attach(mesh);
    culler.tick(renderer, camera, shadow, origin);
    origin.x = 4800;
    culler.tick(renderer, camera, shadow, origin);
    expect(drawnInstances(mesh, drawCount(mesh, 'main'))).toEqual([0]);
    expect(uploads()).toBe(1);
  });

  it('restores travel coverage at speed after a cut, even after waiting at the destination', () => {
    const culler = new BatchCuller();
    const { renderer, uploads } = fakeRenderer(false);
    const camera = ortho(VIEW_HALF), shadow = ortho(SHADOW_HALF);
    const mesh = makeBatch([1056, 1157, 1160], false);
    inScene(mesh);
    culler.attach(mesh);
    culler.tick(renderer, camera, shadow, HOME);
    camera.position.x = 1000;
    settle(culler, renderer, camera, shadow);
    expect(uploads()).toBe(0);
    camera.position.x += 8;
    culler.tick(renderer, camera, shadow, HOME);
    expect(drawnInstances(mesh, drawCount(mesh, 'main'))).toEqual([0, 1]);
    expect(uploads()).toBe(1);
  });

  it('keeps the driving margin when diagonal motion rounds just above the drift limit', () => {
    const culler = new BatchCuller();
    const { renderer } = fakeRenderer(false);
    const camera = ortho(VIEW_HALF), shadow = ortho(SHADOW_HALF);
    const mesh = makeBatch([100], false);
    inScene(mesh);
    culler.attach(mesh);
    culler.tick(renderer, camera, shadow, HOME);
    camera.position.x = camera.position.z = 8 * Math.SQRT1_2 + 1e-12;
    culler.tick(renderer, camera, shadow, HOME);
    expect(drawCount(mesh, 'main')).toBe(1);
  });

  it('keeps world-placed batches visible after the render origin moves away from home', () => {
    const far = { x: 12000, z: 0 };
    const mesh = makeBatch([far.x], false);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    const { renderer } = fakeRenderer(false);
    for (let i = 0; i < 9; i++) culler.tick(renderer, ortho(VIEW_HALF), ortho(SHADOW_HALF), far);
    expect(drawCount(mesh, 'main')).toBe(1);
    expect(culler.inView(far.x, 1, 0, 0)).toBeTrue();
    for (let i = 0; i < 9; i++) culler.tick(renderer, ortho(VIEW_HALF), ortho(SHADOW_HALF), HOME);
    expect(drawCount(mesh, 'main')).toBe(0);
  });

  it('iso: main draws what is in view, shadow adds the off-view casters', () => {
    const mesh = makeBatch([0, 20, 120, 400], true);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    settle(culler, fakeRenderer(true).renderer, ortho(VIEW_HALF), ortho(SHADOW_HALF));

    const main = drawCount(mesh, 'main');
    expect(drawnInstances(mesh, main)).toEqual([0, 1]);
    expect(drawnInstances(mesh, drawCount(mesh, 'shadow'))).toEqual([0, 1, 2]);
  });

  it('third person: main keeps everything and shadow draws the casters prefix', () => {
    const mesh = makeBatch([0, 20, 120, 400], true);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    settle(culler, fakeRenderer(true).renderer, perspective(), ortho(SHADOW_HALF));

    expect(drawCount(mesh, 'main')).toBe(4);
    expect(drawnInstances(mesh, drawCount(mesh, 'shadow'))).toEqual([0, 1, 2]);
    expect(drawnInstances(mesh, 4)).toEqual([0, 1, 2, 3]);
  });

  it('keeps tree crowns and excludes detail and thin trim from shadows without changing the main draw list', () => {
    const mesh = makeBatch([0, 1, 2, 3, 4, 5], true);
    mesh.setMatrixAt(4, new THREE.Matrix4().makeScale(4, 1, 0.1));
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh, new Uint8Array([
      LAYER.construcao, LAYER.arvore, LAYER.tronco, LAYER.detalhe, LAYER.construcao, LAYER.construcao,
    ]));
    settle(culler, fakeRenderer(true).renderer, ortho(100), ortho(SHADOW_HALF));
    const batch = mesh as unknown as { onBeforeShadow(): void; onAfterShadow(): void; _multiDrawCounts: Int32Array };
    batch.onBeforeShadow();
    expect(Array.from(batch._multiDrawCounts)).toEqual([36, 36, 36, 0, 0, 36]);
    batch.onAfterShadow();
    expect(Array.from(batch._multiDrawCounts)).toEqual([36, 36, 36, 36, 36, 36]);
    expect(drawCount(mesh, 'main')).toBe(6);
  });

  it('keeps ground-hugging instances out of the shadow list', () => {
    const mesh = makeBatch([120], true, 0.3);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    settle(culler, fakeRenderer(true).renderer, ortho(VIEW_HALF), ortho(SHADOW_HALF));

    expect(drawCount(mesh, 'shadow')).toBe(0);
  });

  it('a batch that casts no shadow never joins the shadow list', () => {
    const mesh = makeBatch([0, 120], false);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    settle(culler, fakeRenderer(true).renderer, ortho(VIEW_HALF), ortho(SHADOW_HALF));

    expect(drawCount(mesh, 'main')).toBe(1);
    expect(drawCount(mesh, 'shadow')).toBe(0);
  });

  it('honours per-instance visibility on the next tick', () => {
    const mesh = makeBatch([0, 20], true);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    const { renderer } = fakeRenderer(true);
    const cam = ortho(VIEW_HALF), sh = ortho(SHADOW_HALF);
    culler.tick(renderer, cam, sh, HOME);
    mesh.setVisibleAt(1, false);
    culler.tick(renderer, cam, sh, HOME);

    expect(drawnInstances(mesh, drawCount(mesh, 'main'))).toEqual([0]);
  });

  it('refreshes an off-view caster on the same tick the shadow camera moves', () => {
    const mesh = makeBatch([0, 160], true);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    const { renderer } = fakeRenderer(true);
    const cam = ortho(VIEW_HALF), sh = ortho(SHADOW_HALF);
    settle(culler, renderer, cam, sh);
    expect(drawnInstances(mesh, drawCount(mesh, 'shadow'))).toEqual([0]);

    sh.position.x = 12;
    sh.updateMatrixWorld();
    culler.tick(renderer, cam, sh, HOME, true);
    expect(drawnInstances(mesh, drawCount(mesh, 'shadow'))).toEqual([0, 1]);
  });

  it('uploads only when the list changes', () => {
    const mesh = makeBatch([0, 20], true);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    const { renderer, uploads } = fakeRenderer(true);
    const cam = ortho(VIEW_HALF), sh = ortho(SHADOW_HALF);
    for (let i = 0; i < 24; i++) culler.tick(renderer, cam, sh, HOME);

    expect(uploads()).toBe(1);
  });

  it('skips the upload for an off-screen batch until it has something to draw', () => {
    const mesh = makeBatch([400], true);
    inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    const { renderer, uploads } = fakeRenderer(true);
    const sh = ortho(SHADOW_HALF);
    settle(culler, renderer, ortho(VIEW_HALF), sh);
    expect(uploads()).toBe(0);

    const near = ortho(VIEW_HALF);
    near.position.set(400, 100, 0);
    near.lookAt(400, 0, 0);
    near.updateMatrixWorld();
    settle(culler, renderer, near, sh);
    expect(uploads()).toBe(1);
    expect(drawnInstances(mesh, drawCount(mesh, 'main'))).toEqual([0]);
  });

  it('rebuilds at once when a pooled chunk comes back, and survives disposal', () => {
    const mesh = makeBatch([0], true);
    const group = inScene(mesh);
    const culler = new BatchCuller();
    culler.attach(mesh);
    const { renderer } = fakeRenderer(true);
    const cam = ortho(VIEW_HALF), sh = ortho(SHADOW_HALF);
    group.visible = false;
    culler.tick(renderer, cam, sh, HOME);
    expect(drawCount(mesh, 'main')).toBe(0);
    group.visible = true;
    culler.tick(renderer, cam, sh, HOME);
    expect(drawCount(mesh, 'main')).toBe(1);

    mesh.dispose();
    expect(() => culler.tick(renderer, cam, sh, HOME)).not.toThrow();
  });

  it('inView answers true before the first frame, then follows the camera', () => {
    const culler = new BatchCuller();
    expect(culler.inView(1e4, 0, 0, 0)).toBeTrue();
    culler.tick(fakeRenderer(false).renderer, ortho(VIEW_HALF), ortho(SHADOW_HALF), HOME);
    expect(culler.inView(10, 0, 0, 0)).toBeTrue();
    expect(culler.inView(60, 0, 0, 0)).toBeFalse();
    expect(culler.inView(60, 0, 0, 20)).toBeTrue();
  });

  it('remembers what the last camera showed until the next cut', () => {
    const { renderer } = fakeRenderer(false);
    const culler = new BatchCuller(), wide = ortho(200), narrow = ortho(VIEW_HALF);
    culler.tick(renderer, narrow, wide, HOME);
    culler.tick(renderer, wide, wide, HOME);
    culler.tick(renderer, wide, wide, HOME);
    expect(culler.inView(100, 0, 0, 0)).toBeTrue();
    expect(culler.inView(100, 0, 0, 0, true)).toBeFalse();
    expect(culler.inView(10, 0, 0, 0, true)).toBeTrue();
  });

  it('releaseView counts everything as in view until the next tick', () => {
    const culler = new BatchCuller();
    const { renderer } = fakeRenderer(false);
    const cam = ortho(VIEW_HALF), sh = ortho(SHADOW_HALF);
    culler.tick(renderer, cam, sh, HOME);
    expect(culler.inView(200, 0, 0, 0)).toBeFalse();
    culler.releaseView();
    expect(culler.inView(200, 0, 0, 0)).toBeTrue();
    culler.tick(renderer, cam, sh, HOME);
    expect(culler.inView(200, 0, 0, 0)).toBeFalse();
  });
});
