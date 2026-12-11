import * as THREE from 'three';
import { MergeEntry } from '../../models/utils';
import { LAYER } from './geometry';

/** Only actual opaque, axis-aligned boxes qualify; never fill windows, arches or foliage. */
export function spawnOccluder(e: MergeEntry, material: THREE.Material, ox: number, oz: number): THREE.Box3 | null {
  if (e.layer !== LAYER.construcao || e.geo.type !== 'BoxGeometry'
    || material.transparent || material.opacity < 1 || material.alphaTest > 0 || !material.visible) return null;
  const m = e.matrix.elements;
  // A bounding box of a diagonal wall would invent solid space outside the wall.
  for (let row = 0; row < 3; row++) {
    let axes = 0;
    for (let col = 0; col < 3; col++) if (Math.abs(m[col * 4 + row]) > 1e-6) axes++;
    if (axes !== 1) return null;
  }
  if (!e.geo.boundingBox) e.geo.computeBoundingBox();
  const box = e.geo.boundingBox!.clone().applyMatrix4(e.matrix);
  // Small details cannot safely hide a whole vehicle. Shrink the solid for edge tolerance.
  if (box.max.x - box.min.x < 2 || box.max.z - box.min.z < 2 || box.max.y - box.min.y < 3) return null;
  box.min.addScalar(0.25);
  box.max.addScalar(-0.25);
  box.min.x += ox; box.max.x += ox;
  box.min.z += oz; box.max.z += oz;
  return box;
}
