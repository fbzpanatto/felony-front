import * as T from 'three';
import { hash3 } from '../../../models/utils';

export function shapeAraucaria(geometry: T.BufferGeometry) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const tint = new T.BufferAttribute(new Float32Array(position.count * 3).fill(1), 3);
  const direction = new T.Vector3();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const radius = Math.hypot(x, z);
    if (y < .6 || radius < .045) continue;

    const edge = T.MathUtils.smoothstep(radius, .045, .24);
    const weight = edge * T.MathUtils.smoothstep(y, .6, .68);
    const leaf = weight * T.MathUtils.smoothstep(normal.getY(i), .45, .84);
    if (!leaf) continue;
    const angle = Math.atan2(z, x);
    const seed = hash3(Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000)) - .5;
    const tuft = .65 * Math.sin(11 * angle + 36 * y) + .35 * Math.cos(23 * angle - 19 * y);
    const bend = leaf * (.022 * tuft + .027 * seed + .002);
    position.setY(i, y + bend * (1 - T.MathUtils.smoothstep(y, .94, 1)));

    direction.fromBufferAttribute(normal, i);
    const turn = .8 * leaf * (tuft + seed);
    direction.x += .42 * leaf * x / radius - turn * z / radius;
    direction.z += .42 * leaf * z / radius + turn * x / radius;
    direction.normalize();
    normal.setXYZ(i, direction.x, direction.y, direction.z);
    const light = 1 + leaf * (-.045 + .48 * tuft + .48 * seed);
    tint.setXYZ(i, light * (1 - .13 * leaf), light, light * (1 + .16 * leaf));
  }
  geometry.setAttribute('color', tint);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}
