import { BufferAttribute, type BufferGeometry } from 'three';
import { pacer } from '../../city/street-pacer';

export function* surfaceNormals(geometry: BufferGeometry) {
  const positions = geometry.getAttribute('position');
  if (!geometry.index || positions.count < 16384) {
    geometry.computeVertexNormals();
    return;
  }
  const pause = pacer();
  const points = positions.array, index = geometry.index.array;
  const normals = new Float32Array(points.length);
  // Match Three's indexed face order and Float32 rounding at every addition.
  for (let i = 0; i < index.length; i += 3) {
    if (!(i % 3072) && pause()) yield;
    const a = 3 * index[i], b = 3 * index[i+1], c = 3 * index[i+2];
    const x = points[c] - points[b], y = points[c+1] - points[b+1], z = points[c+2] - points[b+2];
    const u = points[a] - points[b], v = points[a+1] - points[b+1], w = points[a+2] - points[b+2];
    const nx = y*w - z*v, ny = z*u - x*w, nz = x*v - y*u;
    for (let j = i; j < i+3; j++) {
      const k = 3 * index[j];
      normals[k] += nx;
      normals[k+1] += ny;
      normals[k+2] += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    if (!(i % 6144) && pause()) yield;
    const x = normals[i], y = normals[i+1], z = normals[i+2];
    const inv = 1 / (Math.sqrt(x*x + y*y + z*z) || 1);
    normals[i] *= inv;
    normals[i+1] *= inv;
    normals[i+2] *= inv;
  }
  geometry.setAttribute('normal', new BufferAttribute(normals, 3));
}
