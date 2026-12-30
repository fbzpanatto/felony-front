import * as T from 'three';
import { mulberry32 } from '../../../models/utils';

type Detail = 'slope' | 'near' | 'fine' | 'field';

export function paintBlades<G extends T.BufferGeometry>(geometry: G, detail: Detail): G {
  const random = mulberry32(43129);
  const vertices: number[] = [], edges: number[] = [], pigments: number[] = [], indices: number[] = [];
  const count = detail === 'fine' ? 16 : detail === 'near' ? 8 : detail === 'field' ? 7 : 5;
  const steps = detail === 'fine' ? 3 : 2, field = detail === 'field';
  for (let i = 0; i < count; i++) {
    const angle = i * 2.4 + .56 * random();
    const x = Math.cos(angle), z = Math.sin(angle);
    const edge = i / count;
    const length = (1.04 - edge * .36) * (.8 + .28 * random());
    const reach = (field ? .1 : .16) + edge * (field ? .5 : .55) + .12 * random();
    const width = (detail === 'fine' ? .031 : detail === 'near' ? .043 : field ? .04 : .098) * (.72 + .49 * random());
    const paint = random();
    const twist = (paint - .5) * 1.7;
    const start = vertices.length / 3;
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      const lean = reach * (.07 + t * (.13 + .8 * t));
      const y = (t * (1.52 - .52 * t) - .14) * length;
      // A blade of the field keeps its width almost to the end: a long thin tip breaks into loose dots.
      const span = width * (field ? 1 - t * t * t : 1 - .54 * t - .46 * t * t);
      // The shader turns the blades of the field to the lens, so they carry only their middle line and half width.
      const dx = field ? 0 : -Math.sin(angle + twist * t) * span;
      const dz = field ? 0 : Math.cos(angle + twist * t) * span;
      edges.push(-span, i);
      const n = start + 2 * j;
      vertices.push(x * lean - dx, y, z * lean - dz);
      pigments.push(t, paint);
      if (j) indices.push(n - 2, n - 1, n);
      if (j === steps) continue;
      edges.push(span, i);
      vertices.push(x * lean + dx, y, z * lean + dz);
      pigments.push(t, paint);
      if (j) indices.push(n, n - 1, n + 1);
    }
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('pigment', new T.Float32BufferAttribute(pigments, 2));
  if (field) geometry.setAttribute('edge', new T.Float32BufferAttribute(edges, 2));
  geometry.setIndex(indices);
  return geometry;
}
