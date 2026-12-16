import { Frustum, Matrix4, Mesh, OrthographicCamera, PlaneGeometry } from 'three';
import { terrainBlocks } from './lod-terrain';

describe('Campos terrain visibility', () => {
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
});
