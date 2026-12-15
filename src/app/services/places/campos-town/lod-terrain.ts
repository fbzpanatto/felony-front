import * as T from 'three';

export function terrainBlocks(mesh: T.Mesh) {
  const geo = mesh.geometry;
  const position = geo.getAttribute('position');
  const index = geo.index!;
  const original = index.array.slice();
  const groups: { start: number; end: number; box: T.Box3 }[] = [];
  const p = new T.Vector3();
  for (let start = 0; start < original.length; start += 48) {
    const end = Math.min(start + 48, original.length);
    const box = new T.Box3();
    for (let i = start; i < end; i++) box.expandByPoint(p.fromBufferAttribute(position, original[i]));
    groups.push({ start, end, box: box.expandByScalar(.05) });
  }
  index.setUsage(T.DynamicDrawUsage);
  const box = new T.Box3();
  const delta = new T.Vector3();
  let previous = original.length;
  function restore() {
    if (previous === original.length) return;
    index.array.set(original);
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
    let write = 0;
    for (const group of groups) {
      box.copy(group.box).translate(delta);
      if (!eye.intersectsBox(box) && !(mesh.castShadow && sun?.intersectsBox(box))) continue;
      for (let i = group.start; i < group.end; i++) index.array[write++] = original[i];
    }
    previous = write;
    geo.setDrawRange(0, write);
    index.needsUpdate = true;
    return (original.length - write) / 3;
  }
  return { update, restore };
}

export type TerrainBlocks = ReturnType<typeof terrainBlocks>;
