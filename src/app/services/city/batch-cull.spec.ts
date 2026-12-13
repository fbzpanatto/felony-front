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

  it('requests a hidden material once its batch enters the camera view', () => {
    const mesh = makeBatch([120], false);
    (mesh.material as THREE.Material).visible = false;
    const group = inScene(mesh);
    const culler = new BatchCuller();
    const request = jasmine.createSpy('request artwork');
    const { renderer } = fakeRenderer(false);
    culler.attach(mesh, request);
    settle(culler, renderer, ortho(VIEW_HALF), ortho(SHADOW_HALF));
    expect(request).not.toHaveBeenCalled();

    group.visible = false;
    settle(culler, renderer, ortho(SHADOW_HALF), ortho(SHADOW_HALF));
    expect(request).not.toHaveBeenCalled();
    group.visible = true;
    settle(culler, renderer, ortho(SHADOW_HALF), ortho(SHADOW_HALF));
    settle(culler, renderer, ortho(SHADOW_HALF), ortho(SHADOW_HALF));
    expect(request).toHaveBeenCalledTimes(1);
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

  it('limits foliage shadows while preserving its geometry in the main pass', () => {
    const mesh = makeBatch([0, 60, 62, 65], true);
    inScene(mesh);
    const culler = new BatchCuller();
    const layers = new Uint8Array([LAYER.arvore, LAYER.arvore, LAYER.tronco, LAYER.construcao]);
    culler.attach(mesh, undefined, layers);
    const { renderer } = fakeRenderer(true);
    const camera = ortho(100), shadow = ortho(SHADOW_HALF);
    const focus = new THREE.Vector2();
    const counts = (mesh as unknown as { _multiDrawCounts: Int32Array })._multiDrawCounts;

    culler.tick(renderer, camera, shadow, HOME, true, focus);
    expect(drawnInstances(mesh, drawCount(mesh, 'shadow'))).toEqual([0, 3]);
    expect(drawnInstances(mesh, drawCount(mesh, 'main'))).toEqual([0, 1, 2, 3]);
    expect(Array.from(counts.slice(0, 4))).toEqual([36, 36, 36, 36]);

    focus.x = 60;
    culler.tick(renderer, camera, shadow, HOME, true, focus);
    expect(drawnInstances(mesh, drawCount(mesh, 'shadow'))).toEqual([1, 2, 3]);
    expect(drawnInstances(mesh, drawCount(mesh, 'main'))).toEqual([0, 1, 2, 3]);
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
    expect(drawCount(mesh, 'shadow')).toBe(1);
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
