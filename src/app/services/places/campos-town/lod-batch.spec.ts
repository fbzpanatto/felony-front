import * as T from 'three';
import { treeBatch, type Plant } from './lod-batch';
import type { ForestAssets } from './forest-assets';

describe('Forest batch uploads', () => {
  const plant = (key: string, x: number): Plant => ({
    key, origin: new T.Vector3(x, 0, 0), model: 0, yaw: 0, size: 1, level: 0, distance: 0, tone: new T.Color(),
  });

  function setup(reuse = true) {
    const parent = new T.Group();
    const draw = treeBatch({ models: [] } as unknown as ForestAssets, parent, [[new T.PlaneGeometry(), new T.BoxGeometry()]]);
    const mesh = parent.children[0] as T.Mesh;
    const buffer = (mesh.geometry.getAttribute('position') as T.InterleavedBufferAttribute).data;
    const index = mesh.geometry.index!;
    return { draw: (plants: Plant[]) => draw(plants, reuse), mesh, buffer, index };
  }

  it('varies width without moving the stem or reuploading unchanged trees', () => {
    const { draw, buffer, index } = setup();
    const tree = plant('a', 5);
    draw([tree]);
    const height = buffer.array[1], indices = index.version;
    tree.girth = .8;
    draw([tree]);
    expect(buffer.array[0]).toBeCloseTo(4.6);
    expect(buffer.array[1]).toBe(height);
    const version = buffer.version;
    draw([tree]);
    expect(buffer.version).toBe(version);
    expect(index.version).toBe(indices);
  });

  it('reuses an unchanged prefix and updates the draw range when trees disappear', () => {
    const { draw, mesh, buffer, index } = setup();
    const a = plant('a', 0), b = plant('b', 5);
    draw([a, b]);
    const versions = [buffer.version, index.version];
    draw([a, b]);
    draw([a]);
    expect([buffer.version, index.version]).toEqual(versions);
    expect(mesh.geometry.drawRange.count).toBe(6);
    draw([]);
    expect(mesh.visible).toBeFalse();
    draw([b, a]);
    expect(buffer.array[0]).toBe(4.5);
    expect(buffer.version).toBeGreaterThan(versions[0]);
  });

  it('refreshes transitions, camera faces, LOD and origin changes', () => {
    const { draw, mesh, buffer, index } = setup();
    const a = plant('a', 0);
    draw([a]);
    draw([{ ...a, coverage: .25 }]);
    expect(buffer.array[12]).toBe(.25);
    draw([a]);
    expect(buffer.array[12]).toBe(1);
    draw([{ ...a, facing: [[0, 2, 1]] }]);
    expect(mesh.geometry.drawRange.count).toBe(3);
    const version = index.version;
    draw([a]);
    expect(index.version).toBeGreaterThan(version);
    draw([{ ...a, level: 1 }]);
    expect(mesh.geometry.drawRange.count).toBe(36);
    draw([plant('a', 10)]);
    expect(buffer.array[0]).toBe(9.5);
  });

  it('uploads only modified vertices and keeps unchanged indices', () => {
    const { draw, buffer, index } = setup();
    const a = plant('a', 0), b = plant('b', 5), c = plant('c', 8);
    draw([a, b, c]);
    buffer.clearUpdateRanges();
    index.clearUpdateRanges();
    draw([a, { ...b, coverage: .5 }, c]);
    expect(buffer.updateRanges).toEqual([{ start: 52, count: 52 }]);
    expect(index.updateRanges).toEqual([]);
    draw([a, { ...b, coverage: .5 }, { ...c, coverage: .25 }]);
    expect(buffer.updateRanges).toEqual([{ start: 52, count: 104 }]);
  });

  it('matches full rebuilds through face changes, reordered trees and LOD transitions', () => {
    const full = setup(false), reused = setup();
    const a = plant('a', 0), b = plant('b', 5), c = plant('c', 8);
    const frames: Plant[][] = [
      [a, b, c], [a, { ...b, facing: [[0, 2, 1]] }, c],
      [a, { ...b, facing: [[2, 3, 1]] }, c], [a, b, c], [c, a, b],
      [{ ...c, level: 1, coverage: .5 }, a, b, { ...c, coverage: -.5 }],
      [a, { ...b, level: 1 }, c], [], [a, b, c],
    ];
    for (const frame of frames) {
      full.draw(frame);
      reused.draw(frame);
      const count = full.mesh.geometry.drawRange.count;
      expect(reused.mesh.geometry.drawRange.count).toBe(count);
      expect(reused.index.array.slice(0, count)).toEqual(full.index.array.slice(0, count));
      const size = (Math.max(-1, ...full.index.array.slice(0, count)) + 1) * full.buffer.stride;
      expect(reused.buffer.array.slice(0, size)).toEqual(full.buffer.array.slice(0, size));
    }
  });
});
