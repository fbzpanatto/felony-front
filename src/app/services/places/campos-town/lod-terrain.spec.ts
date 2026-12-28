import { Frustum, Matrix4, Mesh, OrthographicCamera, PlaneGeometry } from 'three';
import { Sight } from '../../graphics/chunk-view-cull';
import { terrainBlockSteps, terrainBlocks } from './lod-terrain';

describe('Campos terrain visibility', () => {
  it('leaves the original index active if block preparation is cancelled', () => {
    const mesh = new Mesh(new PlaneGeometry(480, 360, 120, 90));
    const index = mesh.geometry.index;
    let clock = 0;
    spyOn(performance, 'now').and.callFake(() => clock += 3);
    const job = terrainBlockSteps(mesh);
    expect(job.next().done).toBeFalse();
    expect(job.next().done).toBeFalse();
    job.return({ restore: () => {}, update: () => 0 });
    expect(mesh.geometry.index).toBe(index);
    mesh.geometry.dispose();
  });

  it('keeps off-camera pavement in the shadow pass without changing wheel support', () => {
    const mesh = new Mesh(new PlaneGeometry(480,360,120,90));
    mesh.castShadow = true;
    const support = mesh.geometry.index!;
    const original = support.array.slice();
    const blocks = terrainBlocks(mesh);
    const camera = new OrthographicCamera(-25,25,25,-25,.1,100);
    function frustum(x: number) {
      camera.position.set(x,0,20);
      camera.updateMatrixWorld();
      return new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    const eye = frustum(-80), light = frustum(80);
    const clipped = blocks.update(eye,eye);
    expect(blocks.update(eye,light)).toBeLessThan(clipped);
    expect(mesh.geometry.drawRange.count).toBeLessThan(support.count);
    expect(support.array).toEqual(original);
    blocks.update(eye);
    expect(mesh.geometry.drawRange.count).toBe(support.count);
  });

  it('retains the sampling index and skips redundant uploads when the view is unchanged', () => {
    const geometry = new PlaneGeometry(480, 360, 120, 90);
    const original = geometry.index!;
    const samples = original.array.slice();
    const blocks = terrainBlocks(new Mesh(geometry));
    const camera = new OrthographicCamera(-30, 30, 30, -30, .1, 100);
    camera.position.z = 20;
    camera.updateMatrixWorld();
    const view = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const saved = blocks.update(view);
    expect(saved).toBeGreaterThan(0);
    expect(geometry.drawRange.count).toBeGreaterThan(0);
    const version = geometry.index!.version;
    expect(blocks.update(view)).toBe(saved);
    expect(geometry.index!.version).toBe(version);
    expect(original.array).toEqual(samples);
    blocks.restore();
    expect(geometry.index!.array).toEqual(samples);
    expect(geometry.drawRange.count).toBe(original.count);
  });

  it('keeps the ground a mirror sees, and drops it again without the mirror', () => {
    const mesh = new Mesh(new PlaneGeometry(480, 360, 120, 90)), blocks = terrainBlocks(mesh), eye = new Sight();
    const camera = new OrthographicCamera(-25, 25, 25, -25, .1, 100);
    const look = (x: number, view: Frustum) => {
      camera.position.set(x, 0, 20);
      camera.updateMatrixWorld();
      return view.setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    };
    look(-80, eye);
    const alone = blocks.update(eye);
    eye.behind = [look(80, new Frustum())];
    const { start, count } = mesh.geometry.drawRange;
    expect(blocks.update(eye)).toBeLessThan(alone);
    const drawn = mesh.geometry.index!.array.slice(start, mesh.geometry.drawRange.count), position = mesh.geometry.getAttribute('position');
    const at = (x: number, y = 0) => [...drawn].some(i => Math.abs(position.getX(i) - x) < 5 && Math.abs(position.getY(i) - y) < 5);
    expect([at(-80), at(80), at(80, 120)]).toEqual([true, true, false]);
    eye.behind = [];
    expect(blocks.update(eye)).toBe(alone);
    expect(mesh.geometry.drawRange.count).toBe(count);
  });
});
