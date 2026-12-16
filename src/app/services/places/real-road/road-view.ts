import * as T from 'three';
import { onChunkView, VIEW_MARGIN } from '../../graphics/chunk-view-cull';

const box = new T.Box3();
const sphere = new T.Sphere();
const transform = new T.Matrix4();

function staticInstances(mesh: T.InstancedMesh) {
  const total = mesh.count;
  mesh.computeBoundingSphere();
  const matrices = mesh.instanceMatrix.array.slice(0, total * 16);
  const colors = mesh.instanceColor?.array.slice(0, total * 3);
  const order = new Uint32Array(total);
  const bounds = new Float32Array(total * 4);
  for (let i = 0; i < total; i++) {
    order[i] = i;
    mesh.getMatrixAt(i, transform);
    sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(transform);
    sphere.center.toArray(bounds, i * 4);
    bounds[i * 4 + 3] = sphere.radius + VIEW_MARGIN;
  }
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor?.setUsage(T.DynamicDrawUsage);
  return (eye: T.Frustum, offset: T.Vector3, iso: boolean) => {
    if (!iso && mesh.count === total) return;
    let count = 0, changed = false;
    for (let i = 0; i < total; i++) {
      if (iso) {
        sphere.center.fromArray(bounds, i * 4).add(offset);
        sphere.radius = bounds[i * 4 + 3];
        if (!eye.intersectsSphere(sphere)) continue;
      }
      if (order[count] !== i) {
        order[count] = i;
        changed = true;
        for (let j = 0; j < 16; j++) mesh.instanceMatrix.array[count * 16 + j] = matrices[i * 16 + j];
        if (colors && mesh.instanceColor)
          for (let j = 0; j < 3; j++) mesh.instanceColor.array[count * 3 + j] = colors[i * 3 + j];
      }
      count++;
    }
    mesh.count = count;
    if (!changed) return;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  };
}

// Road vertices and instance transforms already use the tile root's coordinate space.
export function roadView(root: T.Group, mesh: T.Mesh, clipPerspective = false) {
  const batch = mesh instanceof T.InstancedMesh ? mesh : undefined;
  const bounds = batch ?? mesh.geometry;
  if (!bounds.boundingBox) bounds.computeBoundingBox();
  const local = bounds.boundingBox!.clone().expandByScalar(VIEW_MARGIN);
  const filter = batch && !batch.castShadow && batch.count > 1 ? staticInstances(batch) : undefined;
  onChunkView(root, (camera, eye, offset, _focus, _frame, _scene, view) => {
    const iso = camera instanceof T.OrthographicCamera;
    if (iso && !eye.intersectsBox(box.copy(local).translate(offset))) {
      view.hidePart(mesh);
      return;
    }
    filter?.(eye, offset, iso || clipPerspective);
    if (batch?.count === 0) view.hidePart(mesh);
  });
}

export function landscapeView(root: T.Group, landscape: T.Group) {
  for (const part of landscape.children) {
    if (part instanceof T.Mesh && !part.castShadow) roadView(root, part);
  }
}
