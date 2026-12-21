import * as T from 'three';
import { mulberry32 } from '../../../models/utils';

type Detail = 'slope' | 'near' | 'fine';

export function paintBlades<G extends T.BufferGeometry>(geometry: G, detail: Detail): G {
  const random = mulberry32(43129);
  const vertices: number[] = [], pigments: number[] = [], indices: number[] = [];
  const count = detail === 'fine' ? 16 : detail === 'near' ? 8 : 5;
  const steps = detail === 'fine' ? 3 : 2;
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + .56 * random();
    const x = Math.cos(angle), z = Math.sin(angle);
    const edge = i / count;
    const length = (1.04 - edge * .36) * (.8 + .28 * random());
    const reach = .16 + edge * .55 + .12 * random();
    const width = (detail === 'fine' ? .031 : detail === 'near' ? .043 : .098) * (.72 + .49 * random());
    const paint = random();
    const twist = (paint - .5) * 1.7;
    const start = vertices.length / 3;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const lean = reach * (.07 + t * (.13 + .8 * t));
      const y = (t * (1.52 - .52 * t) - .14) * length;
      const span = width * (1 - .54 * t - .46 * t * t);
      const dx = -Math.sin(angle + twist * t) * span;
      const dz = Math.cos(angle + twist * t) * span;
      const n = start + 2 * j;
      vertices.push(x * lean - dx, y, z * lean - dz);
      pigments.push(t, paint);
      if (j) indices.push(n - 2, n - 1, n);
      if (j === steps) continue;
      vertices.push(x * lean + dx, y, z * lean + dz);
      pigments.push(t, paint);
      if (j) indices.push(n, n - 1, n + 1);
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('pigment', new T.Float32BufferAttribute(pigments, 2));
  geometry.setIndex(indices);
  return geometry;
}
