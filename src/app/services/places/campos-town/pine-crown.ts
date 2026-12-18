import * as T from 'three';
import { hash3 } from '../../../models/utils';

export function shapePine(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const tint = new T.BufferAttribute(new Float32Array(position.count * 3).fill(1), 3);
  const direction = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const radius = Math.hypot(x, z);
    if (radius < .033 || y < .05) continue;

    const angle = Math.atan2(z, x);
    const edge = T.MathUtils.smoothstep(radius, .032, .08 + .15 * (1 - y));
    // Vertices split by UV seams must move together.
    const seed = hash3(Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000));
    const lobe = Math.sin(7 * angle + 21 * y) * .6 + Math.sin(13 * angle - 38 * y) * .4;
    const spread = 1 + edge * (.06 * lobe - .055 * seed);
    const bend = (.027 * lobe + .042 * (seed - .5) - .021 * edge) * Math.min(1, radius * 8);
    position.setXYZ(i, x * spread, Math.max(.05, y + bend), z * spread);

    direction.fromBufferAttribute(normal, i).multiplyScalar(.42);
    direction.x += x / radius * .65;
    direction.z += z / radius * .65;
    direction.y += .29 + seed * .34;
    direction.normalize();
    normal.setXYZ(i, direction.x, direction.y, direction.z);
    const light = Math.max(.22, .44 + .63 * edge + .52 * lobe + .72 * (seed - .5));
    tint.setXYZ(i, light * (.97 + .13 * edge), light, light * .94);
  }
  geometry.setAttribute('color', tint);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
