import * as T from 'three';
import type { ForestAssets } from '../../../../src/app/services/places/campos-town/forest-assets';

export function glbOnlyTrial(assets: ForestAssets, near: T.InstancedMesh[][], far: T.InstancedMesh[]) {
  const costs = assets.models.slice(0, 3).map(m => m.geometry.index!.count / 3);
  const matrix = new T.Matrix4();
  const color = new T.Color();
  const key = (x: number, z: number) => x + ',' + z;
  // Preserve the existing GLB batches. The full-density estimate never reaches the GPU.
  const sectors = far.map((mesh, i) => {
    const proxy = mesh.parent!.children.find(
      (m): m is T.Mesh => m instanceof T.Mesh && m.customDepthMaterial === assets.depth
    );
    if (!proxy) throw Error('Missing forest shadow');
    const index = proxy.geometry.index!;
    const original = index.array.slice();
    const position = proxy.geometry.getAttribute('position');
    const crown = proxy.geometry.getAttribute('crown');
    const batches = near.slice(0, 3).map(group => group[i]);
    if (batches.some(batch => batch.parent !== mesh.parent)) throw Error('Unpaired tree batch');
    return { mesh, batches, proxy, position, crown, index, original };
  });
  return () => {
    let retained = 0, omitted = 0, extraTriangles = 0, extraCalls = 0;
    for (const { mesh, batches, proxy, position, crown, index, original } of sectors) {
      let parent: T.Object3D | null = mesh.parent;
      while (parent?.visible) parent = parent.parent;
      if (parent) continue;
      const active = new Set<string>();
      const missing = new Set<number>();
      for (const batch of batches) {
        if (!batch.visible) continue;
        retained += batch.count;
        for (let k = 0; k < batch.count; k++) {
          batch.getMatrixAt(k, matrix);
          active.add(key(matrix.elements[12], matrix.elements[14]));
          matrix.elements[3] = 1;
          batch.setMatrixAt(k, matrix);
        }
        batch.instanceMatrix.needsUpdate = true;
      }
      const initial = mesh.count;
      let write = 0;
      for (let k = 0; k < initial; k++) {
        mesh.getMatrixAt(k, matrix);
        const model = matrix.elements[4] / 3;
        if (model < 3) {
          extraTriangles -= 2;
          if (!active.has(key(matrix.elements[12], matrix.elements[14]))) {
            omitted++;
            extraTriangles += costs[model];
            if (!batches[model].count) missing.add(model);
          }
          continue;
        }
        mesh.getColorAt(k, color);
        mesh.setColorAt(write, color);
        mesh.setMatrixAt(write++, matrix);
      }
      mesh.count = write;
      mesh.visible = write > 0;
      extraCalls += missing.size - Number(initial > 0 && !write);
      let end = 0;
      for (let v = 0; v < position.count; v += 4) {
        if (crown.getZ(v) < 9 && !active.has(key(position.getX(v), position.getZ(v)))) continue;
        const start = v / 4 * 6;
        for (let j = 0; j < 6; j++) index.array[end++] = original[start + j];
      }
      proxy.geometry.setDrawRange(0, end);
      proxy.visible = end > 0;
      index.needsUpdate = true;
    }
    return { retained, omitted, extraTriangles, extraCalls };
  };
}
