import { BufferAttribute, MathUtils, Vector3, type BufferGeometry } from 'three';
import { hash3 } from '../../../models/utils';

export function shapeBroadleaf(geometry: BufferGeometry): void {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const color = new BufferAttribute(new Float32Array(position.count * 3).fill(1), 3);
  const direction = new Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const weight = MathUtils.smoothstep(y, .39, .54);
    if (!weight) continue;

    // Position alone keeps split vertices together at UV seams.
    const seed = hash3(Math.round(x*1000), Math.round(y*1000), Math.round(z*1000)) - .5;
    const lobe = Math.sin(21*x + 13*z + 8*y) * Math.cos(17*z - 12*y);
    const tuft = Math.sin(42*z - 29*x + 26*y);
    const spread = 1 + weight * (.082*lobe + .034*tuft + .036*seed);
    const rise = weight * (.033*lobe - .014*tuft + .025*seed);
    position.setXYZ(i, x * spread + .032 * weight, y + rise * (1 - MathUtils.smoothstep(y,.93,1)), z * spread);
    direction.fromBufferAttribute(normal,i);
    direction.x += weight * (.36*tuft + .31*seed);
    direction.z += weight * (.35*lobe - .35*seed);
    direction.normalize();
    normal.setXYZ(i, direction.x, direction.y, direction.z);
    const light = 1 + weight * (-.055 + .26*lobe + .17*tuft + .48*seed);
    color.setXYZ(i, light * (1 - .17*weight), light, light * (1 + .18*weight));
  }
  geometry.setAttribute('color', color);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
