import * as THREE from 'three';
import { loftSurface, orientLoft } from './kit';
import { Pt3, Vec3 } from './types';

export function loftClosedSections(rows: readonly (readonly Pt3[])[], inside: Vec3): THREE.BufferGeometry {
  const geo = orientLoft(loftSurface(rows.map((row) => [...row, row[0]])), inside, -1);
  const normals = geo.getAttribute('normal');
  const cols = rows[0].length + 1;
  const seam = new THREE.Vector3();
  const other = new THREE.Vector3();
  for (let first = 0; first < normals.count; first += cols) {
    const last = first + cols - 1;
    seam.fromBufferAttribute(normals, first).add(other.fromBufferAttribute(normals, last)).normalize();
    normals.setXYZ(first, seam.x, seam.y, seam.z);
    normals.setXYZ(last, seam.x, seam.y, seam.z);
  }
  return geo;
}
