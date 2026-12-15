import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';


function distant(source: T.BufferGeometry, species: number) {
  const points = source.getAttribute('position');
  const verts: number[] = [], colors: number[] = [], indices: number[] = [];
  const base = [.53, .12, .24][species];
  const spread = [.255, .018, .17][species];
  const foliage = new T.Color([0x356e33, 0x467333, 0x578f33][species]);
  const trunk = new T.Color(0x634225);
  const add = (x: number, y: number, z: number, color: T.Color) => {
    verts.push(x, y, z);
    colors.push(color.r, color.g, color.b);
    return verts.length / 3 - 1;
  };
  const tip = add(0, base + .12, 0, trunk);
  for (let i = 0; i < 3; i++) {
    const angle = i * 2 * Math.PI / 3;
    add(.038 * Math.cos(angle), 0, .038 * Math.sin(angle), trunk);
    indices.push(tip, 1 + (i + 1) % 3, 1 + i);
  }
  for (let j = 0; j < 3; j++) {
    const angle = j * 2 * Math.PI / 3 + .16 * Math.sin(7 * j);
    const x = Math.cos(angle), z = Math.sin(angle);
    let extent = 0;
    for (let k = 0; k < points.count; k++) {
      extent = Math.max(extent, points.getX(k) * x + points.getZ(k) * z);
    }
    const cx = x * spread, cz = z * spread;
    const r = (extent - spread) * (species === 1 ? 1 - .21 * j : 1.03);
    const y = species === 1 ? base + .24 * j : base + .045 * j;
    const end = species === 1 ? .59 + .205 * j : .9 + .05 * j;
    const start = verts.length / 3;
    const ring = (k: number, upper: boolean) => {
      const theta = angle + k * Math.PI / 2 + (upper ? .59 : 0);
      const h = (upper ? .91 : .16) + .09 * Math.sin(3 * theta + j);
      const width = r * (upper ? [1, .48, .83][species] : [.72, 1, .92][species]);
      return add(cx + Math.cos(theta) * width, y + (end - y) * h, cz + Math.sin(theta) * width, foliage);
    };
    for (let k = 0; k < 4; k++) ring(k, false);
    if (j === 2) {
      const top = add(cx, end, cz, foliage);
      const bottom = add(cx * .35, y - .04, cz * .35, foliage);
      for (let k = 0; k < 4; k++) {
        const a = start + k, b = start + (k + 1) % 4;
        indices.push(top, b, a, bottom, a, b);
      }
      continue;
    }
    for (let k = 0; k < 4; k++) {
      ring(k, true);
      const a = start + k, b = start + (k + 1) % 4;
      indices.push(a, a + 4, b, b, a + 4, b + 4);
    }
    const t = start + 4;
    indices.push(start,start+1,start+2,start,start+2,start+3,t,t+2,t+1,t,t+3,t+2);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export async function treeLevels(models: T.Mesh[]) {
  await MeshoptSimplifier.ready;
  return models.slice(0, 3).map(({ geometry }, i) => {
    const positions = geometry.getAttribute('position');
    const lock = Uint8Array.from({ length: positions.count }, (_, k) => positions.getY(k) < .08 ? 1 : 0);
    const [reduced] = MeshoptSimplifier.simplifyWithAttributes(
      new Uint32Array(geometry.index!.array),
      positions.array as Float32Array, 3, new Float32Array(positions.count), 1, [0], lock,
      [220, 150, 270][i] * 3, .035, ['Permissive']
    );
    const mid = new T.BufferGeometry();
    for (const attr of ['position', 'normal', 'uv']) mid.setAttribute(attr, geometry.getAttribute(attr));
    mid.setIndex(new T.BufferAttribute(reduced, 1));
    if (!reduced.length || reduced.length >= geometry.index!.count) throw Error('Invalid middle LOD');
    return [geometry, mid, distant(geometry, i)];
  });
}
