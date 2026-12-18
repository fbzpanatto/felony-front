import { branchHeights } from './lod-models';
import * as T from 'three';
import type { Plant } from './lod-batch';

// Only the main pass uses the reduced index list. Static shadows have their own geometry.
export function facingTriangles(models: T.BufferGeometry[][]) {
  const planes = models.map((levels, model) => levels.map((geometry, level) => {
    const points = geometry.getAttribute('position'), index = geometry.index!.array;
    const a = new T.Vector3(), b = a.clone(), c = a.clone();
    const faces = [];
    const crown = level === 0 && model < 2 ? branchHeights[model] : Infinity;
    for (let i = 0; i < index.length; i += 3) {
      a.fromBufferAttribute(points, index[i]);
      b.fromBufferAttribute(points, index[i+1]);
      c.fromBufferAttribute(points, index[i+2]);
      faces.push(Math.max(a.y,b.y,c.y) >= crown ? null : new T.Plane().setFromCoplanarPoints(a, b, c));
    }
    return faces;
  }));
  const eye = new T.Vector3(), axis = new T.Vector3(0,1,0);
  return (plant: Plant, camera: T.Camera, offset: T.Vector3, level: number) => {
    const { origin, yaw, size, model } = plant;
    const iso = camera instanceof T.OrthographicCamera;
    if (iso) eye.setFromMatrixColumn(camera.matrixWorld, 2);
    else eye.copy(camera.position).sub(offset).sub(origin).divideScalar(size);
    eye.applyAxisAngle(axis, -yaw);
    eye.x /= plant.girth ?? 1;
    eye.z /= plant.girth ?? 1;
    const result: number[] = [];
    const faces = planes[model][level];
    const source = models[model][level].index!.array;
    for (let i = 0; i < faces.length; i++) {
      const face = faces[i];
      if (face && face.normal.dot(eye) + (iso ? 0 : face.constant) < -.001) continue;
      result.push(source[3*i],source[3*i+1],source[3*i+2]);
    }
    return result;
  };
}
