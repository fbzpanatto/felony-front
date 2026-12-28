import { drain, pacer } from '../../city/street-pacer';
import * as T from 'three';
import { Sight } from '../../graphics/chunk-view-cull';

const { intersectsBox: ahead } = T.Frustum.prototype;

export function terrainBlocks(mesh: T.Mesh) {
  return drain(terrainBlockSteps(mesh));
}

export function* terrainBlockSteps(mesh: T.Mesh) {
  const pause = pacer();
  const geo = mesh.geometry;
  const position = geo.getAttribute('position');
  // Keep the terrain sampler's triangle offsets independent of the visible draw list.
  const original = geo.index!.array;
  const index = geo.index!.clone();
  const groups: { start: number; end: number; box: T.Box3 }[] = [];
  const p = new T.Vector3();
  for (let start = 0; start < original.length; start += 48) {
    if (!(start % (48 * 64)) && pause()) yield;
    const end = Math.min(start + 48, original.length);
    const box = new T.Box3();
    for (let i = start; i < end; i++) box.expandByPoint(p.fromBufferAttribute(position, original[i]));
    groups.push({ start, end, box: box.expandByScalar(.05) });
  }
  const visible = new Uint8Array(groups.length).fill(1);
  const rows: T.Box3[] = [];
  const stride = 16;
  for (let i = 0; i < groups.length; i += stride) {
    if (!(i % 256) && pause()) yield;
    const row = new T.Box3();
    for (let j = i; j < Math.min(i + stride, groups.length); j++) row.union(groups[j].box);
    rows.push(row);
  }
  geo.setIndex(index);
  index.setUsage(T.DynamicDrawUsage);
  const box = new T.Box3();
  const delta = new T.Vector3();
  let previous = original.length;
  function restore() {
    if (previous === original.length) return;
    visible.fill(1);
    index.array.set(original);
    index.clearUpdateRanges();
    geo.setDrawRange(0, original.length);
    index.needsUpdate = true;
    previous = original.length;
  }
  function update(eye: T.Frustum, sun?: T.Frustum) {
    mesh.updateWorldMatrix(true, false);
    if (!eye.intersectsObject(mesh) || (mesh.castShadow && !sun)) {
      restore();
      return 0;
    }
    delta.setFromMatrixPosition(mesh.matrixWorld);
    let changed = false;
    for (let i = 0; i < rows.length; i++) {
      box.copy(rows[i]).translate(delta);
      // A row in a mirror stays whole: drawing it costs less than testing its blocks.
      const whole = eye instanceof Sight && eye.mirrored(box);
      const inside = !whole && (ahead.call(eye, box) || (mesh.castShadow && sun?.intersectsBox(box)));
      const end = Math.min((i + 1) * stride, groups.length);
      for (let j = i * stride; j < end; j++) {
        let show = whole ? 1 : 0;
        if (inside) {
          box.copy(groups[j].box).translate(delta);
          if (ahead.call(eye, box) || (mesh.castShadow && sun?.intersectsBox(box))) show = 1;
        }
        if (show === visible[j]) continue;
        visible[j] = show;
        changed = true;
      }
    }
    if (!changed) return (original.length - previous) / 3;
    let write = 0;
    for (let j = 0; j < groups.length; j++) {
      if (!visible[j]) continue;
      const start = groups[j].start;
      while (visible[j + 1]) j++;
      const end = groups[j].end;
      index.array.set(original.subarray(start, end), write);
      write += end - start;
    }
    previous = write;
    geo.setDrawRange(0, write);
    index.clearUpdateRanges();
    if (write) {
      index.addUpdateRange(0, write);
      index.needsUpdate = true;
    }
    return (original.length - write) / 3;
  }
  return { update, restore };
}

export type TerrainBlocks = ReturnType<typeof terrainBlocks>;
